import { useEffect, useRef, useState } from 'react';
import {
  BellOff,
  Camera,
  ChevronDown,
  Lock,
  Moon,
  Power,
  RotateCcw,
  Settings,
  Sun,
  SunMedium,
  Sunset,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { OS_INFO } from '../os/constants';
import { useOs } from '../os/OsContext';
import type { PowerMode } from '../os/types';
import { HOME_DIR, upsertFile } from '../os/vfs';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activitiesOpen: boolean;
  onToggleActivities: () => void;
}

export function TopBar({ activitiesOpen, onToggleActivities }: TopBarProps) {
  const {
    settings,
    updateSettings,
    setVfs,
    openApp,
    workspace,
    setWorkspace,
    windows,
    activeWindowId,
    notifications,
    clearNotifications,
    notify,
    setPowerState,
  } = useOs();

  const [now, setNow] = useState(() => new Date());
  const [openMenu, setOpenMenu] = useState<'none' | 'calendar' | 'quick'>('none');
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu('none');
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const activeWindow = windows.find((w) => w.id === activeWindowId && w.workspace === workspace && !w.minimized);
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mins = String(now.getMinutes()).padStart(2, '0');
  const h24 = now.getHours();
  const timePart = settings.clock24h
    ? `${String(h24).padStart(2, '0')}:${mins}`
    : `${String(h24 % 12 || 12).padStart(2, '0')}:${mins} ${h24 >= 12 ? 'PM' : 'AM'}`;
  const clockLabel = `${weekday}, ${dd}/${mm}/${yyyy}, ${timePart}`;

  const handleTakeScreenshot = () => {
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filePath = `${HOME_DIR}/Pictures/Screenshot-${ts}.svg`;
    const activeTitle = activeWindow?.title ?? 'Desktop';
    const openCount = windows.filter((w) => w.workspace === workspace).length;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e1b2e"/>
      <stop offset="100%" stop-color="#3c1f35"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <rect width="1280" height="36" fill="rgba(13,17,23,0.85)"/>
  <text x="24" y="23" font-family="sans-serif" font-size="14" fill="#f1f5f9">${OS_INFO.name} — Workspace ${workspace}</text>
  <text x="1256" y="23" text-anchor="end" font-family="monospace" font-size="13" fill="#cbd5e1">${now.toLocaleString()}</text>
  <rect x="200" y="130" width="880" height="460" rx="16" fill="#14181e" stroke="#334155" stroke-width="2"/>
  <rect x="200" y="130" width="880" height="44" rx="16" fill="#1a1f27"/>
  <text x="228" y="157" font-family="sans-serif" font-size="15" font-weight="600" fill="#f8fafc">${activeTitle.replace(/[<>&]/g, '')}</text>
  <text x="640" y="340" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="600" fill="#e95420">Screenshot Captured</text>
  <text x="640" y="378" text-anchor="middle" font-family="monospace" font-size="14" fill="#94a3b8">${openCount} open window(s) · ${settings.username}@${settings.hostname}</text>
</svg>`;
    setVfs((prev) => upsertFile(prev, filePath, svg));
    setOpenMenu('none');
    notify('Screenshot Saved', `Saved to ~/Pictures/Screenshot-${ts}.svg`);
  };

  // Mini calendar grid
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const calCells: Array<number | null> = [
    ...Array.from({ length: firstDay }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div ref={barRef} className="fixed top-0 inset-x-0 z-[5000] pt-safe bg-[#f1f5f9]/82 dark:bg-[#0d1117]/86 backdrop-blur-xl border-b border-slate-900/10 dark:border-white/8">
      <header className="h-8 px-2.5 flex items-center justify-between gap-2 sm:gap-4 text-[12px] text-slate-800 dark:text-slate-200 select-none">
        {/* Left: Activities + Workspaces + Active Window */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setOpenMenu('none');
              onToggleActivities();
            }}
            className={`px-2 sm:px-2.5 h-6 rounded-md font-semibold tracking-tight transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] ${
              activitiesOpen
                ? 'bg-slate-900/12 dark:bg-white/15 text-slate-950 dark:text-white'
                : 'hover:bg-slate-900/8 dark:hover:bg-white/10'
            }`}
          >
            <span className="sm:hidden">Apps</span>
            <span className="hidden sm:inline">Activities</span>
          </button>

          <div className="hidden sm:flex items-center gap-1 shrink-0" role="group" aria-label="Workspaces">
            {[1, 2, 3, 4].map((ws) => {
              const hasWindows = windows.some((w) => w.workspace === ws);
              const isCurr = workspace === ws;
              return (
                <button
                  key={ws}
                  type="button"
                  onClick={() => setWorkspace(ws)}
                  className={`h-5 min-w-5 px-1.5 rounded text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] ${
                    isCurr
                      ? 'bg-[var(--os-accent)] text-white'
                      : hasWindows
                        ? 'bg-slate-900/10 dark:bg-white/12 text-slate-700 dark:text-slate-200 hover:bg-slate-900/18 dark:hover:bg-white/20'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-900/8 dark:hover:bg-white/10'
                  }`}
                  title={`Workspace ${ws} (Ctrl+Alt+${ws})`}
                  aria-label={`Switch to workspace ${ws}`}
                >
                  {ws}
                </button>
              );
            })}
          </div>

          {activeWindow && (
            <span className="hidden md:inline text-slate-500 dark:text-slate-400 truncate max-w-[220px] pl-1">
              {activeWindow.title}
            </span>
          )}
        </div>

        {/* Center: Clock & Calendar */}
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === 'calendar' ? 'none' : 'calendar'))}
          className={`px-2 sm:px-3 h-6 rounded-md font-medium tabular-nums inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] ${
            openMenu === 'calendar'
              ? 'bg-slate-900/12 dark:bg-white/15'
              : 'hover:bg-slate-900/8 dark:hover:bg-white/10'
          }`}
          aria-expanded={openMenu === 'calendar'}
        >
          <span className="sm:hidden">{timePart}</span>
          <span className="hidden sm:inline">{clockLabel}</span>
          {settings.doNotDisturb && <BellOff size={12} className="opacity-70" />}
        </button>

        {/* Right: System Controls */}
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === 'quick' ? 'none' : 'quick'))}
          className={`px-2 sm:px-2.5 h-6 rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--os-accent)] ${
            openMenu === 'quick'
              ? 'bg-slate-900/12 dark:bg-white/15'
              : 'hover:bg-slate-900/8 dark:hover:bg-white/10'
          }`}
          aria-label="System menu"
          aria-expanded={openMenu === 'quick'}
        >
          {settings.muted || settings.volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
          <ChevronDown size={12} className="opacity-70" />
        </button>
      </header>

      {/* Calendar & Notifications Popover */}
      {openMenu === 'calendar' && (
        <div
          style={{ top: 'calc(2.5rem + env(safe-area-inset-top, 0px))' }}
          className="fixed left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[540px] max-h-[calc(100dvh-7rem)] overflow-y-auto os-scroll rounded-2xl sm:rounded-xl bg-white/95 dark:bg-[#171c23]/95 backdrop-blur-xl border border-slate-300/70 dark:border-white/10 shadow-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 os-window-enter"
        >
          <div className="flex flex-col border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-white/10 pb-3 sm:pb-0 sm:pr-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</span>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                >
                  <Trash2 size={12} />
                  Clear
                </button>
              )}
            </div>
            {notifications.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 py-8">
                No notifications
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto os-scroll pr-1 flex-1">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-2.5 rounded-lg bg-slate-100 dark:bg-white/5 text-xs"
                  >
                    <div className="font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">{n.body}</div>
                  </div>
                ))}
              </div>
            )}

            <label className="mt-3 pt-2.5 border-t border-slate-200 dark:border-white/8 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <span>Do Not Disturb</span>
              <input
                type="checkbox"
                checked={settings.doNotDisturb}
                onChange={(e) => updateSettings({ doNotDisturb: e.target.checked })}
                className="accent-[var(--os-accent)] h-3.5 w-3.5"
              />
            </label>
          </div>

          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
              {now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
              {calCells.map((day, idx) => (
                <div
                  key={idx}
                  className={`h-7 inline-flex items-center justify-center rounded-md ${
                    day === now.getDate()
                      ? 'bg-[var(--os-accent)] text-white font-semibold'
                      : day
                        ? 'text-slate-700 dark:text-slate-300'
                        : ''
                  }`}
                >
                  {day ?? ''}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Ubuntu Quick Settings Popover */}
      {openMenu === 'quick' && (
        <div
          style={{ top: 'calc(2.5rem + env(safe-area-inset-top, 0px))' }}
          className="fixed left-3 right-3 sm:left-auto sm:right-2.5 sm:w-80 max-h-[calc(100dvh-7rem)] overflow-y-auto os-scroll rounded-2xl sm:rounded-xl bg-white/95 dark:bg-[#171c23]/95 backdrop-blur-xl border border-slate-300/70 dark:border-white/10 shadow-2xl p-4 space-y-4 os-window-enter"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setOpenMenu('none');
                openApp('settings', { section: 'system' });
              }}
              title="Change username or hostname"
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[var(--os-accent)] transition-colors truncate text-left"
            >
              {settings.username}@{settings.hostname}
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleTakeScreenshot}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                title="Take Screenshot"
                aria-label="Take screenshot"
              >
                <Camera size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  openApp('settings');
                }}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                title="Settings"
                aria-label="Open settings"
              >
                <Settings size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  setPowerState('locked');
                }}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                title="Lock screen (Ctrl+Alt+L)"
                aria-label="Lock screen"
              >
                <Lock size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  setPowerState('booting');
                }}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                title="Restart"
                aria-label="Restart system"
              >
                <RotateCcw size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  setPowerState('shutdown');
                }}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-rose-500 hover:text-white"
                title="Shut down"
                aria-label="Shut down system"
              >
                <Power size={14} />
              </button>
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => updateSettings({ muted: !settings.muted })}
                className="h-7 w-7 shrink-0 rounded-md inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/10"
                aria-label={settings.muted ? 'Unmute' : 'Mute'}
              >
                {settings.muted || settings.volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.muted ? 0 : settings.volume}
                onChange={(e) => updateSettings({ volume: Number(e.target.value), muted: false })}
                className="flex-1 accent-[var(--os-accent)] h-1.5 cursor-pointer"
                aria-label="Volume"
              />
              <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 w-8 text-right">
                {settings.muted ? 0 : settings.volume}%
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="h-7 w-7 shrink-0 inline-flex items-center justify-center text-slate-700 dark:text-slate-200">
                <SunMedium size={15} />
              </span>
              <input
                type="range"
                min={40}
                max={100}
                value={settings.brightness}
                onChange={(e) => updateSettings({ brightness: Number(e.target.value) })}
                className="flex-1 accent-[var(--os-accent)] h-1.5 cursor-pointer"
                aria-label="Display brightness"
              />
              <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 w-8 text-right">
                {settings.brightness}%
              </span>
            </div>
          </div>

          {/* Toggles grid */}
          <div className="grid grid-cols-2 gap-2">

            <button
              type="button"
              onClick={() => updateSettings({ nightLight: !settings.nightLight })}
              className={`h-10 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors border ${
                settings.nightLight
                  ? 'bg-amber-600 border-transparent text-white'
                  : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Sunset size={14} />
              <span className="truncate">Night Light</span>
            </button>

            <button
              type="button"
              onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
              className="h-10 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors border bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/10"
            >
              {settings.theme === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
              <span className="truncate">{settings.theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            </button>
          </div>

          {/* Power Mode selector */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Power Mode</div>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-white/6">
              {(
                [
                  { id: 'power-saver', label: 'Saver' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'performance', label: 'Perf' },
                ] as { id: PowerMode; label: string }[]
              ).map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => updateSettings({ powerMode: pm.id })}
                  className={`h-7 rounded-md text-[11px] font-medium transition-colors ${
                    settings.powerMode === pm.id
                      ? 'bg-white dark:bg-[#1e2631] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>
          </div>

          <PWAInstallButton variant="row" />
        </div>
      )}
    </div>
  );
}
