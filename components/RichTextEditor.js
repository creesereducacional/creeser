import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

/**
 * Função de limpeza conservadora de quebras e espaços em excesso.
 * Preserva:
 * - Parágrafos legítimos
 * - Tabelas, linhas e células
 * - Elementos com texto
 * - Até 2 <br> consecutivos (espaçamento padrão entre parágrafos)
 * Remove:
 * - Sequências de 3 ou mais <br> seguidos -> reduz para 2
 * - Parágrafos vazios repetidos (<p><br></p><p><br></p>)
 * - &nbsp; consecutivos em excesso (mais de 2 seguidos em áreas de espaçamento)
 * - Quebras soltas e espaços residuais no final do documento
 */
export function cleanExcessiveWhitespace(html) {
  if (!html || typeof html !== 'string') return '';
  let cleaned = html;

  // 1. Reduz 3 ou mais <br> consecutivos para no máximo 2 <br>
  cleaned = cleaned.replace(/(?:<br\s*\/?>\s*){3,}/gi, '<br><br>');

  // 2. Reduz parágrafos vazios múltiplos contendo apenas <br> ou &nbsp;
  cleaned = cleaned.replace(/(?:<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*){2,}/gi, '<p><br></p>');

  // 3. Remove quebras <br> acumuladas imediatamente antes de fechamento de divs ou tabelas
  cleaned = cleaned.replace(/(?:<br\s*\/?>\s*)+(<\/(?:div|td|th|li)>)/gi, '$1');

  // 4. Remove quebras <br> ou parágrafos vazios acumulados no final absoluto do documento
  cleaned = cleaned.replace(/(?:<br\s*\/?>|\s|&nbsp;|<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>)+$/gi, '');

  return cleaned;
}

