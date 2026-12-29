import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus2, FileText, Folder, FolderPlus, Palette, Settings, SunMoon, TerminalSquare, Trash2, X } from 'lucide-react';
import { BrowserApp } from '../apps/BrowserApp';
import { CalculatorApp } from '../apps/CalculatorApp';
import { CodeStudioApp } from '../apps/CodeStudioApp';
import { EditorApp } from '../apps/EditorApp';
import { FilesApp } from '../apps/FilesApp';
import { MonitorApp } from '../apps/MonitorApp';
import { SettingsApp } from '../apps/SettingsApp';
import { StoreApp } from '../apps/StoreApp';
import { ViewerApp } from '../apps/ViewerApp';
import { TerminalApp } from '../apps/TerminalApp';
import { APPS, DOCK_RESERVE_HEIGHT, TOP_BAR_HEIGHT, WALLPAPERS } from '../os/constants';
import { useOs } from '../os/OsContext';
import type { SnapSide, WindowState } from '../os/types';
import { useIsMobile } from '../os/useIsMobile';
import { ensureDirPath, HOME_DIR, isImageNode, listChildren, normalizePath, upsertFile } from '../os/vfs';
import { ActivitiesOverlay } from './ActivitiesOverlay';
import { AppIcon } from './AppIcon';
import { Dock } from './Dock';
import { PowerOverlays } from './PowerOverlays';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import { TopBar } from './TopBar';
import { WindowFrame } from './WindowFrame';

