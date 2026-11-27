/**
 * CalendarioPicker.js
 * Componente de seleção de data com calendário visual e máscara DD/MM/AAAA.
 * Não utiliza input type="date" nativo. Suporta inputMode numérico para mobile.
 */
import { useState, useRef, useEffect } from 'react';

const MESES_LONGOS = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];
const DIAS_SEMANA = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

/** Formata dígitos puros no padrão DD/MM/AAAA. */
function formatMask(rawDigits) {
  const d = String(rawDigits).replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/**
 * Faz parse de uma string DD/MM/AAAA.
 * @returns {{ day, month, year, iso: string } | null}
 */
function parseDateBR(str) {
  if (!str || str.length < 10) return null;
  const digits = str.replace(/\D/g, '');
  if (digits.length < 8) return null;
  const day   = parseInt(digits.slice(0, 2), 10);
  const month = parseInt(digits.slice(2, 4), 10);
  const year  = parseInt(digits.slice(4, 8), 10);
  if (month < 1 || month > 12 || day < 1 || year < 1900 || year > 2100) return null;
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { day, month, year, iso };
}

/** Retorna a data de hoje em ISO (YYYY-MM-DD) no fuso America/Belem (UTC-3). */
function getHojeISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
}

/**
 * CalendarioPicker
 *
 * Props:
 *   value       string   - Data atual no formato 'DD/MM/AAAA' (ou string vazia).
 *   onChange    fn       - Callback (displayValue: string, isoValue: string|null) => void
 *   placeholder string   - Placeholder do input (default 'DD/MM/AAAA')
 *   label       string   - Label acima do input (opcional)
 *   minDate     string   - Data mínima permitida (ISO 'YYYY-MM-DD', opcional)
 *   maxDate     string   - Data máxima permitida (ISO 'YYYY-MM-DD', opcional)
 *   align       string   - 'left' (default) | 'right' — alinhamento do popup
 */
export default function CalendarioPicker({
  value = '',
  onChange,
  placeholder = 'DD/MM/AAAA',
  label,
  minDate,
  maxDate,
  align = 'left',
}) {
  const [inputText, setInputText] = useState(value);
  const [showCal,   setShowCal]   = useState(false);

  const initParsed = parseDateBR(value);
  const [calMonth, setCalMonth] = useState(initParsed ? initParsed.month - 1 : new Date().getMonth());
  const [calYear,  setCalYear]  = useState(initParsed ? initParsed.year      : new Date().getFullYear());

  const containerRef = useRef(null);

  // Sincronizar quando `value` mudar externamente
  useEffect(() => {
    setInputText(value || '');
  }, [value]);

  // Fechar ao clicar fora
  useEffect(() => {
    if (!showCal) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowCal(false);
      }
    };
    document.addEventListener('mousedown', handler, true);
    return () => document.removeEventListener('mousedown', handler, true);
  }, [showCal]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 8);
    const formatted = formatMask(raw);
    setInputText(formatted);
    const p = parseDateBR(formatted);
    if (p) {
      setCalMonth(p.month - 1);
      setCalYear(p.year);
      onChange?.(formatted, p.iso);
    } else {
      onChange?.(formatted, null);
    }
  };

  const handleDayClick = (day) => {
    const m   = calMonth + 1;
    const fmt = `${String(day).padStart(2, '0')}/${String(m).padStart(2, '0')}/${calYear}`;
    const iso = `${calYear}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    setInputText(fmt);
    onChange?.(fmt, iso);
    setShowCal(false);
  };

  const handleTodayClick = () => {
    const hojeISO = getHojeISO();
    const [y, m, d] = hojeISO.split('-').map(Number);
    setCalMonth(m - 1);
    setCalYear(y);
    handleDayClick(d);
  };

  const prevMonth = () => {
    if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); }
    else setCalMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (calMonth === 11) { setCalMonth(0); setCalYear((y) => y + 1); }
    else setCalMonth((m) => m + 1);
  };

  // ── Calendário ────────────────────────────────────────────────────────────

  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth    = new Date(calYear, calMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const hojeISO      = getHojeISO();
  const selectedParsed = parseDateBR(inputText);

  const getDayISO = (day) =>
    `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const isSelected = (day) =>
    day && selectedParsed &&
    selectedParsed.year === calYear &&
    selectedParsed.month === calMonth + 1 &&
    selectedParsed.day === day;

  const isToday = (day) => day && getDayISO(day) === hojeISO;

  const isDisabled = (day) => {
    if (!day) return false;
    const iso = getDayISO(day);
    if (minDate && iso < minDate) return true;
    if (maxDate && iso > maxDate) return true;
    return false;
  };

  const isInvalid = inputText.length === 10 && !parseDateBR(inputText);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label className="block text-xs font-semibold text-gray-500 mb-1">{label}</label>
      )}

      <div className="relative">
        <input
          type="tel"
          inputMode="numeric"
          value={inputText}
          onChange={handleChange}
          placeholder={placeholder}
          maxLength={10}
          className={`w-full h-10 pl-3 pr-9 border rounded-lg focus:outline-none focus:border-teal-500 text-sm bg-white placeholder-gray-400 transition-colors ${
            isInvalid ? 'border-red-400 bg-red-50' : 'border-gray-300'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShowCal((v) => !v)}
          aria-label="Abrir calendário"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-teal-600 transition-colors"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2"/>
            <line x1="16" y1="2" x2="16" y2="6"/>
            <line x1="8" y1="2" x2="8" y2="6"/>
            <line x1="3" y1="10" x2="21" y2="10"/>
          </svg>
        </button>
      </div>

      {isInvalid && (
        <p className="text-xs text-red-500 mt-0.5 ml-0.5">Data inválida</p>
      )}

      {showCal && (
        <div
          className={`absolute z-50 mt-1 bg-white border border-gray-200 rounded-xl shadow-2xl p-3 w-72 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Navegação do mês */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={prevMonth}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-500 hover:text-teal-600 transition-colors font-bold text-lg leading-none"
            >
              ‹
            </button>
            <span className="text-sm font-bold text-gray-800">
              {MESES_LONGOS[calMonth]} {calYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-500 hover:text-teal-600 transition-colors font-bold text-lg leading-none"
            >
              ›
            </button>
          </div>

          {/* Cabeçalhos da semana */}
          <div className="grid grid-cols-7 mb-1">
            {DIAS_SEMANA.map((d) => (
              <div key={d} className="text-center text-[10px] font-bold text-gray-400 py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Dias */}
          <div className="grid grid-cols-7 gap-y-1">
            {cells.map((day, idx) => {
              if (!day) return <div key={idx} />;
              const disabled = isDisabled(day);
              const selected = isSelected(day);
              const today    = isToday(day);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  onClick={() => !disabled && handleDayClick(day)}
                  className={[
                    'h-8 w-full text-xs rounded-lg font-medium transition-colors',
                    disabled  ? 'text-gray-300 cursor-not-allowed'                             : '',
                    selected  ? 'bg-teal-600 text-white shadow-sm'                             : '',
                    !selected && today    ? 'bg-teal-50 text-teal-700 font-bold ring-1 ring-teal-300' : '',
                    !selected && !today && !disabled ? 'text-gray-700 hover:bg-gray-100'       : '',
                  ].join(' ')}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Rodapé — atalho Hoje */}
          <div className="mt-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={handleTodayClick}
              className="w-full text-xs font-semibold text-teal-600 hover:text-teal-800 py-1.5 hover:bg-teal-50 rounded-lg transition-colors"
            >
              Hoje
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
