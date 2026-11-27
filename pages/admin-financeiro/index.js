/**
 * pages/admin-financeiro/index.js
 *
 * Dashboard Financeiro — ETAPA 02
 * Reorganizado em 3 blocos: Movimentação do Período · Inadimplência Acumulada · Documentos.
 * Suporte a filtro mensal e período personalizado com calendário visual.
 * Atualização assíncrona sem refresh. Proteção contra respostas assíncronas obsoletas.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import AdminFinanceiroLayout from '@/components/AdminFinanceiro/Layout';
import PageHeader from '@/components/ui/PageHeader';
import FiltroPeriodo from '@/components/AdminFinanceiro/FiltroPeriodo';

// ── Constantes ─────────────────────────────────────────────────────────────────

const MESES_LONGOS = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

// ── Helpers ────────────────────────────────────────────────────────────────────

function computeTipoPeriodo(filtro) {
  if (filtro.tipo === 'personalizado') return 'personalizado';
  const h = new Date();
  const mesAtual = h.getMonth() + 1;
  const anoAtual = h.getFullYear();
  if (filtro.mes === mesAtual && filtro.ano === anoAtual) return 'atual';
  const pMs = new Date(filtro.ano, filtro.mes - 1).getTime();
  const hMs = new Date(anoAtual, mesAtual - 1).getTime();
  return pMs < hMs ? 'anterior' : 'futuro';
}

function computeLabelPeriodo(filtro) {
  if (filtro.tipo === 'mensal') return `${MESES_LONGOS[filtro.mes - 1]} ${filtro.ano}`;
  if (!filtro.dataInicial || !filtro.dataFinal) return 'Período personalizado';
  const fmt = (iso) => iso.split('-').reverse().join('/');
  return `${fmt(filtro.dataInicial)} a ${fmt(filtro.dataFinal)}`;
}

function buildUrl(filtro) {
  if (filtro.tipo === 'mensal') {
    return `/api/admin-financeiro/dashboard?mes=${filtro.mes}&ano=${filtro.ano}`;
  }
  return `/api/admin-financeiro/dashboard?dataInicial=${filtro.dataInicial}&dataFinal=${filtro.dataFinal}`;
}

// ── Subcomponentes ─────────────────────────────────────────────────────────────

function KpiCard({ title, value, icon, colorBar, onClick, link, loading }) {
  const inner = (
    <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-xs flex flex-col justify-between h-32 relative overflow-hidden">
      <div className={`absolute top-0 left-0 w-2 h-full ${colorBar}`} />
      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">{title}</span>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-extrabold text-gray-900 leading-none">
          {loading ? (
            <span className="text-gray-200 animate-pulse">···</span>
          ) : value}
        </span>
        <span className="text-lg flex-shrink-0">{icon}</span>
      </div>
    </div>
  );

  const cls = 'block hover:shadow-md transition-all';
  if (link)    return <Link href={link} className={cls}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={`text-left w-full ${cls}`}>{inner}</button>;
  return <div>{inner}</div>;
}

function Pill({ icon, label, value, iconBg = 'bg-gray-100', valueColor = 'text-gray-700' }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-2.5 flex items-center justify-between shadow-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`text-sm p-1 rounded-lg flex-shrink-0 ${iconBg}`}>{icon}</span>
        <span className="text-xs font-bold text-gray-500 truncate">{label}</span>
      </div>
      <span className={`text-xs font-bold leading-none ml-2 flex-shrink-0 ${valueColor}`}>{value}</span>
    </div>
  );
}

function SectionHeader({ children, badge }) {
  return (
    <div className="flex items-center gap-3 mb-3 flex-wrap">
      <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider">{children}</h2>
      {badge && (
        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
          {badge.text}
        </span>
      )}
    </div>
  );
}

// ── Badge configs por tipo de período ──────────────────────────────────────────

const BADGES = {
  atual:         { text: '● Mês Atual',          cls: 'bg-green-50  text-green-700  border-green-200'  },
  anterior:      { text: '📅 Histórico',          cls: 'bg-amber-50  text-amber-700  border-amber-200'  },
  futuro:        { text: '🔮 Previsão',           cls: 'bg-blue-50   text-blue-700   border-blue-200'   },
  personalizado: { text: '🗓️ Personalizado',      cls: 'bg-purple-50 text-purple-700 border-purple-200' },
};

// ── Componente principal ────────────────────────────────────────────────────────

export default function DashboardFinanceiro() {
  const hoje = new Date();

  // Estado do filtro — default: mês atual
  const [filtro, setFiltro] = useState({
    tipo: 'mensal',
    mes:  hoje.getMonth() + 1,
    ano:  hoje.getFullYear(),
  });

  const [dados,    setDados]    = useState(null);
  const [loading,  setLoading]  = useState(true);   // primeiro carregamento
  const [updating, setUpdating] = useState(false);  // atualizações subsequentes
  const [erro,     setErro]     = useState(null);
  const [modalDetalhes, setModalDetalhes] = useState(null);

  // Contador de requisições para proteção contra respostas obsoletas
  const reqIdRef = useRef(0);

  // ── Carregamento de dados ───────────────────────────────────────────────────

  const carregarDados = useCallback(async (f) => {
    const myId = ++reqIdRef.current;
    setUpdating(true);
    setErro(null);

    try {
      const response = await fetch(buildUrl(f));
      if (myId !== reqIdRef.current) return; // resposta obsoleta — descartar

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.message || `Erro HTTP ${response.status}`);
      }

      const data = await response.json();
      if (myId !== reqIdRef.current) return;
      setDados(data);
    } catch (err) {
      if (myId !== reqIdRef.current) return;
      setErro(err.message);
    } finally {
      if (myId === reqIdRef.current) {
        setLoading(false);
        setUpdating(false);
      }
    }
  }, []);

  useEffect(() => {
    carregarDados(filtro);
  }, [filtro]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApplyFiltro = useCallback((novoFiltro) => {
    setFiltro(novoFiltro);
  }, []);

  // ── Derivações de período ───────────────────────────────────────────────────

  const tipoPeriodo  = computeTipoPeriodo(filtro);
  const labelPeriodo = computeLabelPeriodo(filtro);
  const badge        = BADGES[tipoPeriodo];

  // ── Formatadores ────────────────────────────────────────────────────────────

  const fmtValor = (v) =>
    Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const fmtPct = (v) =>
    v === null || v === undefined ? '—' : `${v}%`;

  // ── Shortcuts para os blocos da resposta ────────────────────────────────────

  const p    = dados?.periodo        || {};
  const inAd = dados?.inadimplencia  || {};
  const docs = dados?.documentos     || {};

  // Loading inicial (sem dados anteriores para mostrar)
  const isFirstLoad = loading && !dados;

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <AdminFinanceiroLayout>
      <div className="space-y-6">

        {/* ── Cabeçalho ─────────────────────────────────────────────────── */}
        <div className="py-1">
          <PageHeader
            icon="💰"
            title="Dashboard Financeiro"
            subtitle={new Date().toLocaleDateString('pt-BR', {
              weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
            })}
            actions={
              <button
                onClick={() => carregarDados(filtro)}
                disabled={updating}
                className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold border border-gray-300 text-gray-600 rounded-xl hover:bg-gray-50 transition shadow-xs disabled:opacity-50"
              >
                <span className={updating ? 'inline-block animate-spin' : ''}>🔄</span>
                {updating ? 'Atualizando…' : 'Atualizar'}
              </button>
            }
          />
        </div>

        {/* ── Filtro de Período ──────────────────────────────────────────── */}
        <FiltroPeriodo onApply={handleApplyFiltro} loading={updating} />

        {/* ── Erro ──────────────────────────────────────────────────────── */}
        {erro && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 flex items-center gap-2">
            <span>⚠️</span>
            <span>{erro}</span>
          </div>
        )}

        {/* ── Loading inicial ────────────────────────────────────────────── */}
        {isFirstLoad && (
          <div className="text-center py-20 text-gray-400">
            <p className="text-3xl mb-3 animate-pulse">⏳</p>
            <p className="text-sm font-medium">Carregando dashboard financeiro…</p>
          </div>
        )}

        {/* ── Conteúdo principal ────────────────────────────────────────── */}
        {!isFirstLoad && (
          <div
            className={`space-y-8 transition-opacity duration-150 ${
              updating ? 'opacity-50 pointer-events-none select-none' : 'opacity-100'
            }`}
          >

            {/* ══════════════════════════════════════════════════════════════
                BLOCO 1 — MOVIMENTAÇÃO DO PERÍODO
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <SectionHeader badge={badge}>
                📊 Movimentação — {labelPeriodo}
              </SectionHeader>

              {/* Aviso de período histórico */}
              {tipoPeriodo === 'anterior' && (
                <div className="mb-4 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 flex gap-2.5">
                  <span className="flex-shrink-0 text-sm">⚠️</span>
                  <span>
                    <strong>Período histórico</strong> — Receita Recebida considera pagamentos pela{' '}
                    <code className="bg-amber-100 px-1 rounded text-amber-800">data_pagamento</code>{' '}
                    registrada. Baixas sem data de pagamento registrada não são contabilizadas.
                  </span>
                </div>
              )}

              {/* Aviso de período futuro */}
              {tipoPeriodo === 'futuro' && (
                <div className="mb-4 text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex gap-2.5">
                  <span className="flex-shrink-0 text-sm">🔮</span>
                  <span>
                    <strong>Período futuro</strong> — Exibindo apenas parcelas agendadas.
                    Receita Recebida será R$&nbsp;0,00 até que os pagamentos ocorram.
                    Em Atraso também será R$&nbsp;0,00 (nada venceu ainda).
                  </span>
                </div>
              )}

              {/* KPIs principais (4 cards) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-4">
                <KpiCard
                  title="Receita Prevista"
                  value={fmtValor(p.receitaPrevista)}
                  icon="📋"
                  colorBar="bg-indigo-400"
                  loading={loading}
                />
                <KpiCard
                  title="Receita Recebida"
                  value={fmtValor(p.receitaRecebida)}
                  icon="✅"
                  colorBar="bg-green-500"
                  loading={loading}
                />
                <KpiCard
                  title={tipoPeriodo !== 'futuro' ? 'Em Atraso do Período' : 'Em Atraso'}
                  value={fmtValor(p.valorEmAtraso)}
                  icon="💵"
                  colorBar="bg-red-500"
                  loading={loading}
                  onClick={
                    (p.emAtrasoPeriodoList || []).length > 0
                      ? () => setModalDetalhes({
                          tipo: 'atraso',
                          titulo: `Em Atraso — ${labelPeriodo}`,
                          lista: p.emAtrasoPeriodoList || [],
                        })
                      : undefined
                  }
                />
                <KpiCard
                  title="A Vencer no Período"
                  value={fmtValor(p.valorAVencer)}
                  icon="⏳"
                  colorBar="bg-amber-400"
                  link="/admin-financeiro/carnes"
                  loading={loading}
                />
              </div>

              {/* Pills secundárias */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Pill
                  icon="📊"
                  label="Taxa de Recebimento"
                  value={loading ? '…' : fmtPct(p.taxaRecebimento)}
                  iconBg="bg-purple-50"
                  valueColor="text-purple-700"
                />
                <Pill
                  icon="🎓"
                  label="Alunos Ativos"
                  value={loading ? '…' : (dados?.totalAlunosAtivos ?? '—')}
                  iconBg="bg-teal-50"
                  valueColor="text-teal-700"
                />
                <Pill
                  icon="📦"
                  label="Parcelas no Período"
                  value={loading ? '…' : `${p.qtdAVencer ?? 0} a vencer · ${p.qtdEmAtraso ?? 0} em atraso`}
                  iconBg="bg-gray-100"
                  valueColor="text-gray-600"
                />
              </div>
            </section>

            {/* ══════════════════════════════════════════════════════════════
                BLOCO 2 — INADIMPLÊNCIA ACUMULADA (global)
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <SectionHeader badge={{ text: 'Histórico Total', cls: 'bg-red-50 text-red-700 border-red-200' }}>
                🚨 Inadimplência Acumulada
              </SectionHeader>

              {/* Banner de alerta */}
              {!loading && (inAd.qtdParcelas || 0) > 0 && (
                <div className="mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl text-xs shadow-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">🔔</span>
                    <span className="text-red-800 font-bold">
                      {inAd.qtdParcelas} parcela{inAd.qtdParcelas !== 1 ? 's' : ''} vencida{inAd.qtdParcelas !== 1 ? 's' : ''}
                      {' · '}
                      {fmtValor(inAd.valorTotal)} em aberto
                    </span>
                  </div>
                  <Link href="/admin-financeiro/carnes"
                    className="text-red-700 hover:text-red-800 font-bold underline whitespace-nowrap">
                    Ver carnês →
                  </Link>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Total inadimplente */}
                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-3">
                    Total Inadimplente
                  </span>
                  <span className="text-2xl font-extrabold text-red-600 leading-none">
                    {loading ? <span className="text-gray-200 animate-pulse">···</span> : fmtValor(inAd.valorTotal)}
                  </span>
                </div>

                {/* Alunos inadimplentes (clicável) */}
                <button
                  type="button"
                  onClick={() => setModalDetalhes({
                    tipo: 'atraso',
                    titulo: 'Alunos Inadimplentes — Acumulado Total',
                    lista: inAd.lista || [],
                  })}
                  className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all text-left"
                >
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-3">
                    Alunos Inadimplentes
                  </span>
                  <span className="text-2xl font-extrabold text-red-700 leading-none">
                    {loading ? <span className="text-gray-200 animate-pulse">···</span> : inAd.qtdAlunos}
                  </span>
                  <p className="text-xs text-teal-600 font-semibold mt-2">
                    Clique para detalhar →
                  </p>
                </button>

                {/* Parcelas vencidas */}
                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-3">
                    Parcelas Vencidas
                  </span>
                  <span className="text-2xl font-extrabold text-gray-700 leading-none">
                    {loading ? <span className="text-gray-200 animate-pulse">···</span> : inAd.qtdParcelas}
                  </span>
                </div>
              </div>
            </section>

            {/* ══════════════════════════════════════════════════════════════
                BLOCO 3 — CONTROLE DE DOCUMENTOS FINANCEIROS (global)
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <SectionHeader badge={{ text: 'Acumulado Total', cls: 'bg-gray-50 text-gray-500 border-gray-200' }}>
                📁 Controle de Documentos Financeiros
              </SectionHeader>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Carnês */}
                <div className="bg-white rounded-2xl shadow-xs p-5 border border-gray-200">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">📋 Carnês</h3>
                  <div className="flex items-end gap-3 mb-1">
                    <span className="text-3xl font-extrabold text-gray-800 leading-none">
                      {loading ? '…' : docs.totalCarnes}
                    </span>
                    <span className="text-xs font-semibold text-gray-500 mb-0.5">
                      {loading ? '' : fmtValor(docs.valorTotalCarnes)}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mb-3">
                    {loading ? '' : `${docs.carnesAtivos} ativo${docs.carnesAtivos !== 1 ? 's' : ''}`}
                  </p>
                  <Link href="/admin-financeiro/carnes"
                    className="inline-flex text-xs text-teal-600 font-bold hover:underline">
                    Ver todos →
                  </Link>
                </div>

                {/* Ordens avulsas */}
                <div className="bg-white rounded-2xl shadow-xs p-5 border border-gray-200">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">🧾 Ordens Avulsas</h3>
                  <div className="flex items-end gap-3 mb-1">
                    <span className="text-3xl font-extrabold text-gray-800 leading-none">
                      {loading ? '…' : docs.totalOrdens}
                    </span>
                    <span className="text-xs font-semibold text-gray-500 mb-0.5">
                      {loading ? '' : fmtValor(docs.valorTotalOrdens)}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mb-3">Ordens simples</p>
                  <Link href="/admin-financeiro/ordens"
                    className="inline-flex text-xs text-teal-600 font-bold hover:underline">
                    Ver todas →
                  </Link>
                </div>

                {/* Carnês a vencer (clicável) */}
                <button
                  type="button"
                  onClick={() => setModalDetalhes({
                    tipo: 'vencer',
                    titulo: 'Carnês Próximos de Finalizar (1 Parcela Restante)',
                    lista: docs.carnesAVencerList || [],
                  })}
                  className="bg-white rounded-2xl shadow-xs p-5 border border-gray-200 hover:shadow-md transition-all text-left"
                >
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">⏳ Carnês a Vencer</h3>
                  <div className="flex items-end gap-3 mb-1">
                    <span className="text-3xl font-extrabold text-amber-700 leading-none">
                      {loading ? '…' : docs.carnesAVencer}
                    </span>
                    <span className="text-xs font-semibold text-gray-500 mb-0.5">
                      {loading ? '' : `carnê${(docs.carnesAVencer || 0) !== 1 ? 's' : ''}`}
                    </span>
                  </div>
                  <p className="text-xs text-teal-600 font-semibold">Clique para detalhar →</p>
                </button>
              </div>
            </section>

            {/* ══════════════════════════════════════════════════════════════
                AÇÕES RÁPIDAS (preservado)
            ══════════════════════════════════════════════════════════════ */}
            <section className="space-y-3 pt-1">
              <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Ações Rápidas</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
                {[
                  { href: '/admin-financeiro/alunos',    icon: '🧾', label: 'Nova Ordem',    sub: 'Cobrança simples',              color: 'hover:border-teal-300   hover:bg-teal-50/20'   },
                  { href: '/admin-financeiro/alunos',    icon: '📋', label: 'Novo Carnê',    sub: 'Parcelamento',                  color: 'hover:border-blue-300   hover:bg-blue-50/20'   },
                  { href: '/admin-financeiro/carnes',    icon: '✅', label: 'Baixa Manual',  sub: 'Registrar pagamento',           color: 'hover:border-green-300  hover:bg-green-50/20'  },
                  { href: '/admin-financeiro/comissoes', icon: '💰', label: 'Comissões',     sub: 'Repasses pendentes',            color: 'hover:border-purple-300 hover:bg-purple-50/20' },
                  { href: '/admin-financeiro/ordens',    icon: '📉', label: 'Inadimplência', sub: `${inAd.qtdAlunos || 0} alunos`, color: 'hover:border-red-300    hover:bg-red-50/20'    },
                ].map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    className={`bg-white rounded-xl shadow-xs p-3 border border-gray-200 transition-all flex items-center gap-3 ${item.color}`}
                  >
                    <span className="text-lg flex-shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-800 truncate">{item.label}</p>
                      <p className="text-[10px] text-gray-400 truncate">{item.sub}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

          </div>
        )}

        {/* ── Modal de Detalhes ───────────────────────────────────────────── */}
        {modalDetalhes && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={(e) => { if (e.target === e.currentTarget) setModalDetalhes(null); }}
          >
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col">

              {/* Header do modal */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
                <h3 className="text-base font-bold text-gray-800 leading-tight pr-4">
                  {modalDetalhes.titulo}
                </h3>
                <button
                  onClick={() => setModalDetalhes(null)}
                  className="text-gray-400 hover:text-gray-700 text-2xl leading-none flex-shrink-0"
                >
                  &times;
                </button>
              </div>

              {/* Body do modal */}
              <div className="p-6 overflow-y-auto flex-grow">
                {modalDetalhes.lista.length === 0 ? (
                  <div className="text-center py-16 text-gray-400">
                    <p className="text-3xl mb-3">🎉</p>
                    <p className="text-base font-medium">Nenhum registro encontrado.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-gray-100 rounded-xl">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-gray-50 text-xs text-gray-700 uppercase border-b border-gray-100">
                        {modalDetalhes.tipo === 'atraso' ? (
                          <tr>
                            <th className="px-6 py-3">Aluno</th>
                            <th className="px-6 py-3">Matrícula</th>
                            <th className="px-6 py-3">Curso / Turma</th>
                            <th className="px-6 py-3 text-right">Parcelas</th>
                            <th className="px-6 py-3 text-right text-red-600 font-semibold">Em Atraso</th>
                          </tr>
                        ) : (
                          <tr>
                            <th className="px-6 py-3">Aluno</th>
                            <th className="px-6 py-3">Matrícula</th>
                            <th className="px-6 py-3">Curso / Turma</th>
                            <th className="px-6 py-3">Vencimento Final</th>
                            <th className="px-6 py-3 text-right text-amber-600 font-semibold">Valor Restante</th>
                          </tr>
                        )}
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {modalDetalhes.tipo === 'atraso'
                          ? modalDetalhes.lista.map((item) => (
                            <tr key={item.aluno_id} className="hover:bg-gray-50">
                              <td className="px-6 py-4 font-medium text-gray-800">{item.nome}</td>
                              <td className="px-6 py-4 text-gray-500">{item.matricula || '—'}</td>
                              <td className="px-6 py-4 text-gray-500">
                                <div className="font-medium text-gray-700">{item.curso || '—'}</div>
                                <div className="text-xs text-gray-400">{item.turma || '—'}</div>
                              </td>
                              <td className="px-6 py-4 text-right font-medium text-gray-700">
                                {item.qtd_parcelas_atrasadas}×
                              </td>
                              <td className="px-6 py-4 text-right font-bold text-red-600">
                                {fmtValor(item.valor_em_atraso)}
                              </td>
                            </tr>
                          ))
                          : modalDetalhes.lista.map((item, idx) => (
                            <tr key={idx} className="hover:bg-gray-50">
                              <td className="px-6 py-4 font-medium text-gray-800">{item.aluno_nome}</td>
                              <td className="px-6 py-4 text-gray-500">{item.aluno_matricula || '—'}</td>
                              <td className="px-6 py-4 text-gray-500">
                                <div className="font-medium text-gray-700">{item.curso || '—'}</div>
                                <div className="text-xs text-gray-400">{item.turma || '—'}</div>
                              </td>
                              <td className="px-6 py-4 text-gray-500">
                                {item.data_vencimento
                                  ? new Date(item.data_vencimento + 'T12:00:00').toLocaleDateString('pt-BR')
                                  : '—'}
                              </td>
                              <td className="px-6 py-4 text-right font-bold text-amber-600">
                                {fmtValor(item.valor_restante)}
                              </td>
                            </tr>
                          ))
                        }
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Footer do modal */}
              <div className="flex justify-between items-center px-6 py-4 border-t border-gray-100 flex-shrink-0 bg-gray-50 rounded-b-2xl">
                <span className="text-xs text-gray-400">
                  {modalDetalhes.lista.length} registro{modalDetalhes.lista.length !== 1 ? 's' : ''}
                </span>
                <button
                  onClick={() => setModalDetalhes(null)}
                  className="px-5 py-2.5 text-sm font-semibold bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 transition"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </AdminFinanceiroLayout>
  );
}