export function Desktop() {
  const {
    vfs,
    setVfs,
    settings,
    updateSettings,
    windows,
    activeWindowId,
    workspace,
    setWorkspace,
    openApp,
    focusWindow,
    minimizeWindow,
    closeWindow,
    snapWindow,
    setPowerState,
    notifications,
  } = useOs();

  const isMobile = useIsMobile();
  const [activitiesOpen, setActivitiesOpen] = useState(false);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [snapPreview, setSnapPreview] = useState<SnapSide | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [toastId, setToastId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMobile) return;
    const t = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(t);
  }, [isMobile]);

  const wallpaper = WALLPAPERS.find((w) => w.id === settings.wallpaperId) ?? WALLPAPERS[0];

  // Auto-show newest notification as a brief subtle toast (unless Do Not Disturb)
  useEffect(() => {
    const latest = notifications[0];
    if (!latest || settings.doNotDisturb) return;
    setToastId(latest.id);
    const t = window.setTimeout(() => {
      setToastId((curr) => (curr === latest.id ? null : curr));
    }, 3200);
    return () => window.clearTimeout(t);
  }, [notifications, settings.doNotDisturb]);

  // Global Ubuntu / OS keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 't') {
          e.preventDefault();
          openApp('terminal');
          return;
        }
        if (lower === 'l') {
          e.preventDefault();
          setPowerState('locked');
          return;
        }
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          setWorkspace(Number(e.key));
          return;
        }
        if (activeWindowId) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            snapWindow(activeWindowId, 'left');
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            snapWindow(activeWindowId, 'right');
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            snapWindow(activeWindowId, 'maximized');
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            snapWindow(activeWindowId, 'none');
            return;
          }
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActivitiesOpen((prev) => !prev);
        return;
      }
      if (e.altKey && e.key === 'F4' && activeWindowId) {
        e.preventDefault();
        closeWindow(activeWindowId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openApp, closeWindow, activeWindowId, snapWindow, setWorkspace, setPowerState]);

  // Close desktop context menu on outside click / escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const desktopItems = useMemo(() => {
    return listChildren(vfs, `${HOME_DIR}/Desktop`, false).slice(0, 8);
  }, [vfs]);

  const workspaceWindows = useMemo(() => {
    return windows.filter((w) => w.workspace === workspace);
  }, [windows, workspace]);

  const activeToast = toastId ? notifications.find((n) => n.id === toastId) : undefined;

  const renderApp = (win: WindowState) => {
    switch (win.appId) {
      case 'terminal':
        return <TerminalApp windowId={win.id} launchData={win.launchData} />;
      case 'files':
        return <FilesApp windowId={win.id} launchData={win.launchData} />;
      case 'editor':
        return <EditorApp windowId={win.id} launchData={win.launchData} />;
      case 'ide':
        return <CodeStudioApp windowId={win.id} launchData={win.launchData} />;
      case 'store':
        return <StoreApp />;
      case 'browser':
        return <BrowserApp windowId={win.id} launchData={win.launchData} />;
      case 'monitor':
        return <MonitorApp />;
      case 'viewer':
        return <ViewerApp windowId={win.id} launchData={win.launchData} />;
      case 'calculator':
        return <CalculatorApp />;
      case 'settings':
        return <SettingsApp launchData={win.launchData} />;
    }
  };

  const handleDesktopContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    const x = Math.min(e.clientX, window.innerWidth - 210);
    const y = Math.min(e.clientY, window.innerHeight - 250);
    setContextMenu({ x, y });
  };

  const handleNewDesktopFolder = () => {
    const base = `${HOME_DIR}/Desktop/New Folder`;
    let candidate = base;
    let i = 2;
    while (vfs[candidate]) candidate = `${base} ${i++}`;
    setVfs((prev) => ensureDirPath(prev, normalizePath(candidate)));
    setContextMenu(null);
  };

  const handleNewDesktopFile = () => {
    const base = `${HOME_DIR}/Desktop/note`;
    let candidate = `${base}.txt`;
    let i = 2;
    while (vfs[candidate]) candidate = `${base}-${i++}.txt`;
    setVfs((prev) => upsertFile(prev, normalizePath(candidate), ''));
    setContextMenu(null);
    openApp('editor', { path: normalizePath(candidate) });
  };

  const snapStyle: React.CSSProperties | null =
    snapPreview === 'left'
      ? {
          left: 8,
          top: TOP_BAR_HEIGHT + 8,
          width: 'calc(50% - 12px)',
          height: `calc(100% - ${TOP_BAR_HEIGHT + DOCK_RESERVE_HEIGHT + 12}px)`,
        }
      : snapPreview === 'right'
        ? {
            left: 'calc(50% + 4px)',
            top: TOP_BAR_HEIGHT + 8,
            width: 'calc(50% - 12px)',
            height: `calc(100% - ${TOP_BAR_HEIGHT + DOCK_RESERVE_HEIGHT + 12}px)`,
          }
        : snapPreview === 'maximized'
          ? {
              left: 4,
              top: TOP_BAR_HEIGHT + 4,
              width: 'calc(100% - 8px)',
              height: `calc(100% - ${TOP_BAR_HEIGHT + DOCK_RESERVE_HEIGHT + 4}px)`,
            }
          : null;

  const h24 = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, '0');
  const mobileClock = settings.clock24h
    ? `${String(h24).padStart(2, '0')}:${mins}`
    : `${String(h24 % 12 || 12).padStart(2, '0')}:${mins}`;
  const mobileAmPm = h24 >= 12 ? 'PM' : 'AM';
  const mobileDate = `${now.toLocaleDateString('en-US', { weekday: 'long' })}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const mobileTrashCount = listChildren(vfs, `${HOME_DIR}/.trash`, true).length;

  const goHomeMobile = () => {
    setActivitiesOpen(false);
    setRecentsOpen(false);
    if (activeWindowId) {
      minimizeWindow(activeWindowId);
    }
  };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#0c1015]">
      {/* Wallpaper backdrop */}
      <div
        className="absolute inset-0 bg-cover bg-center transition-all duration-300"
        style={{
          backgroundImage: `url(${wallpaper.url}), ${wallpaper.gradient}`,
        }}
        aria-hidden="true"
      />
      {/* Subtle scrim for legibility */}
      <div
        className={`absolute inset-0 pointer-events-none ${
          isMobile
            ? 'bg-gradient-to-b from-black/40 via-black/15 to-black/45'
            : 'bottom-auto h-20 bg-gradient-to-b from-black/30 to-transparent'
        }`}
        aria-hidden="true"
      />

      {/* Interactive desktop / Android home surface */}
      {isMobile ? (
        <main
          style={{
            paddingTop: `calc(${TOP_BAR_HEIGHT}px + env(safe-area-inset-top, 0px) + 20px)`,
            paddingBottom: `calc(56px + env(safe-area-inset-bottom, 0px) + 20px)`,
          }}
          className="absolute inset-0 px-5 flex flex-col justify-between overflow-y-auto no-scrollbar"
        >
          {/* Android Home Clock Widget */}
          <div className="pt-4 pb-6 flex flex-col items-start gap-1">
            <div className="flex items-baseline gap-2 text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
              <span className="text-5xl font-semibold tracking-tight tabular-nums leading-none">
                {mobileClock}
              </span>
              {!settings.clock24h && (
                <span className="text-base font-medium text-white/85">{mobileAmPm}</span>
              )}
            </div>
            <div className="text-xs font-medium text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
              {mobileDate} · {settings.username}@{settings.hostname}
            </div>
          </div>

          {/* Android App Icon Grid */}
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-x-2 gap-y-5">
              {APPS.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    setRecentsOpen(false);
                    openApp(app.id);
                  }}
                  className="flex flex-col items-center gap-1.5 text-center active:scale-95 transition-transform focus-visible:outline-none"
                >
                  <AppIcon appId={app.id} size="lg" className="shadow-lg" />
                  <span className="text-[11px] font-medium text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] truncate w-full px-0.5">
                    {app.name}
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setRecentsOpen(false);
                  openApp('files', { path: `${HOME_DIR}/.trash` });
                }}
                className="relative flex flex-col items-center gap-1.5 text-center active:scale-95 transition-transform focus-visible:outline-none"
              >
                <span className="relative inline-flex items-center justify-center h-13 w-13 rounded-2xl bg-slate-800/80 text-slate-100 ring-1 ring-inset ring-white/20 shadow-lg backdrop-blur-md">
                  <Trash2 size={24} strokeWidth={1.75} />
                  {mobileTrashCount > 0 && (
                    <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-[var(--os-accent)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {mobileTrashCount}
                    </span>
                  )}
                </span>
                <span className="text-[11px] font-medium text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] truncate w-full px-0.5">
                  Trash
                </span>
              </button>
            </div>

            <div className="pt-2 flex justify-center">
              <PWAInstallButton variant="compact" />
            </div>
          </div>
        </main>
      ) : (
        <main
          className="absolute inset-0 pt-10 pb-20 px-4 overflow-hidden"
          onContextMenu={handleDesktopContextMenu}
          onClick={(e) => {
            if (e.target === e.currentTarget) setContextMenu(null);
          }}
        >
          {/* Desktop icons */}
          {settings.showDesktopIcons && (
            <div className="inline-flex flex-col flex-wrap gap-2 max-h-[calc(100vh-140px)] pointer-events-auto">
              <button
                type="button"
                onDoubleClick={() => openApp('files', { path: HOME_DIR })}
                className="w-20 p-2 rounded-lg hover:bg-white/15 focus:bg-white/20 flex flex-col items-center gap-1.5 text-center transition-colors outline-none"
              >
                <Folder size={34} strokeWidth={1.4} className="text-sky-300 drop-shadow" />
                <span className="text-[11px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] truncate w-full">
                  Home
                </span>
              </button>

              <button
                type="button"
                onDoubleClick={() => openApp('files', { path: `${HOME_DIR}/Projects` })}
                className="w-20 p-2 rounded-lg hover:bg-white/15 focus:bg-white/20 flex flex-col items-center gap-1.5 text-center transition-colors outline-none"
              >
                <Folder size={34} strokeWidth={1.4} className="text-sky-300 drop-shadow" />
                <span className="text-[11px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] truncate w-full">
                  Projects
                </span>
              </button>

              {desktopItems.map((node) => (
                <button
                  key={node.path}
                  type="button"
                  onDoubleClick={() => {
                    if (node.type === 'dir') openApp('files', { path: node.path });
                    else if (isImageNode(node)) openApp('viewer', { path: node.path });
                    else if (node.name.endsWith('.html')) openApp('browser', { url: `file://${node.path}` });
                    else openApp('editor', { path: node.path });
                  }}
                  className="w-20 p-2 rounded-lg hover:bg-white/15 focus:bg-white/20 flex flex-col items-center gap-1.5 text-center transition-colors outline-none"
                >
                  {node.type === 'dir' ? (
                    <Folder size={34} strokeWidth={1.4} className="text-sky-300 drop-shadow" />
                  ) : (
                    <FileText size={32} strokeWidth={1.4} className="text-slate-100 drop-shadow" />
                  )}
                  <span className="text-[11px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] truncate w-full">
                    {node.name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {/* Tile snap preview outline */}
      {snapStyle && (
        <div
          style={snapStyle}
          className="fixed z-[40] rounded-xl bg-sky-500/18 border border-sky-400/60 pointer-events-none transition-all duration-100"
          aria-hidden="true"
        />
      )}

      {/* Active Workspace Windows */}
      {workspaceWindows.map((win) => (
        <WindowFrame
          key={win.id}
          win={win}
          isActive={win.id === activeWindowId}
          onSnapPreview={setSnapPreview}
        >
          {renderApp(win)}
        </WindowFrame>
      ))}

      {/* Desktop Right-Click Menu */}
      {contextMenu && (
        <div
          ref={menuRef}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[5100] w-48 rounded-xl bg-white/95 dark:bg-[#181d25]/95 backdrop-blur-xl border border-slate-300/70 dark:border-white/12 shadow-2xl p-1.5 text-xs text-slate-800 dark:text-slate-100 os-window-enter"
        >
          <button
            type="button"
            onClick={handleNewDesktopFolder}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-200/80 dark:hover:bg-white/10"
          >
            <FolderPlus size={14} />
            New Folder
          </button>
          <button
            type="button"
            onClick={handleNewDesktopFile}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-200/80 dark:hover:bg-white/10"
          >
            <FilePlus2 size={14} />
            New Text File
          </button>
          <div className="my-1 border-t border-slate-200 dark:border-white/10" />
          <button
            type="button"
            onClick={() => {
              openApp('terminal', { cwd: `${HOME_DIR}/Desktop` });
              setContextMenu(null);
            }}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-200/80 dark:hover:bg-white/10"
          >
            <TerminalSquare size={14} />
            Open Terminal Here
          </button>
          <button
            type="button"
            onClick={() => {
              updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
              setContextMenu(null);
            }}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-200/80 dark:hover:bg-white/10"
          >
            <SunMoon size={14} />
            Switch to {settings.theme === 'dark' ? 'Light' : 'Dark'} Mode
          </button>
          <div className="my-1 border-t border-slate-200 dark:border-white/10" />
          <button
            type="button"
            onClick={() => {
              openApp('settings');
              setContextMenu(null);
            }}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-200/80 dark:hover:bg-white/10"
          >
            <Palette size={14} />
            Change Wallpaper
          </button>
          <button
            type="button"
            onClick={() => {
              openApp('settings');
              setContextMenu(null);
            }}
            className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-200/80 dark:hover:bg-white/10"
          >
            <Settings size={14} />
            Display Settings
          </button>
        </div>
      )}

      {/* Brief notification toast */}
      {activeToast && (
        <div className="fixed top-11 right-3 z-[5200] w-72 rounded-xl bg-white/95 dark:bg-[#191f28]/95 backdrop-blur-xl border border-slate-300/70 dark:border-white/12 shadow-xl px-3.5 py-2.5 os-window-enter pointer-events-none">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{activeToast.title}</div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{activeToast.body}</div>
        </div>
      )}

      {/* Night light warm filter overlay */}
      {settings.nightLight && (
        <div
          className="fixed inset-0 z-[6000] pointer-events-none bg-amber-500/12 mix-blend-multiply"
          aria-hidden="true"
        />
      )}

      {/* Display brightness dimming overlay */}
      {settings.brightness < 100 && (
        <div
          className="fixed inset-0 z-[6010] pointer-events-none bg-black"
          style={{ opacity: Math.min(0.6, (100 - settings.brightness) / 100) }}
          aria-hidden="true"
        />
      )}

      {/* Android Recents / Open Apps Switcher */}
      {isMobile && recentsOpen && (
        <div
          style={{
            top: `calc(${TOP_BAR_HEIGHT}px + env(safe-area-inset-top, 0px))`,
            bottom: `calc(56px + env(safe-area-inset-bottom, 0px))`,
          }}
          className="fixed inset-x-0 z-[4960] bg-slate-950/78 backdrop-blur-xl p-4 flex flex-col os-overlay-enter"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecentsOpen(false);
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Recent Apps</h2>
            {windows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  windows.forEach((w) => closeWindow(w.id));
                  setRecentsOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 text-white active:bg-white/20"
              >
                Clear all
              </button>
            )}
          </div>

          {windows.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-300 text-sm">
              No recent apps open
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto no-scrollbar space-y-2.5">
              {[...windows].sort((a, b) => b.zIndex - a.zIndex).map((win) => (
                <div
                  key={win.id}
                  onClick={() => {
                    focusWindow(win.id);
                    setRecentsOpen(false);
                  }}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.98] transition cursor-pointer ${
                    win.id === activeWindowId
                      ? 'bg-white/16 border-[var(--os-accent)]/70'
                      : 'bg-white/10 border-white/12'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AppIcon appId={win.appId} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{win.title}</div>
                      <div className="text-[11px] text-slate-300">
                        {win.minimized ? 'Background' : 'Active'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeWindow(win.id);
                    }}
                    className="h-9 w-9 rounded-xl inline-flex items-center justify-center text-slate-300 hover:text-white active:bg-rose-500/30"
                    aria-label={`Close ${win.title}`}
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <TopBar
        activitiesOpen={activitiesOpen}
        onToggleActivities={() => {
          setRecentsOpen(false);
          setActivitiesOpen((prev) => !prev);
        }}
      />
      <Dock
        onOpenActivities={() => {
          setRecentsOpen(false);
          setActivitiesOpen((prev) => !prev);
        }}
        recentsOpen={recentsOpen}
        onToggleRecents={() => {
          setActivitiesOpen(false);
          setRecentsOpen((prev) => !prev);
        }}
        onGoHome={goHomeMobile}
      />
      <ActivitiesOverlay open={activitiesOpen} onClose={() => setActivitiesOpen(false)} />
      <OfflineIndicator />
      <PowerOverlays />
    </div>
  );
}
