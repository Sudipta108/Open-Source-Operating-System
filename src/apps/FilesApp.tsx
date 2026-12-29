import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  ClipboardPaste,
  Copy,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Grid2x2,
  Home,
  Image as ImageIcon,
  List,
  Pencil,
  Search,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import { useOs } from '../os/OsContext';
import type { VfsNode } from '../os/types';
import { useIsMobile } from '../os/useIsMobile';
import {
  copyNodeRecursive,
  deleteNodeRecursive,
  ensureDirPath,
  formatBytes,
  formatShortDate,
  getNodeSize,
  HOME_DIR,
  isImageNode,
  listChildren,
  moveNodeRecursive,
  normalizePath,
  parentPath,
  upsertFile,
} from '../os/vfs';

interface FilesAppProps {
  windowId: string;
  launchData?: Record<string, string>;
}

const BOOKMARKS = [
  { label: 'Home', path: HOME_DIR },
  { label: 'Desktop', path: `${HOME_DIR}/Desktop` },
  { label: 'Documents', path: `${HOME_DIR}/Documents` },
  { label: 'Projects', path: `${HOME_DIR}/Projects` },
  { label: 'Downloads', path: `${HOME_DIR}/Downloads` },
  { label: 'Pictures', path: `${HOME_DIR}/Pictures` },
  { label: 'Root', path: '/' },
  { label: 'Trash', path: `${HOME_DIR}/.trash` },
];

