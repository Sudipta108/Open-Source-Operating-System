import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Folder, Search } from 'lucide-react';
import { APPS } from '../os/constants';
import { useOs } from '../os/OsContext';
import { displayPath, isImageNode, searchVfsNodes } from '../os/vfs';
import { AppIcon } from './AppIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface ActivitiesOverlayProps {
  open: boolean;
  onClose: () => void;
}

export function ActivitiesOverlay({ open, onClose }: ActivitiesOverlayProps) {
  const { vfs, openApp, workspace, setWorkspace, windows } = useOs();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return APPS;
    return APPS.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q),
    );
  }, [query]);

  const fileMatches = useMemo(() => {
    if (!query.trim()) return [];
    return searchVfsNodes(vfs, query, 8);
  }, [vfs, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[5050] pt-14 sm:pt-16 pb-24 px-4 sm:px-6 bg-slate-950/72 backdrop-blur-xl flex flex-col items-center overflow-y-auto os-overlay-enter"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl space-y-6 sm:space-y-8">
        {/* Search bar */}
        <div className="relative">
          <Search
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps and files..."
            className="w-full h-12 pl-12 pr-4 rounded-xl bg-[#161b22]/90 border border-white/15 text-base text-white placeholder:text-slate-400 shadow-xl focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>

        {/* Workspace quick bar (desktop) */}
        <div className="hidden sm:flex items-center justify-center gap-2">
          {[1, 2, 3, 4].map((ws) => {
            const count = windows.filter((w) => w.workspace === ws).length;
            const active = workspace === ws;
            return (
              <button
                key={ws}
                type="button"
                onClick={() => {
                  setWorkspace(ws);
                  onClose();
                }}
                className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors border whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                Workspace {ws}
                {count > 0 ? ` · ${count}` : ''}
              </button>
            );
          })}
        </div>

        {/* Apps Grid */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-medium text-slate-400">Applications</h2>
            <PWAInstallButton variant="compact" />
          </div>
          {filteredApps.length === 0 ? (
            <div className="text-sm text-slate-400 py-6 text-center">No matching applications</div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {filteredApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    openApp(app.id);
                    onClose();
                  }}
                  className="group p-3 sm:p-4 rounded-2xl sm:rounded-xl bg-white/6 hover:bg-white/12 active:scale-95 border border-white/8 hover:border-white/20 flex flex-col items-center gap-2 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <AppIcon appId={app.id} size="lg" className="transition-transform group-hover:scale-105" />
                  <div className="min-w-0 w-full">
                    <div className="text-xs sm:text-sm font-medium text-white truncate">{app.name}</div>
                    <div className="hidden sm:block text-[11px] text-slate-400 mt-0.5">{app.category}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* File results when searching */}
        {fileMatches.length > 0 && (
          <section>
            <h2 className="text-xs font-medium text-slate-400 mb-3">Files &amp; Folders</h2>
            <div className="rounded-xl bg-white/5 border border-white/10 divide-y divide-white/8 overflow-hidden">
              {fileMatches.map((node) => (
                <button
                  key={node.path}
                  type="button"
                  onClick={() => {
                    if (node.type === 'dir') {
                      openApp('files', { path: node.path });
                    } else if (isImageNode(node)) {
                      openApp('viewer', { path: node.path });
                    } else if (node.name.endsWith('.html')) {
                      openApp('browser', { url: `file://${node.path}` });
                    } else if (/\.(c|cpp|cc|h|java|py)$/i.test(node.name)) {
                      openApp('ide', { path: node.path });
                    } else {
                      openApp('editor', { path: node.path });
                    }
                    onClose();
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/10 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {node.type === 'dir' ? (
                      <Folder size={15} className="text-sky-400 shrink-0" />
                    ) : (
                      <FileText size={15} className="text-slate-300 shrink-0" />
                    )}
                    <span className="text-sm text-white truncate">{node.name}</span>
                  </div>
                  <span className="text-xs font-mono text-slate-400 truncate">
                    {displayPath(node.path)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
