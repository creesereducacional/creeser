/**
 * pages/api/admin-financeiro/dashboard.js
 *
 * API do Dashboard Financeiro — ETAPA 02
 * Suporte a filtro mensal (mes/ano) e período personalizado (dataInicial/dataFinal).
 * Timezone: America/Belem (UTC-3, sem DST).
 *
 * Resposta organizada em 3 blocos:
 *   - periodo:      Movimentação do período selecionado (receitaPrevista, recebida, aVencer, emAtraso)
 *   - inadimplencia: Acumulado histórico total (sem filtro de período)
 *   - documentos:   Carnês e ordens (global)
 *
 * Preserva: FinanceEngine, EFI, webhooks, carnês, ordens, conciliações, isolamento institucional.
 */

import { createClient } from '@supabase/supabase-js';
import {
  applyInstituicaoFilter,
  hasPerfil,
  requireAuth,
  requirePerfil,
  resolveInstituicaoId,
  resolveContextoUsuario,
} from '../../../lib/auth-server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ── Helpers de data ────────────────────────────────────────────────────────────

/** Retorna 'YYYY-MM-DD' de hoje no fuso America/Belem. */
function getHojeBRT() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
}

/** Número de dias do mês (ano/mes 1-indexed). */
function ultimoDiaMes(ano, mes) {
  return new Date(ano, mes, 0).getDate();
}

/**
 * Parseia os parâmetros de período da query string.
 * Retorna { erro } se inválido, ou { tipo, periodoInicio, periodoFim, mes?, ano? }.
 */
function parsarParametrosPeriodo(query) {
  const { mes, ano, dataInicial, dataFinal } = query;
  const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

  // Modo período personalizado
  if (dataInicial || dataFinal) {
    if (!ISO_RE.test(dataInicial) || !ISO_RE.test(dataFinal)) {
      return { erro: 'dataInicial e dataFinal devem estar no formato YYYY-MM-DD' };
    }
    if (dataFinal < dataInicial) {
      return { erro: 'dataFinal deve ser maior ou igual a dataInicial' };
    }
    return { tipo: 'personalizado', periodoInicio: dataInicial, periodoFim: dataFinal };
  }

  // Modo mensal (default: mês atual em BRT)
  const hoje    = new Date(getHojeBRT() + 'T12:00:00');
  const m = Number(mes) || (hoje.getMonth() + 1);
  const a = Number(ano) || hoje.getFullYear();

  if (m < 1 || m > 12 || a < 2000 || a > 2100) {
    return { erro: 'Mês ou ano inválido' };
  }

  const pad = (n) => String(n).padStart(2, '0');
  return {
    tipo: 'mensal',
    mes: m,
    ano: a,
    periodoInicio: `${a}-${pad(m)}-01`,
    periodoFim:    `${a}-${pad(m)}-${pad(ultimoDiaMes(a, m))}`,
  };
}

/**
 * Classifica o período como 'atual' | 'anterior' | 'futuro' | 'personalizado'.
 */
function getTipoPeriodo({ tipo, mes, ano, hojeStr }) {
  if (tipo === 'personalizado') return 'personalizado';
  const mesAtualStr   = hojeStr.slice(0, 7);
  const periodoMesStr = `${ano}-${String(mes).padStart(2, '0')}`;
  if (periodoMesStr === mesAtualStr) return 'atual';
  return periodoMesStr < mesAtualStr ? 'anterior' : 'futuro';
}