const RichTextEditor = forwardRef(function RichTextEditor(
  {
    value,
    onChange,
    placeholder = 'Digite seu texto aqui...',
    minHeight = '180px',
    maxHeight = '550px',
    showSourceToggle = true,
    showCleanWhitespace = true,
  },
  ref
) {
  const editorRef = useRef(null);
  const selectionRangeRef = useRef(null);
  const [isSourceMode, setIsSourceMode] = useState(false);
  const [sourceCode, setSourceCode] = useState(value || '');
  const [historyBeforeClean, setHistoryBeforeClean] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Sincroniza valor recebido com o editor contentEditable
  useEffect(() => {
    const nextValue = value || '';
    setSourceCode(nextValue);

    if (!editorRef.current || isSourceMode) return;

    if (editorRef.current.innerHTML !== nextValue) {
      editorRef.current.innerHTML = nextValue;
      normalizeListStyles();
    }
  }, [value, isSourceMode]);

  // Limpa toast temporário
  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3500);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const normalizeListStyles = () => {
    if (!editorRef.current) return;

    const unorderedLists = editorRef.current.querySelectorAll('ul');
    unorderedLists.forEach((ul) => {
      ul.style.listStyleType = 'disc';
      ul.style.paddingLeft = '1.5rem';
      ul.style.margin = '0.5rem 0';
    });

    const orderedLists = editorRef.current.querySelectorAll('ol');
    orderedLists.forEach((ol) => {
      ol.style.listStyleType = 'decimal';
      ol.style.paddingLeft = '1.5rem';
      ol.style.margin = '0.5rem 0';
    });
  };

  const saveSelection = () => {
    if (!editorRef.current || isSourceMode) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const anchorNode = selection.anchorNode;
    const focusNode = selection.focusNode;
    const anchorInside = anchorNode && editorRef.current.contains(anchorNode);
    const focusInside = focusNode && editorRef.current.contains(focusNode);

    if (anchorInside && focusInside) {
      selectionRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    if (!editorRef.current || !selectionRangeRef.current || isSourceMode) return;

    try {
      editorRef.current.focus();
      const selection = window.getSelection();
      if (!selection) return;

      selection.removeAllRanges();
      selection.addRange(selectionRangeRef.current);
    } catch {
      selectionRangeRef.current = null;
    }
  };

  const ensureSelectionInEditor = () => {
    if (!editorRef.current || isSourceMode) return;

    const selection = window.getSelection();
    if (!selection) return;

    const anchorNode = selection.anchorNode;
    const insideEditor = Boolean(anchorNode && editorRef.current.contains(anchorNode));
    if (selection.rangeCount > 0 && insideEditor) return;

    const range = document.createRange();
    range.selectNodeContents(editorRef.current);
    range.collapse(false);

    selection.removeAllRanges();
    selection.addRange(range);
    selectionRangeRef.current = range.cloneRange();
  };

  const execCommand = (command, val = null) => {
    if (isSourceMode) return;
    restoreSelection();
    ensureSelectionInEditor();
    document.execCommand(command, false, val);
    saveSelection();
    updateContent();
  };

  useEffect(() => {
    const handleSelectionChange = () => {
      saveSelection();
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [isSourceMode]);

  const updateContent = () => {
    if (editorRef.current && !isSourceMode) {
      normalizeListStyles();
      const html = editorRef.current.innerHTML;
      setSourceCode(html);
      onChange?.(html);
    }
  };

  // Tratamento Inteligente de Teclado
  const handleKeyDown = (e) => {
    if (isSourceMode) return;

    const selection = window.getSelection();
    const anchorNode = selection?.anchorNode || null;
    const anchorElement = anchorNode && anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;
    const insideListItem = Boolean(anchorElement?.closest && anchorElement.closest('li'));

    if (insideListItem) {
      return;
    }

    // 1. Shift+Enter = quebra simples (<br>); Enter regular = espaçamento normal (<br><br> ou <p>)
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        document.execCommand('insertHTML', false, '<br>');
      } else {
        document.execCommand('insertHTML', false, '<br><br>');
      }
      updateContent();
      return;
    }

    // 2. Backspace / Delete: se o cursor estiver adjacente a múltiplos <br>, permite remoção imediata
    if (e.key === 'Backspace' || e.key === 'Delete') {
      // Deixa o navegador executar nativamente a remoção
      setTimeout(() => {
        updateContent();
      }, 0);
    }
  };

  const insertText = (text) => {
    if (isSourceMode) {
      const newSource = (sourceCode || '') + (sourceCode && !sourceCode.endsWith(' ') ? ' ' : '') + text;
      setSourceCode(newSource);
      onChange?.(newSource);
      return;
    }

    if (!editorRef.current) return;

    restoreSelection();
    editorRef.current.focus();

    const selection = window.getSelection();
    const hasRange = Boolean(selection && selection.rangeCount > 0);
    const anchorNode = selection?.anchorNode || null;
    const selectionInsideEditor = Boolean(anchorNode && editorRef.current.contains(anchorNode));

    if (hasRange && selectionInsideEditor) {
      const range = selection.getRangeAt(0);
      range.deleteContents();

      const textNode = document.createTextNode(text);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);

      selection.removeAllRanges();
      selection.addRange(range);
      selectionRangeRef.current = range.cloneRange();
    } else {
      const current = editorRef.current.innerHTML || '';
      const separator = current && !current.endsWith(' ') ? ' ' : '';
      editorRef.current.innerHTML = `${current}${separator}${text}`;
    }

    updateContent();
  };

  // Alternar entre modo Visual e modo Código Fonte HTML
  const toggleSourceMode = () => {
    if (isSourceMode) {
      // Saindo do modo fonte para visual
      if (editorRef.current) {
        editorRef.current.innerHTML = sourceCode || '';
        normalizeListStyles();
      }
      setIsSourceMode(false);
      onChange?.(sourceCode || '');
      setToastMsg('Modo visual ativado.');
    } else {
      // Entrando no modo fonte
      const currentHtml = editorRef.current ? editorRef.current.innerHTML : (value || '');
      setSourceCode(currentHtml);
      setIsSourceMode(true);
      setToastMsg('Modo HTML ativado: você pode inspecionar e editar as tags diretamente.');
    }
  };

  // Handler da limpeza conservadora de espaços
  const handleCleanWhitespace = () => {
    const currentHtml = isSourceMode
      ? sourceCode
      : (editorRef.current ? editorRef.current.innerHTML : (value || ''));

    if (!currentHtml || !currentHtml.trim()) return;

    const cleaned = cleanExcessiveWhitespace(currentHtml);

    if (cleaned === currentHtml) {
      setToastMsg('Nenhum espaço excessivo encontrado.');
      return;
    }

    // Salva histórico para desfazer
    setHistoryBeforeClean(currentHtml);

    if (isSourceMode) {
      setSourceCode(cleaned);
    } else if (editorRef.current) {
      editorRef.current.innerHTML = cleaned;
      normalizeListStyles();
    }

    onChange?.(cleaned);
    setToastMsg('Espaços e quebras excessivas limpos! (Clique em Desfazer se necessário)');
  };

  // Desfazer limpeza
  const handleUndoClean = () => {
    if (historyBeforeClean === null) return;
    const prev = historyBeforeClean;
    setHistoryBeforeClean(null);

    if (isSourceMode) {
      setSourceCode(prev);
    } else if (editorRef.current) {
      editorRef.current.innerHTML = prev;
      normalizeListStyles();
    }

    onChange?.(prev);
    setToastMsg('Limpeza desfeita com sucesso.');
  };

  useImperativeHandle(ref, () => ({
    insertText,
    focus: () => {
      if (!isSourceMode) editorRef.current?.focus();
    },
    cleanWhitespace: handleCleanWhitespace,
    toggleSourceMode,
  }));

  const buttonClass =
    'w-8 h-8 text-sm bg-white border border-slate-300 rounded hover:bg-slate-100 transition flex items-center justify-center text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed';

  const handleToolbarMouseDown = (e) => {
    if (e.target.closest('button')) {
      e.preventDefault();
    }
  };

  return (
    <div className="border border-slate-300 rounded-md overflow-hidden bg-white shadow-xs">
      {/* Toolbar */}
      <div className="bg-gray-100 border-b border-slate-200 p-2" onMouseDown={handleToolbarMouseDown}>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {/* Controles de Formatação Visual (desabilitados em modo código) */}
          <div className="flex flex-wrap items-center gap-1">
            <select
              disabled={isSourceMode}
              onChange={(e) => execCommand('fontName', e.target.value)}
              className="h-8 px-2 text-xs bg-white border border-slate-300 rounded min-w-[110px] disabled:bg-gray-100 disabled:text-gray-400"
              defaultValue="Calibri"
              title="Fonte"
            >
              <option value="Calibri">Calibri</option>
              <option value="Arial">Arial</option>
              <option value="Times New Roman">Times New Roman</option>
              <option value="Verdana">Verdana</option>
              <option value="Tahoma">Tahoma</option>
            </select>

            <select
              disabled={isSourceMode}
              onChange={(e) => execCommand('fontSize', e.target.value)}
              className="h-8 px-2 text-xs bg-white border border-slate-300 rounded w-[55px] disabled:bg-gray-100 disabled:text-gray-400"
              defaultValue="3"
              title="Tamanho"
            >
              <option value="1">8</option>
              <option value="2">10</option>
              <option value="3">11</option>
              <option value="4">14</option>
              <option value="5">18</option>
              <option value="6">24</option>
              <option value="7">36</option>
            </select>

            <div className="h-6 w-px bg-slate-300 mx-1" />

            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('bold')}
              className={buttonClass}
              title="Negrito"
            >
              <strong>N</strong>
            </button>
            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('italic')}
              className={buttonClass}
              title="Itálico"
            >
              <em>I</em>
            </button>
            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('underline')}
              className={buttonClass}
              title="Sublinhado"
            >
              <u>S</u>
            </button>

            <input
              type="color"
              disabled={isSourceMode}
              onChange={(e) => execCommand('foreColor', e.target.value)}
              defaultValue="#000000"
              className="w-8 h-8 p-0 border border-slate-300 rounded bg-white cursor-pointer disabled:opacity-40"
              title="Cor do texto"
            />

            <div className="h-6 w-px bg-slate-300 mx-1" />

            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('justifyLeft')}
              className={buttonClass}
              title="Alinhar à esquerda"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M2 3.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M2 6.5H11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M2 9.5H13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M2 12.5H10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('justifyCenter')}
              className={buttonClass}
              title="Centralizar"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M2 3.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M4 6.5H12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M3 9.5H13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M5 12.5H11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('justifyRight')}
              className={buttonClass}
              title="Alinhar à direita"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M2 3.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M5 6.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M3 9.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M6 12.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              disabled={isSourceMode}
              onClick={() => execCommand('justifyFull')}
              className={buttonClass}
              title="Justificar"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M2 3.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M2 6.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M2 9.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M2 12.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          {/* Botões Especiais: Limpeza Conservadora e Alternância de Código Fonte HTML */}
          <div className="flex items-center gap-1.5 ml-auto">
            {showCleanWhitespace && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCleanWhitespace}
                  className="h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded hover:bg-slate-50 text-slate-700 transition flex items-center gap-1.5 shadow-2xs"
                  title="Remove quebras consecutivas excessivas e espaços vazios no final"
                >
                  <span>🧹</span>
                  <span className="hidden sm:inline">Limpar espaços excessivos</span>
                </button>
                {historyBeforeClean !== null && (
                  <button
                    type="button"
                    onClick={handleUndoClean}
                    className="h-8 px-2 text-xs font-semibold bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 text-amber-800 transition shadow-2xs"
                    title="Desfazer a última limpeza de espaços"
                  >
                    ↩ Desfazer
                  </button>
                )}
              </div>
            )}

            {showSourceToggle && (
              <button
                type="button"
                onClick={toggleSourceMode}
                className={`h-8 px-2.5 text-xs font-bold rounded border transition flex items-center gap-1 shadow-2xs ${
                  isSourceMode
                    ? 'bg-teal-700 text-white border-teal-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
                title={isSourceMode ? 'Voltar para modo visual' : 'Visualizar e editar código HTML'}
              >
                <span>&lt;/&gt;</span>
                <span className="hidden sm:inline">{isSourceMode ? 'Visual' : 'HTML'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Toast informativo */}
      {toastMsg && (
        <div className="bg-slate-800 text-white text-xs px-3 py-1.5 flex items-center justify-between transition-all">
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-slate-400 hover:text-white ml-2 text-sm leading-none"
          >
            &times;
          </button>
        </div>
      )}

      {/* Área de Edição */}
      {isSourceMode ? (
        <div className="relative">
          <textarea
            value={sourceCode}
            onChange={(e) => {
              setSourceCode(e.target.value);
              onChange?.(e.target.value);
            }}
            placeholder="Edite o código HTML do modelo aqui..."
            className="w-full p-4 font-mono text-xs text-slate-800 bg-slate-50 focus:outline-none focus:bg-white resize-y leading-relaxed"
            style={{ minHeight, maxHeight: '650px' }}
          />
          <div className="absolute right-3 bottom-2 text-[10px] text-slate-400 bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 pointer-events-none">
            Modo HTML Ativo
          </div>
        </div>
      ) : (
        <div
          ref={editorRef}
          contentEditable
          placeholder={placeholder}
          className="p-4 focus:outline-none bg-white text-slate-800 leading-relaxed transition-all"
          onInput={updateContent}
          onMouseUp={saveSelection}
          onKeyUp={saveSelection}
          onFocus={saveSelection}
          onBlur={updateContent}
          onKeyDown={handleKeyDown}
          style={{
            minHeight,
            maxHeight,
            overflowY: 'auto',
          }}
        />
      )}
    </div>
  );
});

export default RichTextEditor;
