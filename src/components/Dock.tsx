import { ArrowLeft, Home, LayoutGrid, Layers, Trash2 } from 'lucide-react';
import { APPS } from '../os/constants';
import { useOs } from '../os/OsContext';
import type { AppId } from '../os/types';
import { useIsMobile } from '../os/useIsMobile';
import { HOME_DIR, listChildren } from '../os/vfs';
import { AppIcon } from './AppIcon';

interface DockProps {
  onOpenActivities: () => void;
  recentsOpen?: boolean;
  onToggleRecents?: () => void;
  onGoHome?: () => void;
}

export function Dock({ onOpenActivities, recentsOpen = false, onToggleRecents, onGoHome }: DockProps) {
  const {
    vfs,
    windows,
    activeWindowId,
    workspace,
    openApp,
    focusWindow,
    minimizeWindow,
    setWorkspace,
  } = useOs();

  const isMobile = useIsMobile();

  // Android-style bottom navigation bar on mobile screens
  if (isMobile) {
    const activeWin = windows.find((w) => w.id === activeWindowId && !w.minimized);
    const openCount = windows.length;

    const handleBack = () => {
      if (recentsOpen && onToggleRecents) {
        onToggleRecents();
        return;
      }
      if (activeWin) {
        minimizeWindow(activeWin.id);
      } else if (onGoHome) {
        onGoHome();
      }
    };

    const handleHome = () => {
      if (recentsOpen && onToggleRecents) onToggleRecents();
      if (onGoHome) onGoHome();
      else if (activeWin) minimizeWindow(activeWin.id);
    };

    return (
      <nav
        aria-label="Android navigation bar"
        className="fixed bottom-0 inset-x-0 z-[5000] pb-safe bg-[#f1f5f9]/92 dark:bg-[#0d1117]/94 backdrop-blur-xl border-t border-slate-900/10 dark:border-white/10"
      >
        <div className="h-14 grid grid-cols-4 items-center">
          <button
            type="button"
            onClick={handleBack}
            className="h-full flex flex-col items-center justify-center gap-0.5 text-slate-700 dark:text-slate-200 active:bg-slate-200/70 dark:active:bg-white/10 transition-colors"
            aria-label="Back"
          >
            <ArrowLeft size={20} strokeWidth={1.9} />
            <span className="text-[10px] font-medium tracking-tight">Back</span>
          </button>

          <button
            type="button"
            onClick={handleHome}
            className={`h-full flex flex-col items-center justify-center gap-0.5 active:bg-slate-200/70 dark:active:bg-white/10 transition-colors ${
              !activeWin && !recentsOpen
                ? 'text-[var(--os-accent)]'
                : 'text-slate-700 dark:text-slate-200'
            }`}
            aria-label="Home screen"
          >
            <Home size={20} strokeWidth={1.9} />
            <span className="text-[10px] font-medium tracking-tight">Home</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleRecents?.()}
            className={`relative h-full flex flex-col items-center justify-center gap-0.5 active:bg-slate-200/70 dark:active:bg-white/10 transition-colors ${
              recentsOpen
                ? 'text-[var(--os-accent)]'
                : 'text-slate-700 dark:text-slate-200'
            }`}
            aria-label={`Recent apps (${openCount})`}
          >
            <span className="relative inline-flex items-center justify-center">
              <Layers size={20} strokeWidth={1.9} />
              {openCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 h-4 min-w-4 px-1 rounded-full bg-[var(--os-accent)] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {openCount}
                </span>
              )}
            </span>
            <span className="text-[10px] font-medium tracking-tight">Recents</span>
          </button>

          <button
            type="button"
            onClick={onOpenActivities}
            className="h-full flex flex-col items-center justify-center gap-0.5 text-slate-700 dark:text-slate-200 active:bg-slate-200/70 dark:active:bg-white/10 transition-colors"
            aria-label="All apps"
          >
            <LayoutGrid size={20} strokeWidth={1.9} />
            <span className="text-[10px] font-medium tracking-tight">Apps</span>
          </button>
        </div>
      </nav>
    );
  }

  const dockApps = APPS.filter(
    (app) => app.pinned || windows.some((w) => w.appId === app.id),
  );
  const trashCount = listChildren(vfs, `${HOME_DIR}/.trash`, true).length;

  const handleDockClick = (appId: AppId) => {
    const appWins = windows.filter((w) => w.appId === appId);
    if (appWins.length === 0) {
      openApp(appId);
      return;
    }
    const onCurrentWs = appWins.filter((w) => w.workspace === workspace);
    const target = onCurrentWs.sort((a, b) => b.zIndex - a.zIndex)[0] ?? appWins[0];

    if (target.workspace !== workspace) {
      setWorkspace(target.workspace);
      focusWindow(target.id);
    } else if (target.id === activeWindowId && !target.minimized) {
      minimizeWindow(target.id);
    } else {
      focusWindow(target.id);
    }
  };

  return (
    <nav
      aria-label="Application dock"
      className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-[4900] max-w-[calc(100vw-20px)]"
    >
      <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-[#f1f5f9]/78 dark:bg-[#10141a]/78 backdrop-blur-xl border border-slate-900/12 dark:border-white/12 shadow-[0_14px_40px_-10px_rgba(0,0,0,0.45)] overflow-x-auto no-scrollbar">
        {dockApps.map((app) => {
          const openCount = windows.filter((w) => w.appId === app.id).length;
          const isFocused = windows.some((w) => w.id === activeWindowId && w.appId === app.id && !w.minimized);
          return (
            <button
              key={app.id}
              type="button"
              onClick={() => handleDockClick(app.id)}
              title={app.name}
              aria-label={app.name}
              className="group relative flex flex-col items-center justify-center p-1 rounded-xl transition-transform duration-150 hover:-translate-y-1 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] shrink-0"
            >
              <AppIcon appId={app.id} size="md" />
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-9 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-medium whitespace-nowrap shadow-lg border border-white/10">
                {app.name}
              </span>
              <span
                className={`mt-1 h-[3px] rounded-full transition-all duration-150 ${
                  isFocused
                    ? 'w-4 bg-[var(--os-accent)]'
                    : openCount > 0
                      ? 'w-1.5 bg-slate-500 dark:bg-slate-400'
                      : 'w-1.5 bg-transparent'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}

        <div className="h-8 w-px mx-1 bg-slate-900/12 dark:bg-white/12 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={() => openApp('files', { path: `${HOME_DIR}/.trash` })}
          title={trashCount > 0 ? `Trash (${trashCount})` : 'Trash (empty)'}
          aria-label="Open Trash"
          className="group relative flex flex-col items-center justify-center p-1 rounded-xl transition-transform duration-150 hover:-translate-y-1 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] shrink-0"
        >
          <span className="inline-flex items-center justify-center h-10 w-10 rounded-[11px] bg-slate-200/85 dark:bg-white/8 text-slate-700 dark:text-slate-200 ring-1 ring-inset ring-slate-900/10 dark:ring-white/12">
            <Trash2 size={18} strokeWidth={1.75} />
          </span>
          {trashCount > 0 && (
            <span className="absolute top-0.5 right-0.5 h-4 min-w-4 px-1 rounded-full bg-[var(--os-accent)] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
              {trashCount}
            </span>
          )}
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-9 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-medium whitespace-nowrap shadow-lg border border-white/10">
            Trash{trashCount > 0 ? ` (${trashCount})` : ''}
          </span>
          <span className="mt-1 h-[3px] w-1.5 bg-transparent" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenActivities}
          title="All Applications (Ctrl+K)"
          aria-label="Open application launcher"
          className="group relative flex flex-col items-center justify-center p-1 rounded-xl transition-transform duration-150 hover:-translate-y-1 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] shrink-0"
        >
          <span className="inline-flex items-center justify-center h-10 w-10 rounded-[11px] bg-slate-200/85 dark:bg-white/10 text-slate-700 dark:text-slate-100 ring-1 ring-inset ring-slate-900/10 dark:ring-white/15">
            <LayoutGrid size={19} strokeWidth={1.85} />
          </span>
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-9 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-medium whitespace-nowrap shadow-lg border border-white/10">
            Show Apps
          </span>
          <span className="mt-1 h-[3px] w-1.5 bg-transparent" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