export function FilesApp({ windowId, launchData }: FilesAppProps) {
  const {
    vfs,
    setVfs,
    openApp,
    updateWindowTitle,
    clipboard,
    setClipboard,
    notify,
  } = useOs();

  const isMobile = useIsMobile();
  const initialPath = launchData?.path ? normalizePath(launchData.path) : HOME_DIR;
  const [currentPath, setCurrentPath] = useState(initialPath);
  const [history, setHistory] = useState<string[]>([initialPath]);
  const [histIdx, setHistIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [modal, setModal] = useState<
    | null
    | { type: 'new-folder' | 'new-file' | 'rename'; value: string; target?: VfsNode }
  >(null);

  useEffect(() => {
    if (launchData?.path) {
      const target = normalizePath(launchData.path);
      if (vfs[target]?.type === 'dir') {
        setCurrentPath(target);
      }
    }
  }, [launchData?._seq, launchData?.path]);

  useEffect(() => {
    const label =
      currentPath === HOME_DIR
        ? 'Home'
        : currentPath === `${HOME_DIR}/.trash`
          ? 'Trash'
          : currentPath.split('/').pop() || '/';
    updateWindowTitle(windowId, `Files — ${label}`);
  }, [currentPath, updateWindowTitle, windowId]);

  const navigate = (path: string) => {
    const norm = normalizePath(path);
    if (!vfs[norm] || vfs[norm].type !== 'dir') return;
    const nextHist = history.slice(0, histIdx + 1);
    nextHist.push(norm);
    setHistory(nextHist);
    setHistIdx(nextHist.length - 1);
    setCurrentPath(norm);
    setSelectedPath(null);
    setSearch('');
  };

  const goBack = () => {
    if (histIdx > 0) {
      const idx = histIdx - 1;
      setHistIdx(idx);
      setCurrentPath(history[idx]);
      setSelectedPath(null);
    }
  };

  const goForward = () => {
    if (histIdx < history.length - 1) {
      const idx = histIdx + 1;
      setHistIdx(idx);
      setCurrentPath(history[idx]);
      setSelectedPath(null);
    }
  };

  const items = useMemo(() => {
    const kids = listChildren(vfs, currentPath, currentPath.endsWith('.trash') ? false : false);
    const q = search.trim().toLowerCase();
    if (!q) return kids;
    return kids.filter((k) => k.name.toLowerCase().includes(q));
  }, [vfs, currentPath, search]);

  const selectedNode = selectedPath ? vfs[selectedPath] : undefined;

  const openNode = (node: VfsNode) => {
    if (node.type === 'dir') {
      navigate(node.path);
    } else if (isImageNode(node)) {
      openApp('viewer', { path: node.path });
    } else if (node.name.endsWith('.html')) {
      openApp('browser', { url: `file://${node.path}` });
    } else if (/\.(c|cpp|cc|h|java|py)$/i.test(node.name)) {
      openApp('ide', { path: node.path });
    } else {
      openApp('editor', { path: node.path });
    }
  };

  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    const name = modal.value.trim().replace(/\//g, '');
    if (!name) return;

    if (modal.type === 'new-folder') {
      const dest = normalizePath(`${currentPath}/${name}`);
      setVfs((prev) => ensureDirPath(prev, dest));
    } else if (modal.type === 'new-file') {
      const dest = normalizePath(`${currentPath}/${name}`);
      setVfs((prev) => upsertFile(prev, dest, ''));
      setSelectedPath(dest);
    } else if (modal.type === 'rename' && modal.target) {
      const dest = normalizePath(`${parentPath(modal.target.path)}/${name}`);
      if (dest !== modal.target.path) {
        setVfs((prev) => moveNodeRecursive(prev, modal.target!.path, dest));
        setSelectedPath(dest);
      }
    }
    setModal(null);
  };

  const handleDelete = (node: VfsNode) => {
    if (currentPath === `${HOME_DIR}/.trash`) {
      setVfs((prev) => deleteNodeRecursive(prev, node.path));
    } else {
      const trashDest = normalizePath(`${HOME_DIR}/.trash/${node.name}`);
      setVfs((prev) => moveNodeRecursive(prev, node.path, trashDest));
      notify('Moved to Trash', node.name);
    }
    if (selectedPath === node.path) setSelectedPath(null);
  };

  const handlePaste = () => {
    if (!clipboard) return;
    setVfs((prev) => {
      let next = prev;
      for (const src of clipboard.paths) {
        const srcNode = prev[src];
        if (!srcNode) continue;
        let dest = normalizePath(`${currentPath}/${srcNode.name}`);
        if (next[dest] && clipboard.mode === 'copy') {
          dest = normalizePath(`${currentPath}/copy-${srcNode.name}`);
        }
        next =
          clipboard.mode === 'copy'
            ? copyNodeRecursive(next, src, dest)
            : moveNodeRecursive(next, src, dest);
      }
      return next;
    });
    if (clipboard.mode === 'cut') setClipboard(null);
  };

  const breadcrumbs = useMemo(() => {
    if (currentPath === '/') return [{ label: '/', path: '/' }];
    if (currentPath === HOME_DIR) return [{ label: 'Home', path: HOME_DIR }];
    if (currentPath.startsWith(`${HOME_DIR}/`)) {
      const relParts = currentPath.slice(HOME_DIR.length + 1).split('/').filter(Boolean);
      const list: { label: string; path: string }[] = [{ label: 'Home', path: HOME_DIR }];
      let acc = HOME_DIR;
      for (const part of relParts) {
        acc += `/${part}`;
        list.push({ label: acc === `${HOME_DIR}/.trash` ? 'Trash' : part, path: acc });
      }
      return list;
    }
    const parts = currentPath.split('/').filter(Boolean);
    const list: { label: string; path: string }[] = [{ label: '/', path: '/' }];
    let acc = '';
    for (const part of parts) {
      acc += `/${part}`;
      list.push({ label: part, path: acc });
    }
    return list;
  }, [currentPath]);

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100">
      {/* Sidebar / Mobile Places Bar */}
      <aside className="w-full md:w-44 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#141920] p-2 md:p-2.5 flex flex-row md:flex-col gap-1 md:gap-0.5 overflow-x-auto md:overflow-x-visible md:overflow-y-auto no-scrollbar md:os-scroll">
        <div className="hidden md:block px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Places
        </div>
        {BOOKMARKS.map((bm) => {
          const active = currentPath === bm.path;
          return (
            <button
              key={bm.path}
              type="button"
              onClick={() => navigate(bm.path)}
              className={`h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-left transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8'
              }`}
            >
              {bm.label === 'Home' ? (
                <Home size={14} className="shrink-0" />
              ) : bm.label === 'Trash' ? (
                <Trash2 size={14} className="shrink-0" />
              ) : (
                <Folder size={14} className="shrink-0" />
              )}
              <span className="truncate">{bm.label}</span>
            </button>
          );
        })}

        <div className="hidden md:block mt-auto pt-3 border-t border-slate-200 dark:border-white/8">
          <button
            type="button"
            onClick={() => openApp('terminal', { cwd: currentPath })}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8 transition-colors"
          >
            <TerminalSquare size={14} />
            <span className="truncate">Open in Terminal</span>
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Toolbar */}
        <div className="h-11 px-2 sm:px-3 border-b border-slate-200 dark:border-white/8 flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={goBack}
              disabled={histIdx === 0}
              className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 disabled:opacity-35"
              title="Back"
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              onClick={goForward}
              disabled={histIdx >= history.length - 1}
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 disabled:opacity-35"
              title="Forward"
            >
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              onClick={() => navigate(parentPath(currentPath))}
              disabled={currentPath === '/'}
              className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 disabled:opacity-35"
              title="Up one level"
            >
              <ArrowUp size={14} />
            </button>
          </div>

          {/* Breadcrumb */}
          <div className="flex-1 min-w-0 h-8 sm:h-7 px-2 rounded-md bg-slate-100 dark:bg-white/6 flex items-center gap-0.5 overflow-x-auto overflow-y-hidden no-scrollbar whitespace-nowrap text-xs">
            {breadcrumbs.map((b, i) => (
              <div key={b.path} className="flex items-center gap-0.5 shrink-0">
                {i > 0 && <ChevronRight size={12} className="text-slate-400 shrink-0" />}
                <button
                  type="button"
                  onClick={() => navigate(b.path)}
                  className={`px-1.5 py-0.5 rounded whitespace-nowrap hover:bg-slate-200 dark:hover:bg-white/10 ${
                    i === breadcrumbs.length - 1
                      ? 'font-semibold text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {b.label}
                </button>
              </div>
            ))}
          </div>

          {/* Search */}
          <div className="relative hidden sm:block w-36 md:w-44 shrink-0">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter..."
              className="w-full h-7 pl-7 pr-2 rounded-md bg-slate-100 dark:bg-white/6 text-xs outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setModal({ type: 'new-folder', value: '' })}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10"
              title="New folder"
            >
              <FolderPlus size={14} />
            </button>
            <button
              type="button"
              onClick={() => setModal({ type: 'new-file', value: '' })}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10"
              title="New file"
            >
              <FilePlus2 size={14} />
            </button>
            {clipboard && (
              <button
                type="button"
                onClick={handlePaste}
                className="h-7 px-2 inline-flex items-center gap-1 rounded-md text-xs font-medium text-[var(--os-accent)] hover:bg-[var(--os-accent-soft)]"
                title="Paste"
              >
                <ClipboardPaste size={13} />
                Paste
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10"
              title={viewMode === 'grid' ? 'List view' : 'Grid view'}
            >
              {viewMode === 'grid' ? <List size={14} /> : <Grid2x2 size={14} />}
            </button>
          </div>
        </div>

        {/* File listing */}
        <div
          className="flex-1 overflow-y-auto os-scroll p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPath(null);
          }}
        >
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400 gap-2 py-12">
              <Folder size={34} strokeWidth={1.3} className="opacity-45" />
              <div className="text-sm font-medium">
                {search ? 'No matching items' : 'This folder is empty'}
              </div>
              {!search && (
                <button
                  type="button"
                  onClick={() => setModal({ type: 'new-file', value: '' })}
                  className="mt-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/14"
                >
                  Create File
                </button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {items.map((node) => {
                const selected = selectedPath === node.path;
                const img = isImageNode(node);
                return (
                  <button
                    key={node.path}
                    type="button"
                    onClick={() => {
                      if (isMobile) openNode(node);
                      else setSelectedPath(node.path);
                    }}
                    onDoubleClick={() => openNode(node)}
                    className={`p-3 rounded-xl flex flex-col items-center gap-2 text-center transition-colors border active:scale-95 ${
                      selected
                        ? 'bg-[var(--os-accent-soft)] border-[var(--os-accent)]/40'
                        : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/6'
                    }`}
                  >
                    {img && node.mediaUrl ? (
                      <div className="h-12 w-16 rounded-md overflow-hidden border border-slate-300/60 dark:border-white/15 bg-slate-800">
                        <img
                          src={node.mediaUrl}
                          alt={node.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : node.type === 'dir' ? (
                      <Folder size={40} strokeWidth={1.4} className="text-sky-500 dark:text-sky-400" />
                    ) : (
                      <FileText size={38} strokeWidth={1.35} className="text-slate-500 dark:text-slate-400" />
                    )}
                    <span className="text-xs font-medium truncate w-full">{node.name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="w-full text-xs">
              <div className="grid grid-cols-[1fr_72px_90px] sm:grid-cols-[1fr_90px_130px] gap-2 px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/8">
                <span>Name</span>
                <span className="text-right">Size</span>
                <span className="text-right">Modified</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {items.map((node) => {
                  const selected = selectedPath === node.path;
                  return (
                    <button
                      key={node.path}
                      type="button"
                      onClick={() => {
                        if (isMobile) openNode(node);
                        else setSelectedPath(node.path);
                      }}
                      onDoubleClick={() => openNode(node)}
                      className={`w-full grid grid-cols-[1fr_72px_90px] sm:grid-cols-[1fr_90px_130px] gap-2 px-3 h-11 sm:h-9 items-center text-left transition-colors ${
                        selected
                          ? 'bg-[var(--os-accent-soft)]'
                          : 'hover:bg-slate-100 dark:hover:bg-white/6'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {node.type === 'dir' ? (
                          <Folder size={15} className="text-sky-500 shrink-0" />
                        ) : isImageNode(node) ? (
                          <ImageIcon size={15} className="text-amber-500 shrink-0" />
                        ) : (
                          <FileText size={15} className="text-slate-400 shrink-0" />
                        )}
                        <span className="truncate font-medium">{node.name}</span>
                      </span>
                      <span className="text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {node.type === 'dir' ? '—' : formatBytes(getNodeSize(vfs, node))}
                      </span>
                      <span className="text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {formatShortDate(node.modifiedAt)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer action bar */}
        <div className="h-9 px-3 border-t border-slate-200 dark:border-white/8 flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="tabular-nums truncate">
            {items.length} item{items.length === 1 ? '' : 's'}
            {selectedNode ? ` · Selected: ${selectedNode.name} (${selectedNode.permissions})` : ''}
          </div>
          {selectedNode && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => openNode(selectedNode)}
                className="px-2 py-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 font-medium"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => setClipboard({ mode: 'copy', paths: [selectedNode.path] })}
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300"
                title="Copy"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                onClick={() => setModal({ type: 'rename', value: selectedNode.name, target: selectedNode })}
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300"
                title="Rename"
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(selectedNode)}
                className="p-1 rounded hover:bg-rose-500/15 text-rose-500"
                title={currentPath.endsWith('.trash') ? 'Delete permanently' : 'Move to Trash'}
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline modal for New Folder / New File / Rename */}
      {modal && (
        <div
          className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 z-20"
          onClick={() => setModal(null)}
        >
          <form
            onSubmit={handleModalSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl bg-white dark:bg-[#1a2029] border border-slate-300 dark:border-white/12 p-4 shadow-2xl space-y-3"
          >
            <h3 className="text-sm font-semibold">
              {modal.type === 'new-folder'
                ? 'New Folder'
                : modal.type === 'new-file'
                  ? 'New File'
                  : 'Rename Item'}
            </h3>
            <input
              type="text"
              value={modal.value}
              onChange={(e) => setModal({ ...modal, value: e.target.value })}
              placeholder={modal.type === 'new-folder' ? 'Folder name' : 'filename.txt'}
              autoFocus
              className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/8 border border-slate-200 dark:border-white/12 text-sm outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90"
              >
                {modal.type === 'rename' ? 'Rename' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
