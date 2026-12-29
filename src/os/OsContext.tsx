import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  APP_MAP,
  DEFAULT_SETTINGS,
  DOCK_RESERVE_HEIGHT,
  STORAGE_KEYS,
  TOP_BAR_HEIGHT,
} from './constants';
import { PACKAGES_STORAGE_KEY } from './packages';
import type {
  AppId,
  FileClipboard,
  OsContextValue,
  OsNotification,
  OsSettings,
  PowerState,
  SnapSide,
  VfsMap,
  WindowState,
} from './types';
import { createDefaultVfs, loadVfs, saveVfs } from './vfs';

const OsContext = createContext<OsContextValue | null>(null);

function loadSettings(): OsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<OsSettings>;
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    if (merged.hostname === 'tundra') merged.hostname = 'opensource';
    const userMigFlag = 'opensource_os_user_reset_v1';
    if (!localStorage.getItem(userMigFlag)) {
      if (merged.username === 'Sudipta_Halder' || merged.username === 'Sudipta_62') merged.username = 'user';
      try {
        localStorage.setItem(userMigFlag, '1');
        localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(merged));
      } catch {
        // Ignore storage quota issues
      }
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function createInitialTerminalWindow(): WindowState {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
  const width = Math.min(760, Math.max(460, vw - 140));
  const height = Math.min(460, Math.max(300, vh - TOP_BAR_HEIGHT - DOCK_RESERVE_HEIGHT - 80));
  return {
    id: 'win-init-terminal',
    appId: 'terminal',
    title: 'Terminal',
    x: Math.max(48, Math.round((vw - width) / 2)),
    y: Math.max(TOP_BAR_HEIGHT + 24, Math.round((vh - DOCK_RESERVE_HEIGHT - height) / 2)),
    width,
    height,
    minWidth: 420,
    minHeight: 280,
    zIndex: 10,
    minimized: false,
    maximized: false,
    snap: 'none',
    workspace: 1,
    launchData: { greet: '1' },
  };
}

function getInitialWindows(): WindowState[] {
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
    return [];
  }
  return [createInitialTerminalWindow()];
}

