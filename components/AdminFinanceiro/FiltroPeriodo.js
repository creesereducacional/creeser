/**
 * FiltroPeriodo.js
 * Barra de filtro temporal para o Dashboard Financeiro.
 * Modos: Mensal (mês/ano com navegação ◄/►) | Período Personalizado (duas datas com calendário).
 */
import { useState } from 'react';
import CalendarioPicker from './CalendarioPicker';

const MESES_LONGOS = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

/**
 * FiltroPeriodo
 *
 * Props:
 *   onApply   fn   - Callback chamado quando o filtro é aplicado.
 *                    Recebe um objeto:
 *                      { tipo: 'mensal', mes: number, ano: number }
 *                      { tipo: 'personalizado', dataInicial: 'YYYY-MM-DD', dataFinal: 'YYYY-MM-DD' }
 *   loading   bool - Desabilita navegação durante carregamento (default false).
 */
export default function FiltroPeriodo({ onApply, loading = false }) {
  const hoje = new Date();

  const [modo, setModo] = useState('mensal');
  const [mes,  setMes]  = useState(hoje.getMonth() + 1);
  const [ano,  setAno]  = useState(hoje.getFullYear());

  const [dtInicial, setDtInicial] = useState({ display: '', iso: null });
  const [dtFinal,   setDtFinal]   = useState({ display: '', iso: null });
  const [erro, setErro] = useState('');

  // ── Navegação mensal ────────────────────────────────────────────────────────

  const navMes = (delta) => {
    let newMes = mes + delta;
    let newAno = ano;
    if (newMes < 1)  { newMes = 12; newAno -= 1; }
    if (newMes > 12) { newMes = 1;  newAno += 1; }
    setMes(newMes);
    setAno(newAno);
    onApply({ tipo: 'mensal', mes: newMes, ano: newAno });
  };

  // ── Trocar modo ─────────────────────────────────────────────────────────────

  const handleModoMensal = () => {
    setModo('mensal');
    onApply({ tipo: 'mensal', mes, ano });
  };

  // ── Aplicar / Limpar ────────────────────────────────────────────────────────

  const handleAplicarPersonalizado = () => {
    if (!dtInicial.iso) { setErro('Preencha a Data Inicial.'); return; }
    if (!dtFinal.iso)   { setErro('Preencha a Data Final.');   return; }
    if (dtFinal.iso < dtInicial.iso) {
      setErro('A Data Final deve ser maior ou igual à Data Inicial.');
      return;
    }
    setErro('');
    onApply({ tipo: 'personalizado', dataInicial: dtInicial.iso, dataFinal: dtFinal.iso });
  };

  const handleLimpar = () => {
    const h = new Date();
    const newMes = h.getMonth() + 1;
    const newAno = h.getFullYear();
    setModo('mensal');
    setMes(newMes);
    setAno(newAno);
    setDtInicial({ display: '', iso: null });
    setDtFinal({ display: '', iso: null });
    setErro('');
    onApply({ tipo: 'mensal', mes: newMes, ano: newAno });
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">

      {/* Linha superior: Toggle de modo + botão Mês Atual */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex bg-gray-100 rounded-lg p-1 gap-0.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleModoMensal}
            className={`px-4 py-1.5 text-xs font-bold rounded-md transition-all ${
              modo === 'mensal'
                ? 'bg-white text-teal-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            📅 Mensal
          </button>
          <button
            type="button"
            onClick={() => setModo('personalizado')}
            className={`px-4 py-1.5 text-xs font-bold rounded-md transition-all ${
              modo === 'personalizado'
                ? 'bg-white text-teal-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            🗓️ Período
          </button>
        </div>

        <button
          type="button"
          onClick={handleLimpar}
          className="h-8 px-3 text-xs font-semibold text-gray-500 border border-gray-200 rounded-lg hover:border-teal-400 hover:text-teal-700 transition-colors bg-white flex-shrink-0"
        >
          🧹 Mês Atual
        </button>
      </div>

      {/* ── Modo Mensal ────────────────────────────────────────────────────── */}
      {modo === 'mensal' && (
        <div className="flex items-center gap-2 max-w-xs">
          <button
            type="button"
            onClick={() => navMes(-1)}
            disabled={loading}
            aria-label="Mês anterior"
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 hover:border-teal-400 hover:bg-teal-50 text-gray-500 hover:text-teal-700 transition-all disabled:opacity-40 font-bold text-xl leading-none flex-shrink-0"
          >
            ‹
          </button>

          <div className="flex-1 text-center bg-gray-50 border border-gray-200 rounded-xl py-2 px-3">
            <span className="text-sm font-bold text-gray-800 whitespace-nowrap">
              {MESES_LONGOS[mes - 1]} {ano}
            </span>
          </div>

          <button
            type="button"
            onClick={() => navMes(+1)}
            disabled={loading}
            aria-label="Próximo mês"
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 hover:border-teal-400 hover:bg-teal-50 text-gray-500 hover:text-teal-700 transition-all disabled:opacity-40 font-bold text-xl leading-none flex-shrink-0"
          >
            ›
          </button>
        </div>
      )}

      {/* ── Modo Período Personalizado ──────────────────────────────────────── */}
      {modo === 'personalizado' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 items-end">

            {/* Data Inicial */}
            <div className="flex-1 min-w-0">
              <CalendarioPicker
                label="Data Inicial"
                value={dtInicial.display}
                onChange={(display, iso) => {
                  setDtInicial({ display, iso });
                  setErro('');
                }}
                maxDate={dtFinal.iso || undefined}
                align="left"
              />
            </div>

            {/* Separador (desktop) */}
            <div className="hidden sm:flex items-center pb-2.5 flex-shrink-0 text-gray-400 text-sm font-medium">
              →
            </div>

            {/* Data Final */}
            <div className="flex-1 min-w-0">
              <CalendarioPicker
                label="Data Final"
                value={dtFinal.display}
                onChange={(display, iso) => {
                  setDtFinal({ display, iso });
                  setErro('');
                }}
                minDate={dtInicial.iso || undefined}
                align="right"
              />
            </div>

            {/* Botão Aplicar */}
            <div className="flex-shrink-0">
              <button
                type="button"
                onClick={handleAplicarPersonalizado}
                disabled={loading}
                className="h-10 px-5 text-xs font-bold bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 transition-colors shadow-sm whitespace-nowrap"
              >
                Aplicar
              </button>
            </div>
          </div>

          {/* Erro de validação */}
          {erro && (
            <p className="text-xs text-red-600 font-medium flex items-center gap-1.5">
              <span>⚠</span>
              <span>{erro}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
