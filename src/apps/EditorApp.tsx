import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, FilePlus2, Globe, Play, Save, X } from 'lucide-react';
import { useOs } from '../os/OsContext';
import { baseName, displayPath, HOME_DIR, normalizePath, parentPath, upsertFile } from '../os/vfs';

interface EditorAppProps {
  windowId: string;
  launchData?: Record<string, string>;
}

interface EditorTab {
  id: string;
  path: string;
  title: string;
  content: string;
  savedContent: string;
}

function renderSimpleMarkdown(md: string): React.ReactNode[] {
  return md.split('\n').map((line, i) => {
    if (line.startsWith('### ')) {
      return (
        <h3 key={i} className="text-base font-semibold mt-4 mb-1.5">
          {line.slice(4)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={i} className="text-lg font-semibold mt-5 mb-2 border-b border-slate-200 dark:border-white/10 pb-1">
          {line.slice(3)}
        </h2>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h1 key={i} className="text-2xl font-bold mb-3">
          {line.slice(2)}
        </h1>
      );
    }
    if (line.startsWith('- ')) {
      return (
        <li key={i} className="ml-5 list-disc leading-relaxed">
          {line.slice(2).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')}
        </li>
      );
    }
    if (!line.trim()) return <div key={i} className="h-2.5" />;
    return (
      <p key={i} className="leading-relaxed">
        {line.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')}
      </p>
    );
  });
}

export function EditorApp({ windowId, launchData }: EditorAppProps) {
  const { vfs, setVfs, updateWindowTitle, openApp, notify } = useOs();
  const initialPath = launchData?.path ? normalizePath(launchData.path) : `${HOME_DIR}/Documents/welcome.txt`;

  const [tabs, setTabs] = useState<EditorTab[]>(() => {
    const content = vfs[initialPath]?.content ?? '';
    return [
      {
        id: initialPath,
        path: initialPath,
        title: baseName(initialPath),
        content,
        savedContent: content,
      },
    ];
  });
  const [activeId, setActiveId] = useState<string>(initialPath);
  const [previewMd, setPreviewMd] = useState(false);
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [saveAsPath, setSaveAsPath] = useState(`${HOME_DIR}/Documents/untitled.txt`);

  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0];

  useEffect(() => {
    if (!launchData?.path) return;
    const p = normalizePath(launchData.path);
    const node = vfs[p];
    if (!node || node.type !== 'file') return;
    setTabs((prev) => {
      if (prev.some((t) => t.path === p)) return prev;
      return [
        ...prev,
        {
          id: p,
          path: p,
          title: baseName(p),
          content: node.content ?? '',
          savedContent: node.content ?? '',
        },
      ];
    });
    setActiveId(p);
  }, [launchData?._seq, launchData?.path]);

  useEffect(() => {
    if (!activeTab) return;
    const dirty = activeTab.content !== activeTab.savedContent;
    updateWindowTitle(windowId, `${dirty ? '● ' : ''}${activeTab.title} — Text Editor`);
  }, [activeTab, updateWindowTitle, windowId]);

  const handleSave = () => {
    if (!activeTab) return;
    if (activeTab.path.startsWith('untitled:')) {
      setSaveAsPath(`${HOME_DIR}/Documents/${activeTab.title}`);
      setShowSaveAs(true);
      return;
    }
    setVfs((prev) => upsertFile(prev, activeTab.path, activeTab.content));
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, savedContent: t.content } : t)),
    );
    notify('File Saved', displayPath(activeTab.path));
  };

  const handleSaveAs = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab) return;
    const dest = normalizePath(saveAsPath);
    setVfs((prev) => upsertFile(prev, dest, activeTab.content));
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, id: dest, path: dest, title: baseName(dest), savedContent: t.content }
          : t,
      ),
    );
    setActiveId(dest);
    setShowSaveAs(false);
    notify('File Saved', displayPath(dest));
  };

  const handleNewTab = () => {
    const id = `untitled:${Date.now()}`;
    const newTab: EditorTab = {
      id,
      path: id,
      title: 'untitled.txt',
      content: '',
      savedContent: '',
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveId(id);
    setPreviewMd(false);
  };

  const closeTab = (id: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (next.length === 0) {
        const fallbackId = `untitled:${Date.now()}`;
        setActiveId(fallbackId);
        return [{ id: fallbackId, path: fallbackId, title: 'untitled.txt', content: '', savedContent: '' }];
      }
      if (activeId === id) setActiveId(next[next.length - 1].id);
      return next;
    });
  };

  const handleDownload = () => {
    if (!activeTab) return;
    const blob = new Blob([activeTab.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTab.title;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => {
    const text = activeTab?.content ?? '';
    const lineCount = text.split('\n').length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    return { lineCount, words, chars: text.length };
  }, [activeTab?.content]);

  const isMarkdown = activeTab?.title.endsWith('.md');
  const isHtml = activeTab?.title.endsWith('.html');
  const isC = activeTab?.title.endsWith('.c');

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleSave();
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const val = activeTab.content;
      const nextVal = val.slice(0, start) + '  ' + val.slice(end);
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, content: nextVal } : t)));
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100">
      {/* Tabs + Actions */}
      <div className="h-9 px-2 bg-slate-100 dark:bg-[#161b22] border-b border-slate-200 dark:border-white/8 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto overflow-y-hidden no-scrollbar">
          {tabs.map((tab) => {
            const active = tab.id === activeTab?.id;
            const dirty = tab.content !== tab.savedContent;
            return (
              <div
                key={tab.id}
                className={`h-7 px-2.5 rounded-md flex items-center gap-2 text-xs shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#11151a] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/6'
                }`}
                onClick={() => setActiveId(tab.id)}
              >
                <span className="truncate max-w-[140px]">
                  {dirty ? '* ' : ''}
                  {tab.title}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  aria-label="Close tab"
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleNewTab}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/8 shrink-0"
            title="New file"
          >
            <FilePlus2 size={14} />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isMarkdown && (
            <button
              type="button"
              onClick={() => setPreviewMd((p) => !p)}
              className={`h-8 sm:h-7 px-2 rounded-md inline-flex items-center gap-1 text-xs font-medium ${
                previewMd
                  ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8'
              }`}
              aria-label="Toggle Markdown preview"
            >
              <Eye size={13} />
              <span className="hidden sm:inline">Preview</span>
            </button>
          )}
          {isC && !activeTab.path.startsWith('untitled:') && (
            <button
              type="button"
              onClick={() => {
                handleSave();
                const outBin = activeTab.title.slice(0, -2);
                openApp('terminal', {
                  cwd: parentPath(activeTab.path),
                  run: `gcc ${activeTab.title} -o ${outBin} && ./${outBin}`,
                });
              }}
              className="h-8 sm:h-7 px-2.5 rounded-md inline-flex items-center gap-1 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500"
              title="Compile and run C program in Terminal"
            >
              <Play size={12} />
              <span className="hidden sm:inline">Run C</span>
            </button>
          )}
          {isHtml && !activeTab.path.startsWith('untitled:') && (
            <button
              type="button"
              onClick={() => {
                handleSave();
                openApp('browser', { url: `file://${activeTab.path}` });
              }}
              className="h-8 sm:h-7 px-2 rounded-md inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8"
              title="Open in Browser"
            >
              <Globe size={13} />
              <span className="hidden sm:inline">Run</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="h-8 sm:h-7 px-2.5 rounded-md inline-flex items-center gap-1 text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90"
            title="Save (Ctrl+S)"
          >
            <Save size={13} />
            <span className="hidden sm:inline">Save</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8"
            title="Download file"
            aria-label="Download file"
          >
            <Download size={13} />
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {previewMd && isMarkdown ? (
          <div className="flex-1 overflow-y-auto os-scroll p-6 max-w-3xl text-sm selectable">
            {renderSimpleMarkdown(activeTab.content)}
          </div>
        ) : (
          <div className="flex-1 flex min-h-0 overflow-hidden font-mono text-[13px] leading-[1.6]">
            {/* Line numbers */}
            <div
              className="w-11 shrink-0 py-3 pr-2.5 text-right text-slate-400 dark:text-slate-600 bg-slate-50 dark:bg-[#0d1116] border-r border-slate-200 dark:border-white/5 overflow-hidden tabular-nums select-none"
              aria-hidden="true"
            >
              {Array.from({ length: Math.max(1, stats.lineCount) }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={activeTab?.content ?? ''}
              onChange={(e) =>
                setTabs((prev) =>
                  prev.map((t) => (t.id === activeTab.id ? { ...t, content: e.target.value } : t)),
                )
              }
              onKeyDown={onKeyDown}
              spellCheck={false}
              className="flex-1 min-w-0 p-3 bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100 outline-none resize-none os-scroll overflow-y-auto selectable"
            />
          </div>
        )}
      </div>

      {/* Footer status */}
      <div className="h-7 px-3 border-t border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#141920] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
        <span className="truncate font-mono">
          {activeTab?.path.startsWith('untitled:') ? 'Unsaved buffer' : displayPath(activeTab.path)}
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <span>{stats.lineCount} lines</span>
          <span>{stats.words} words</span>
          <span>{stats.chars} chars</span>
        </div>
      </div>

      {showSaveAs && (
        <div
          className="absolute inset-0 bg-black/40 flex items-center justify-center p-4 z-20"
          onClick={() => setShowSaveAs(false)}
        >
          <form
            onSubmit={handleSaveAs}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#1a2029] border border-slate-300 dark:border-white/12 p-4 shadow-2xl space-y-3"
          >
            <h3 className="text-sm font-semibold">Save File As</h3>
            <input
              type="text"
              value={saveAsPath}
              onChange={(e) => setSaveAsPath(e.target.value)}
              autoFocus
              className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/8 border border-slate-200 dark:border-white/12 text-xs font-mono outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveAs(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
