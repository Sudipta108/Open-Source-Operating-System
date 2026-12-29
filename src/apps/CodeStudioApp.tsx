import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileCode2,
  FilePlus2,
  PanelLeft,
  Play,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  detectLangFromName,
  LANG_META,
  runCode,
  type CodeLang,
  type RunOutput,
} from '../os/langRunners';
import { useOs } from '../os/OsContext';
import {
  baseName,
  displayPath,
  HOME_DIR,
  listChildren,
  normalizePath,
  upsertFile,
} from '../os/vfs';

interface CodeStudioAppProps {
  windowId: string;
  launchData?: Record<string, string>;
}

const KEYWORDS: Record<CodeLang, Set<string>> = {
  c: new Set(['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'sizeof', 'struct', 'typedef', 'const', 'static']),
  cpp: new Set(['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'using', 'namespace', 'std', 'new', 'delete', 'class', 'public', 'private', 'const', 'static', 'nullptr']),
  java: new Set(['public', 'private', 'protected', 'class', 'static', 'final', 'new', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'import', 'package', 'this', 'true', 'false', 'null']),
  python: new Set(['def', 'return', 'if', 'elif', 'else', 'for', 'in', 'while', 'break', 'continue', 'pass', 'import', 'from', 'and', 'or', 'not', 'True', 'False', 'None', 'class']),
};

const TYPES: Record<CodeLang, Set<string>> = {
  c: new Set(['int', 'long', 'short', 'float', 'double', 'char', 'void', 'bool', 'unsigned', 'signed', 'size_t']),
  cpp: new Set(['int', 'long', 'short', 'float', 'double', 'char', 'void', 'bool', 'string', 'auto', 'unsigned', 'size_t']),
  java: new Set(['int', 'long', 'short', 'float', 'double', 'char', 'void', 'boolean', 'String', 'Scanner', 'System', 'Math']),
  python: new Set(['print', 'input', 'range', 'len', 'int', 'float', 'str', 'sum', 'min', 'max', 'abs', 'sorted', 'round']),
};

function renderHighlightedLine(line: string, lang: CodeLang, lineKey: number): React.ReactNode {
  if (!line) return '\n';
  const trimmed = line.trimStart();
  if (
    (lang === 'python' && trimmed.startsWith('#')) ||
    (lang !== 'python' && (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')))
  ) {
    return (
      <span key={lineKey} className="text-slate-400 dark:text-slate-500 italic">
        {line + '\n'}
      </span>
    );
  }
  if ((lang === 'c' || lang === 'cpp') && trimmed.startsWith('#')) {
    return (
      <span key={lineKey} className="text-violet-600 dark:text-violet-400">
        {line + '\n'}
      </span>
    );
  }

  const kw = KEYWORDS[lang];
  const ty = TYPES[lang];
  const tokenRegex = /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let pIdx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('//')) {
      parts.push(
        <span key={pIdx++} className="text-slate-400 dark:text-slate-500 italic">
          {tok}
        </span>,
      );
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      parts.push(
        <span key={pIdx++} className="text-emerald-700 dark:text-emerald-400">
          {tok}
        </span>,
      );
    } else if (/^\d/.test(tok)) {
      parts.push(
        <span key={pIdx++} className="text-amber-700 dark:text-amber-300">
          {tok}
        </span>,
      );
    } else if (kw.has(tok)) {
      parts.push(
        <span key={pIdx++} className="text-sky-700 dark:text-sky-400 font-medium">
          {tok}
        </span>,
      );
    } else if (ty.has(tok)) {
      parts.push(
        <span key={pIdx++} className="text-cyan-700 dark:text-teal-300">
          {tok}
        </span>,
      );
    } else {
      parts.push(tok);
    }
    lastIdx = tokenRegex.lastIndex;
  }
  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }
  parts.push('\n');
  return <React.Fragment key={lineKey}>{parts}</React.Fragment>;
}

const CODE_EXTS = ['.c', '.cpp', '.cc', '.h', '.java', '.py'];

export function CodeStudioApp({ windowId, launchData }: CodeStudioAppProps) {
  const { vfs, setVfs, updateWindowTitle, notify } = useOs();
  const projectsDir = `${HOME_DIR}/Projects`;

  const initialPath = launchData?.path ? normalizePath(launchData.path) : `${projectsDir}/main.c`;
  const initialLang = detectLangFromName(initialPath);
  const initialCode = vfs[initialPath]?.content ?? LANG_META[initialLang].template;

  const [filePath, setFilePath] = useState<string>(initialPath);
  const [lang, setLang] = useState<CodeLang>(initialLang);
  const [code, setCode] = useState<string>(initialCode);
  const [savedCode, setSavedCode] = useState<string>(initialCode);
  const [stdin, setStdin] = useState<string>('');
  const [consoleTab, setConsoleTab] = useState<'output' | 'stdin'>('output');
  const [result, setResult] = useState<RunOutput | null>(null);
  const [showSidebar, setShowSidebar] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [newFileModal, setNewFileModal] = useState<boolean>(false);
  const [newFileName, setNewFileName] = useState<string>('program.cpp');

  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const projectFiles = useMemo(() => {
    return listChildren(vfs, projectsDir, false).filter(
      (n) => n.type === 'file' && CODE_EXTS.some((ext) => n.name.toLowerCase().endsWith(ext)),
    );
  }, [vfs, projectsDir]);

  useEffect(() => {
    if (launchData?.path) {
      const target = normalizePath(launchData.path);
      const node = vfs[target];
      if (node && node.type === 'file') {
        setFilePath(target);
        setLang(detectLangFromName(node.name));
        setCode(node.content ?? '');
        setSavedCode(node.content ?? '');
        setResult(null);
      }
    }
  }, [launchData?._seq, launchData?.path]);

  const dirty = code !== savedCode;

  useEffect(() => {
    updateWindowTitle(windowId, `${dirty ? '* ' : ''}${baseName(filePath)} — Code Studio`);
  }, [filePath, dirty, updateWindowTitle, windowId]);

  const handleSave = () => {
    setVfs((prev) => upsertFile(prev, filePath, code));
    setSavedCode(code);
    notify('Saved', displayPath(filePath));
  };

  const handleRun = () => {
    setVfs((prev) => upsertFile(prev, filePath, code));
    setSavedCode(code);
    const out = runCode(lang, code, stdin, baseName(filePath));
    setResult(out);
    setConsoleTab('output');
  };

  const handleSelectFile = (path: string) => {
    const node = vfs[path];
    if (!node || node.type !== 'file') return;
    setFilePath(path);
    setLang(detectLangFromName(node.name));
    setCode(node.content ?? '');
    setSavedCode(node.content ?? '');
    setResult(null);
  };

  const handleSwitchLang = (nextLang: CodeLang) => {
    setLang(nextLang);
    const targetName = LANG_META[nextLang].defaultFile;
    const targetPath = `${projectsDir}/${targetName}`;
    if (vfs[targetPath]?.type === 'file') {
      handleSelectFile(targetPath);
    } else {
      const tpl = LANG_META[nextLang].template;
      setFilePath(targetPath);
      setCode(tpl);
      setSavedCode('');
      setResult(null);
    }
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFileName.trim().replace(/\//g, '');
    if (!cleaned) return;
    const targetPath = `${projectsDir}/${cleaned}`;
    const detected = detectLangFromName(cleaned);
    const starter = vfs[targetPath]?.content ?? LANG_META[detected].template;
    setVfs((prev) => upsertFile(prev, targetPath, starter));
    setFilePath(targetPath);
    setLang(detected);
    setCode(starter);
    setSavedCode(starter);
    setNewFileModal(false);
    setResult(null);
  };

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleSave();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      setCode(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 4;
      });
      return;
    }
    if (e.key === 'Enter') {
      const el = e.currentTarget;
      const start = el.selectionStart;
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const indentMatch = currentLine.match(/^\s*/);
      let indent = indentMatch ? indentMatch[0] : '';
      const trimmedEnd = currentLine.trimEnd();
      if (trimmedEnd.endsWith('{') || (lang === 'python' && trimmedEnd.endsWith(':'))) {
        indent += '    ';
      }
      if (indent) {
        e.preventDefault();
        const next = code.slice(0, start) + '\n' + indent + code.slice(el.selectionEnd);
        setCode(next);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 1 + indent.length;
        });
      }
    }
  };

  const lines = useMemo(() => code.split('\n'), [code]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#0f1318] text-slate-900 dark:text-slate-100">
      {/* Top Toolbar */}
      <div className="h-11 px-2 sm:px-3 bg-slate-50 dark:bg-[#151b23] border-b border-slate-200 dark:border-white/8 flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setShowSidebar((s) => !s)}
            className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 shrink-0"
            title="Toggle project files"
          >
            <PanelLeft size={15} />
          </button>

          {/* Language selector segmented buttons */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-200/75 dark:bg-white/6 shrink-0">
            {(['c', 'cpp', 'java', 'python'] as CodeLang[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSwitchLang(id)}
                className={`px-2 sm:px-2.5 h-6 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  lang === id
                    ? 'bg-white dark:bg-[#1e2631] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {LANG_META[id].label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCode(LANG_META[lang].template);
              setResult(null);
            }}
            className="h-8 sm:h-7 px-2 sm:px-2.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 inline-flex items-center gap-1"
            title="Reset to language template"
            aria-label="Reset to language template"
          >
            <RotateCcw size={13} />
            <span className="hidden sm:inline">Template</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="h-8 sm:h-7 px-2 sm:px-2.5 rounded-md text-xs font-medium bg-slate-200/80 dark:bg-white/8 hover:bg-slate-300/80 dark:hover:bg-white/14 inline-flex items-center gap-1"
            title="Save (Ctrl+S)"
            aria-label="Save file"
          >
            <Save size={13} />
            <span className="hidden sm:inline">Save</span>
          </button>
          <button
            type="button"
            onClick={handleRun}
            className="h-8 sm:h-7 px-2.5 sm:px-3 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5"
            title="Run program (Ctrl+Enter)"
          >
            <Play size={12} />
            Run
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Sidebar explorer (overlay drawer on mobile, split pane on desktop) */}
        {showSidebar && (
          <aside className="absolute md:static inset-y-0 left-0 z-10 w-52 md:w-44 shrink-0 border-r border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#12171e] flex flex-col shadow-xl md:shadow-none">
            <div className="h-9 md:h-8 px-3 flex items-center justify-between border-b border-slate-200 dark:border-white/6">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Projects
              </span>
              <button
                type="button"
                onClick={() => {
                  setNewFileName(`program${LANG_META[lang].ext}`);
                  setNewFileModal(true);
                }}
                className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400"
                title="New source file"
              >
                <FilePlus2 size={13} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto os-scroll p-1.5 space-y-0.5">
              {projectFiles.map((node) => {
                const active = node.path === filePath;
                return (
                  <button
                    key={node.path}
                    type="button"
                    onClick={() => {
                      handleSelectFile(node.path);
                      if (typeof window !== 'undefined' && window.innerWidth < 768) {
                        setShowSidebar(false);
                      }
                    }}
                    className={`w-full h-9 md:h-7 px-2 rounded-md flex items-center gap-2 text-xs text-left transition-colors ${
                      active
                        ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)] font-medium'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8'
                    }`}
                  >
                    <FileCode2 size={13} className="shrink-0 opacity-75" />
                    <span className="truncate font-mono text-[11px]">{node.name}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Editor + Console vertical split */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Code editor area */}
          <div className="flex-1 min-h-0 flex relative overflow-hidden font-mono text-[13px] leading-[1.6]">
            {/* Gutter */}
            <div
              ref={gutterRef}
              className="w-11 shrink-0 py-3 pr-2.5 text-right text-slate-400 dark:text-slate-600 bg-slate-50 dark:bg-[#0c1014] border-r border-slate-200 dark:border-white/5 overflow-hidden tabular-nums select-none"
              aria-hidden="true"
            >
              {lines.map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>

            {/* Overlay editor */}
            <div className="relative flex-1 min-w-0 overflow-hidden bg-white dark:bg-[#0f1318]">
              <pre
                ref={preRef}
                aria-hidden="true"
                className="absolute inset-0 m-0 p-3 overflow-hidden whitespace-pre pointer-events-none font-mono text-[13px] leading-[1.6] text-slate-900 dark:text-slate-100"
              >
                {lines.map((ln, idx) => renderHighlightedLine(ln, lang, idx))}
              </pre>
              <textarea
                ref={textareaRef}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onScroll={syncScroll}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                aria-label="Source code editor"
                className="absolute inset-0 w-full h-full m-0 p-3 bg-transparent text-transparent caret-slate-900 dark:caret-sky-400 selection:bg-sky-500/25 resize-none outline-none overflow-auto os-scroll whitespace-pre font-mono text-[13px] leading-[1.6] selectable"
              />
            </div>
          </div>

          {/* Bottom Console */}
          <div className="h-44 shrink-0 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e13] flex flex-col">
            <div className="h-8 px-3 border-b border-slate-200 dark:border-white/8 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setConsoleTab('output')}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-medium ${
                    consoleTab === 'output'
                      ? 'bg-slate-200 dark:bg-white/12 text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Output
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('stdin')}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-medium ${
                    consoleTab === 'stdin'
                      ? 'bg-slate-200 dark:bg-white/12 text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Stdin
                </button>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {result && (
                  <span>
                    {result.ok ? 'Exit 0' : `Exit ${result.exitCode}`} · {result.elapsedMs.toFixed(1)} ms
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="hover:text-slate-900 dark:hover:text-white"
                  title="Clear output"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {consoleTab === 'output' ? (
              <div className="flex-1 overflow-y-auto os-scroll p-3 font-mono text-xs leading-relaxed selectable">
                {!result ? (
                  <div className="text-slate-400 dark:text-slate-500">
                    Click Run (or press Ctrl+Enter) to execute your {LANG_META[lang].label} program.
                  </div>
                ) : (
                  <>
                    {result.output && (
                      <pre className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                        {result.output}
                      </pre>
                    )}
                    {result.errors.map((err, i) => (
                      <div key={i} className="text-rose-600 dark:text-rose-400 whitespace-pre-wrap">
                        {err}
                      </div>
                    ))}
                    {result.ok && !result.output && (
                      <div className="text-slate-400">(Program finished with no output)</div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <textarea
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                placeholder="Enter input values for scanf, cin, Scanner, or input() — separated by spaces or new lines..."
                className="flex-1 w-full p-3 bg-transparent font-mono text-xs outline-none resize-none text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 selectable"
              />
            )}
          </div>
        </div>
      </div>

      {/* New File Modal */}
      {newFileModal && (
        <div
          className="absolute inset-0 bg-black/40 flex items-center justify-center p-4 z-20"
          onClick={() => setNewFileModal(false)}
        >
          <form
            onSubmit={handleCreateFile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl bg-white dark:bg-[#1a2029] border border-slate-300 dark:border-white/12 p-4 shadow-2xl space-y-3"
          >
            <h3 className="text-sm font-semibold">New Source File</h3>
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="main.cpp, Main.java, script.py..."
              autoFocus
              className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/8 border border-slate-200 dark:border-white/12 text-xs font-mono outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFileModal(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