export function OsProvider({ children }: { children: React.ReactNode }) {
  const [vfs, setVfsState] = useState<VfsMap>(() => loadVfs());
  const [settings, setSettings] = useState<OsSettings>(() => loadSettings());
  const [windows, setWindows] = useState<WindowState[]>(() => getInitialWindows());
  const [activeWindowId, setActiveWindowId] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
      return null;
    }
    return 'win-init-terminal';
  });
  const [workspace, setWorkspace] = useState<number>(1);
  const [powerState, setPowerState] = useState<PowerState>('active');
  const [notifications, setNotifications] = useState<OsNotification[]>([]);
  const [clipboard, setClipboard] = useState<FileClipboard | null>(null);
  const [bootTime, setBootTime] = useState<number>(() => Date.now());
  const zCounter = useRef(20);
  const winCounter = useRef(1);

  // Sync theme and accent to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.setAttribute('data-accent', settings.accent);
  }, [settings.theme, settings.accent]);

  // Persist VFS and settings
  useEffect(() => {
    saveVfs(vfs);
  }, [vfs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  const setVfs = useCallback((updater: VfsMap | ((prev: VfsMap) => VfsMap)) => {
    setVfsState((prev) => (typeof updater === 'function' ? updater(prev) : updater));
  }, []);

  const updateSettings = useCallback((patch: Partial<OsSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const notify = useCallback((title: string, body: string) => {
    const id = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setNotifications((prev) => [{ id, title, body, timestamp: Date.now() }, ...prev].slice(0, 12));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const focusWindow = useCallback((id: string) => {
    zCounter.current += 1;
    const z = zCounter.current;
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, zIndex: z, minimized: false } : w)),
    );
    setActiveWindowId(id);
  }, []);

  const openApp = useCallback(
    (appId: AppId, launchData?: Record<string, string>): string => {
      const def = APP_MAP[appId];
      let targetId = '';

      setWindows((prev) => {
        if (!def.allowMultiple) {
          const existing = prev.find((w) => w.appId === appId);
          if (existing) {
            targetId = existing.id;
            zCounter.current += 1;
            const z = zCounter.current;
            setWorkspace(existing.workspace);
            return prev.map((w) =>
              w.id === existing.id
                ? {
                    ...w,
                    zIndex: z,
                    minimized: false,
                    launchData: launchData ? { ...launchData, _seq: String(Date.now()) } : w.launchData,
                  }
                : w,
            );
          }
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const availH = vh - TOP_BAR_HEIGHT - DOCK_RESERVE_HEIGHT;
        const width = Math.min(def.defaultWidth, Math.max(def.minWidth, vw - 48));
        const height = Math.min(def.defaultHeight, Math.max(def.minHeight, availH - 24));
        const offset = ((prev.filter((w) => w.workspace === workspace).length) % 6) * 28;
        const x = Math.max(16, Math.min(vw - width - 16, Math.round((vw - width) / 2 - 40 + offset)));
        const y = Math.max(
          TOP_BAR_HEIGHT + 12,
          Math.min(vh - DOCK_RESERVE_HEIGHT - height - 8, Math.round(TOP_BAR_HEIGHT + 30 + offset)),
        );

        zCounter.current += 1;
        winCounter.current += 1;
        targetId = `win-${appId}-${winCounter.current}-${Date.now().toString(36)}`;
        const nextWin: WindowState = {
          id: targetId,
          appId,
          title: def.name,
          x,
          y,
          width,
          height,
          minWidth: def.minWidth,
          minHeight: def.minHeight,
          zIndex: zCounter.current,
          minimized: false,
          maximized: false,
          snap: 'none',
          workspace,
          launchData,
        };
        return [...prev, nextWin];
      });

      setActiveWindowId(targetId);
      return targetId;
    },
    [workspace],
  );

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) => {
      const next = prev.filter((w) => w.id !== id);
      setActiveWindowId((curr) => {
        if (curr !== id) return curr;
        const visible = next
          .filter((w) => !w.minimized && w.workspace === workspace)
          .sort((a, b) => b.zIndex - a.zIndex);
        return visible[0]?.id ?? null;
      });
      return next;
    });
  }, [workspace]);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((prev) => {
      const next = prev.map((w) => (w.id === id ? { ...w, minimized: true } : w));
      const visible = next
        .filter((w) => !w.minimized && w.workspace === workspace)
        .sort((a, b) => b.zIndex - a.zIndex);
      setActiveWindowId(visible[0]?.id ?? null);
      return next;
    });
  }, [workspace]);

  const snapWindow = useCallback((id: string, side: SnapSide) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const usableH = vh - TOP_BAR_HEIGHT - DOCK_RESERVE_HEIGHT;

    setWindows((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const savedBounds =
          w.snap === 'none' && !w.maximized
            ? { x: w.x, y: w.y, width: w.width, height: w.height }
            : w.prevBounds;

        if (side === 'none') {
          return {
            ...w,
            maximized: false,
            snap: 'none',
            x: savedBounds?.x ?? 100,
            y: savedBounds?.y ?? 70,
            width: savedBounds?.width ?? 760,
            height: savedBounds?.height ?? 480,
          };
        }
        if (side === 'maximized') {
          return {
            ...w,
            maximized: true,
            snap: 'maximized',
            prevBounds: savedBounds,
            x: 0,
            y: TOP_BAR_HEIGHT,
            width: vw,
            height: usableH + 8,
          };
        }
        if (side === 'left') {
          return {
            ...w,
            maximized: false,
            snap: 'left',
            prevBounds: savedBounds,
            x: 8,
            y: TOP_BAR_HEIGHT + 8,
            width: Math.floor(vw / 2) - 12,
            height: usableH - 12,
          };
        }
        return {
          ...w,
          maximized: false,
          snap: 'right',
          prevBounds: savedBounds,
          x: Math.floor(vw / 2) + 4,
          y: TOP_BAR_HEIGHT + 8,
          width: Math.floor(vw / 2) - 12,
          height: usableH - 12,
        };
      }),
    );
  }, []);

  const toggleMaximizeWindow = useCallback(
    (id: string) => {
      const target = windows.find((w) => w.id === id);
      if (!target) return;
      snapWindow(id, target.maximized || target.snap === 'maximized' ? 'none' : 'maximized');
    },
    [windows, snapWindow],
  );

  const moveWindow = useCallback((id: string, x: number, y: number) => {
    setWindows((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, x, y, maximized: false, snap: 'none' } : w,
      ),
    );
  }, []);

  const resizeWindow = useCallback(
    (id: string, x: number, y: number, width: number, height: number) => {
      setWindows((prev) =>
        prev.map((w) =>
          w.id === id ? { ...w, x, y, width, height, maximized: false, snap: 'none' } : w,
        ),
      );
    },
    [],
  );

  const updateWindowTitle = useCallback((id: string, title: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, title } : w)));
  }, []);

  const handleSetPowerState = useCallback((state: PowerState) => {
    setPowerState(state);
    if (state === 'booting') {
      setBootTime(Date.now());
    }
  }, []);

  const resetSystem = useCallback(() => {
    localStorage.removeItem(STORAGE_KEYS.vfs);
    localStorage.removeItem(STORAGE_KEYS.settings);
    localStorage.removeItem(STORAGE_KEYS.history);
    localStorage.removeItem(PACKAGES_STORAGE_KEY);
    const freshVfs = createDefaultVfs();
    setVfsState(freshVfs);
    setSettings(DEFAULT_SETTINGS);
    setWindows([createInitialTerminalWindow()]);
    setActiveWindowId('win-init-terminal');
    setWorkspace(1);
    setClipboard(null);
    notify('System Reset', 'Restored default filesystem and preferences.');
  }, [notify]);

  const value = useMemo<OsContextValue>(
    () => ({
      vfs,
      settings,
      windows,
      activeWindowId,
      workspace,
      powerState,
      bootTime,
      notifications,
      clipboard,
      updateSettings,
      setVfs,
      openApp,
      closeWindow,
      focusWindow,
      minimizeWindow,
      toggleMaximizeWindow,
      snapWindow,
      moveWindow,
      resizeWindow,
      updateWindowTitle,
      setWorkspace,
      setPowerState: handleSetPowerState,
      notify,
      clearNotifications,
      setClipboard,
      resetSystem,
    }),
    [
      vfs,
      settings,
      windows,
      activeWindowId,
      workspace,
      powerState,
      bootTime,
      notifications,
      clipboard,
      updateSettings,
      setVfs,
      openApp,
      closeWindow,
      focusWindow,
      minimizeWindow,
      toggleMaximizeWindow,
      snapWindow,
      moveWindow,
      resizeWindow,
      updateWindowTitle,
      handleSetPowerState,
      notify,
      clearNotifications,
      resetSystem,
    ],
  );

  return <OsContext.Provider value={value}>{children}</OsContext.Provider>;
}

export function useOs(): OsContextValue {
  const ctx = useContext(OsContext);
  if (!ctx) throw new Error('useOs must be used within OsProvider');
  return ctx;
}