// ── Handler principal ──────────────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Método não permitido' });
  }

  try {
    // ── Autenticação e perfil ──────────────────────────────────────────────
    const authUser = requireAuth(req, res);
    if (!authUser) return;
    if (!requirePerfil(authUser, res, ['grupo_admin', 'instituicao_admin', 'financeiro', 'admin'])) return;

    const isGroupAdmin = hasPerfil(authUser, ['grupo_admin']);

    // ── Contexto de escopo (Instituição × Unidade) ─────────────────────────
    const ctx = await resolveContextoUsuario(req, authUser);
    if (ctx.queryError) {
      console.error('[dashboard] Falha ao resolver contexto:', ctx.queryError);
      return res.status(503).json({
        message: 'Serviço indisponível para resolução de contexto',
        error: ctx.queryError.message,
      });
    }

    const instituicaoId = ctx.instituicaoId ||
      (ctx.legacyFallback ? resolveInstituicaoId(req, authUser, { allowAll: isGroupAdmin }) : null);

    if (!isGroupAdmin && !instituicaoId) {
      return res.status(403).json({ message: 'Instituição não definida para o usuário atual' });
    }

    const unidadesPermitidasSet = ctx.unidadesPermitidas
      ? new Set(ctx.unidadesPermitidas.map(String))
      : null;

    // ── Período ───────────────────────────────────────────────────────────
    const periodo = parsarParametrosPeriodo(req.query);
    if (periodo.erro) {
      return res.status(400).json({ message: periodo.erro });
    }

    const { periodoInicio, periodoFim } = periodo;
    const hojeStr    = getHojeBRT();
    const tipoPeriodo = getTipoPeriodo({ ...periodo, hojeStr });

    // ── FASE 1: 5 queries em paralelo ──────────────────────────────────────

    // 1a. Parcelas do período por data_vencimento (prevista, aVencer, emAtraso)
    let qParcelasDoMes = supabase
      .from('financeiro_parcelas')
      .select('id, aluno_id, ordem_pagamento_id, valor, valor_final, status, data_vencimento')
      .gte('data_vencimento', periodoInicio)
      .lte('data_vencimento', periodoFim)
      .neq('status', 'cancelado');
    if (!isGroupAdmin) qParcelasDoMes = applyInstituicaoFilter(qParcelasDoMes, instituicaoId);

    // 1b. Pagamentos efetivos no período por data_pagamento (recebida)
    let qPagamentosDoMes = supabase
      .from('financeiro_parcelas')
      .select('id, aluno_id, valor_pago, valor, valor_final, data_pagamento')
      .eq('status', 'pago')
      .gte('data_pagamento', periodoInicio)
      .lte('data_pagamento', periodoFim);
    if (!isGroupAdmin) qPagamentosDoMes = applyInstituicaoFilter(qPagamentosDoMes, instituicaoId);

    // 1c. Inadimplência acumulada global (sem filtro de período)
    let qInadimplencia = supabase
      .from('financeiro_parcelas')
      .select('id, aluno_id, valor, status, data_vencimento')
      .in('status', ['pendente', 'vencido'])
      .lt('data_vencimento', hojeStr)
      .not('data_vencimento', 'is', null);
    if (!isGroupAdmin) qInadimplencia = applyInstituicaoFilter(qInadimplencia, instituicaoId);

    // 1d. Ordens de pagamento (global — Bloco 3)
    let qOrdens = supabase
      .from('financeiro_ordens_pagamento')
      .select('id, aluno_id, tipo, status, valor_total');
    if (!isGroupAdmin) qOrdens = applyInstituicaoFilter(qOrdens, instituicaoId);

    // 1e. Total de alunos ativos (COUNT sem fetch)
    let qAlunosAtivos = supabase
      .from('alunos')
      .select('id', { count: 'exact', head: true })
      .eq('statusmatricula', 'ATIVO');
    if (!isGroupAdmin && instituicaoId) {
      qAlunosAtivos = qAlunosAtivos.eq('instituicao_id', instituicaoId);
    }

    const [
      { data: parcelasDoMesRaw,   error: errPeriodo },
      { data: pagamentosDoMesRaw, error: errPagamentos },
      { data: inadimplenciaRaw,   error: errInadimplencia },
      { data: ordensRaw,          error: errOrdens },
      { count: countAlunosAtivos, error: errAtivos },
    ] = await Promise.all([
      qParcelasDoMes,
      qPagamentosDoMes,
      qInadimplencia,
      qOrdens,
      qAlunosAtivos,
    ]);

    if (errPeriodo)      throw errPeriodo;
    if (errPagamentos)   throw errPagamentos;
    if (errInadimplencia) throw errInadimplencia;
    if (errOrdens)       throw errOrdens;
    // errAtivos é não-crítico — continua sem alunos ativos se falhar

    const totalAlunosAtivos = errAtivos ? 0 : (countAlunosAtivos ?? 0);

    // ── FASE 2: Dados de alunos (nome, matrícula, unidade) ────────────────

    const todosAlunoIds = Array.from(new Set([
      ...(parcelasDoMesRaw   || []).map((p) => p.aluno_id),
      ...(pagamentosDoMesRaw || []).map((p) => p.aluno_id),
      ...(inadimplenciaRaw   || []).map((p) => p.aluno_id),
      ...(ordensRaw          || []).map((o) => o.aluno_id),
    ].filter(Boolean)));

    const alunoMap       = new Map();
    const alunoUnidadeMap = new Map();

    if (todosAlunoIds.length > 0) {
      const { data: alunosData } = await supabase
        .from('alunos')
        .select('id, nome, matricula, turmaid, cursos(nome), turmas(id, nome, unidadeid)')
        .in('id', todosAlunoIds);

      if (alunosData) {
        alunosData.forEach((a) => alunoMap.set(a.id, a));
      }

      // Mapeamento de unidade via matrículas (apenas para usuários de filial)
      if (unidadesPermitidasSet) {
        const { data: matriculasData } = await supabase
          .from('matriculas')
          .select('aluno_id, is_principal, turmas(id, unidadeid)')
          .in('aluno_id', todosAlunoIds);

        if (matriculasData) {
          const sorted = [...matriculasData].sort((a, b) =>
            a.is_principal === b.is_principal ? 0 : a.is_principal ? -1 : 1
          );
          for (const m of sorted) {
            if (!alunoUnidadeMap.has(m.aluno_id)) {
              const uid = m.turmas?.unidadeid != null ? String(m.turmas.unidadeid) : null;
              if (uid) alunoUnidadeMap.set(m.aluno_id, uid);
            }
          }
        }
      }
    }

    // ── Função de escopo de filial (preservada do original) ───────────────
    const pertenceAoEscopo = (alunoId) => {
      if (!unidadesPermitidasSet) return true;
      if (!alunoId) return true;
      let uid = alunoUnidadeMap.get(alunoId);
      if (!uid) {
        const aluno = alunoMap.get(alunoId);
        if (aluno?.turmas?.unidadeid != null) uid = String(aluno.turmas.unidadeid);
      }
      if (!uid) return true;
      return unidadesPermitidasSet.has(uid);
    };

    // ── Aplicar filtro de escopo em todos os conjuntos ────────────────────
    const parcelasDoMes    = (parcelasDoMesRaw   || []).filter((p) => pertenceAoEscopo(p.aluno_id));
    const pagamentosDoMes  = (pagamentosDoMesRaw || []).filter((p) => pertenceAoEscopo(p.aluno_id));
    const inadimplencia    = (inadimplenciaRaw   || []).filter((p) => pertenceAoEscopo(p.aluno_id));
    const ordens           = (ordensRaw          || []).filter((o) => pertenceAoEscopo(o.aluno_id));

    // ── FASE 3: Parcelas dos carnês ativos (para carnesAVencer) ───────────
    const carnesAtivosIds = ordens
      .filter((o) => o.tipo === 'carne' && o.status === 'ativo')
      .map((o) => o.id)
      .slice(0, 300); // limite de segurança

    const carneParcelasMap = new Map();

    if (carnesAtivosIds.length > 0) {
      const { data: carneParcelasRaw } = await supabase
        .from('financeiro_parcelas')
        .select('id, ordem_pagamento_id, status, data_vencimento, valor')
        .in('ordem_pagamento_id', carnesAtivosIds)
        .neq('status', 'cancelado');

      if (carneParcelasRaw) {
        for (const p of carneParcelasRaw) {
          if (!carneParcelasMap.has(p.ordem_pagamento_id)) {
            carneParcelasMap.set(p.ordem_pagamento_id, []);
          }
          carneParcelasMap.get(p.ordem_pagamento_id).push(p);
        }
      }
    }

    // ══════════════════════════════════════════════════════════════════════
    // BLOCO 1 — MOVIMENTAÇÃO DO PERÍODO
    // Critério temporal: data_vencimento (prevista/aVencer/emAtraso)
    //                    data_pagamento  (recebida)
    // ══════════════════════════════════════════════════════════════════════

    // Receita prevista: vencimento no período, não cancelada
    const receitaPrevista = parcelasDoMes
      .reduce((acc, p) => acc + (Number(p.valor_final ?? p.valor) || 0), 0);

    // Receita recebida: pagamentos efetivos no período pela data_pagamento
    const receitaRecebida = pagamentosDoMes
      .reduce((acc, p) => acc + (Number(p.valor_pago ?? p.valor_final ?? p.valor) || 0), 0);

    // A vencer: vencimento no período >= hoje, pendente
    const parcelasAVencer = parcelasDoMes.filter(
      (p) => p.status === 'pendente' && p.data_vencimento >= hojeStr
    );
    const valorAVencer = parcelasAVencer
      .reduce((acc, p) => acc + (Number(p.valor_final ?? p.valor) || 0), 0);

    // Em atraso DO PERÍODO: vencimento no período < hoje, não liquidada
    const parcelasEmAtrasoPeriodo = parcelasDoMes.filter(
      (p) => (p.status === 'pendente' || p.status === 'vencido') && p.data_vencimento < hojeStr
    );
    const valorEmAtrasoPeriodo = parcelasEmAtrasoPeriodo
      .reduce((acc, p) => acc + (Number(p.valor_final ?? p.valor) || 0), 0);

    // Taxa de recebimento (null se prevista = 0)
    const taxaRecebimento = receitaPrevista > 0
      ? parseFloat(((receitaRecebida / receitaPrevista) * 100).toFixed(1))
      : null;

    // Lista detalhada de em atraso do período (para modal)
    const emAtrasoPeriodoMap = {};
    for (const p of parcelasEmAtrasoPeriodo) {
      if (!p.aluno_id) continue;
      const aluno = alunoMap.get(p.aluno_id);
      if (!aluno) continue;
      if (!emAtrasoPeriodoMap[aluno.id]) {
        emAtrasoPeriodoMap[aluno.id] = {
          aluno_id: aluno.id,
          nome: aluno.nome,
          matricula: aluno.matricula || '',
          curso: aluno.cursos?.nome || '',
          turma: aluno.turmas?.nome || '',
          valor_em_atraso: 0,
          qtd_parcelas_atrasadas: 0,
        };
      }
      emAtrasoPeriodoMap[aluno.id].valor_em_atraso += Number(p.valor_final ?? p.valor) || 0;
      emAtrasoPeriodoMap[aluno.id].qtd_parcelas_atrasadas += 1;
    }
    const emAtrasoPeriodoList = Object.values(emAtrasoPeriodoMap)
      .sort((a, b) => b.valor_em_atraso - a.valor_em_atraso);

    // ══════════════════════════════════════════════════════════════════════
    // BLOCO 2 — INADIMPLÊNCIA ACUMULADA (global — sem filtro de período)
    // ══════════════════════════════════════════════════════════════════════

    const valorInadimplenciaTotal = inadimplencia
      .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);

    const inadimplentesMap = {};
    for (const p of inadimplencia) {
      if (!p.aluno_id) continue;
      const aluno = alunoMap.get(p.aluno_id);
      if (!aluno) continue;
      if (!inadimplentesMap[aluno.id]) {
        inadimplentesMap[aluno.id] = {
          aluno_id: aluno.id,
          nome: aluno.nome,
          matricula: aluno.matricula || '',
          curso: aluno.cursos?.nome || '',
          turma: aluno.turmas?.nome || '',
          valor_em_atraso: 0,
          qtd_parcelas_atrasadas: 0,
        };
      }
      inadimplentesMap[aluno.id].valor_em_atraso += Number(p.valor) || 0;
      inadimplentesMap[aluno.id].qtd_parcelas_atrasadas += 1;
    }
    const inadimplentesList = Object.values(inadimplentesMap)
      .sort((a, b) => b.valor_em_atraso - a.valor_em_atraso);

    // ══════════════════════════════════════════════════════════════════════
    // BLOCO 3 — CONTROLE DE DOCUMENTOS (global)
    // ══════════════════════════════════════════════════════════════════════

    const ordensSimples = ordens.filter((o) => o.tipo === 'ordem_simples');
    const carnes        = ordens.filter((o) => o.tipo === 'carne');

    const totalOrdens       = ordensSimples.length;
    const valorTotalOrdens  = ordensSimples.reduce((acc, o) => acc + (Number(o.valor_total) || 0), 0);
    const totalCarnes       = carnes.length;
    const carnesAtivos      = carnes.filter((c) => c.status === 'ativo').length;
    const valorTotalCarnes  = carnes.reduce((acc, c) => acc + (Number(c.valor_total) || 0), 0);

    // Carnês a vencer: carnê ativo com exatamente 1 parcela restante
    const carnesAVencerList = [];
    for (const carne of carnes.filter((c) => c.status === 'ativo')) {
      const parcelas  = carneParcelasMap.get(carne.id) || [];
      const restantes = parcelas.filter((p) => p.status !== 'pago' && p.status !== 'cancelado');
      if (restantes.length === 1) {
        const ultima = restantes[0];
        const aluno  = alunoMap.get(carne.aluno_id);
        carnesAVencerList.push({
          carne_id:        carne.id,
          aluno_id:        carne.aluno_id,
          aluno_nome:      aluno?.nome      || 'Sem nome',
          aluno_matricula: aluno?.matricula || '',
          curso:           aluno?.cursos?.nome || '',
          turma:           aluno?.turmas?.nome || '',
          valor_restante:  Number(ultima.valor) || 0,
          data_vencimento: ultima.data_vencimento,
        });
      }
    }

    // ── Montar resposta ───────────────────────────────────────────────────

    const pad = (n) => String(n).padStart(2, '0');
    let labelPeriodo = '';
    if (periodo.tipo === 'mensal') {
      const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
                     'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
      labelPeriodo = `${MESES[periodo.mes - 1]} ${periodo.ano}`;
    } else {
      const fmt = (iso) => iso.split('-').reverse().join('/');
      labelPeriodo = `${fmt(periodoInicio)} a ${fmt(periodoFim)}`;
    }

    return res.status(200).json({
      // ── Metadados ────────────────────────────────────────────────────
      _meta: {
        periodoInicio,
        periodoFim,
        hojeStr,
        tipoPeriodo,
        tipoPeriodoInput: periodo.tipo,
        labelPeriodo,
      },

      // ── Bloco 1: Movimentação do Período ─────────────────────────────
      periodo: {
        receitaPrevista,
        receitaRecebida,
        valorAVencer,
        valorEmAtraso: valorEmAtrasoPeriodo,
        qtdAVencer:    parcelasAVencer.length,
        qtdEmAtraso:   parcelasEmAtrasoPeriodo.length,
        qtdParcelas:   parcelasDoMes.length,
        taxaRecebimento,
        emAtrasoPeriodoList,
      },

      // ── Bloco 2: Inadimplência Acumulada ─────────────────────────────
      inadimplencia: {
        valorTotal:  valorInadimplenciaTotal,
        qtdParcelas: inadimplencia.length,
        qtdAlunos:   inadimplentesList.length,
        lista:       inadimplentesList,
      },

      // ── Bloco 3: Controle de Documentos ──────────────────────────────
      documentos: {
        carnesAtivos,
        totalCarnes,
        valorTotalCarnes,
        totalOrdens,
        valorTotalOrdens,
        carnesAVencer:     carnesAVencerList.length,
        carnesAVencerList,
      },

      // ── Educacional ───────────────────────────────────────────────────
      totalAlunosAtivos,

      // ── Compatibilidade legada (mapeado para novos valores) ───────────
      totalAlunosComPendencias: inadimplentesList.length,
      totalAReceber:            valorAVencer + valorEmAtrasoPeriodo,
      boletosVencidos:          parcelasEmAtrasoPeriodo.length,
      valorVencido:             valorEmAtrasoPeriodo,
      totalOrdens,
      valorTotalOrdens,
      totalCarnes,
      valorTotalCarnes,
      totalRecebido:            receitaRecebida,
      taxaRecebimento:          taxaRecebimento ?? 0,
      totalGerado:              receitaPrevista,
      carnesAVencerCount:       carnesAVencerList.length,
      carnesAVencerList,
      alunosEmAtrasoList:       inadimplentesList,
      faturasPendentes:         inadimplentesList.length,
      receita30dias:            receitaRecebida,
      mrr:                      receitaRecebida,
      arpu: inadimplentesList.length > 0
        ? parseFloat((receitaRecebida / inadimplentesList.length).toFixed(2))
        : 0,
    });

  } catch (error) {
    console.error('[admin-financeiro/dashboard] Erro:', error);
    return res.status(500).json({
      message: 'Erro ao calcular dashboard',
      error:   error.message,
    });
  }
}
