import { useEffect, useState } from 'react';
import { Keyboard, LayoutPanelLeft, Monitor, Palette, RotateCcw } from 'lucide-react';
import { ACCENT_PRESETS, OS_INFO, WALLPAPERS } from '../os/constants';
import { useOs } from '../os/OsContext';
import type { PowerMode } from '../os/types';
import { applyUsernameToVfs, formatBytes, getVfsStats, upsertFile, validateUsername } from '../os/vfs';
import { PWAInstallButton } from '../components/PWAInstallButton';

type SettingsSection = 'appearance' | 'ubuntu' | 'system' | 'shortcuts';

interface SettingsAppProps {
  launchData?: Record<string, string>;
}

export function SettingsApp({ launchData }: SettingsAppProps) {
  const { settings, updateSettings, vfs, setVfs, resetSystem, notify } = useOs();
  const initialSection: SettingsSection =
    launchData?.section === 'system' || launchData?.section === 'ubuntu' || launchData?.section === 'shortcuts'
      ? launchData.section
      : 'appearance';
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [userDraft, setUserDraft] = useState(settings.username);
  const [userError, setUserError] = useState<string | null>(null);
  const [hostDraft, setHostDraft] = useState(settings.hostname);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (
      launchData?.section === 'system' ||
      launchData?.section === 'ubuntu' ||
      launchData?.section === 'shortcuts' ||
      launchData?.section === 'appearance'
    ) {
      setSection(launchData.section);
    }
  }, [launchData?._seq, launchData?.section]);

  useEffect(() => {
    setUserDraft(settings.username);
  }, [settings.username]);

  useEffect(() => {
    setHostDraft(settings.hostname);
  }, [settings.hostname]);

  const stats = getVfsStats(vfs);

  const saveUsername = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateUsername(userDraft);
    if (!check.ok) {
      setUserError(check.error);
      return;
    }
    setUserError(null);
    const oldName = settings.username;
    setVfs((prev) => applyUsernameToVfs(prev, oldName, check.value));
    updateSettings({ username: check.value });
    setUserDraft(check.value);
    notify('Username Updated', `Active user set to ${check.value}`);
  };

  const saveHostname = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = hostDraft.trim().replace(/[^a-zA-Z0-9-]/g, '') || 'opensource';
    setHostDraft(cleaned);
    updateSettings({ hostname: cleaned });
    setVfs((prev) => upsertFile(prev, '/etc/hostname', `${cleaned}\n`, { owner: 'root' }));
    notify('Hostname Updated', `System hostname set to ${cleaned}`);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100">
      {/* Sidebar / Mobile Tabs */}
      <aside className="w-full md:w-44 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#141920] p-2 md:p-2.5 flex flex-row md:flex-col gap-1 md:gap-0.5 overflow-x-auto no-scrollbar">
        <div className="hidden md:block px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Preferences
        </div>
        {(
          [
            { id: 'appearance', label: 'Appearance', icon: Palette },
            { id: 'ubuntu', label: 'Ubuntu Desktop', icon: LayoutPanelLeft },
            { id: 'system', label: 'System', icon: Monitor },
            { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`md:w-full h-9 md:h-8 px-3 md:px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Content */}
      <div className="flex-1 overflow-y-auto os-scroll p-4 sm:p-6 space-y-6">
        {section === 'appearance' && (
          <>
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Theme</h2>
              <div className="grid grid-cols-2 gap-3 max-w-sm">
                {(['dark', 'light'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateSettings({ theme: mode })}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      settings.theme === mode
                        ? 'border-[var(--os-accent)] bg-[var(--os-accent-soft)]'
                        : 'border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div
                      className={`h-10 rounded-md mb-2 border ${
                        mode === 'dark'
                          ? 'bg-[#12161c] border-white/15'
                          : 'bg-[#f1f5f9] border-slate-300'
                      }`}
                    />
                    <div className="text-xs font-medium capitalize">{mode} Mode</div>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Accent Color</h2>
              <div className="flex flex-wrap gap-2">
                {ACCENT_PRESETS.map((a) => {
                  const active = settings.accent === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => updateSettings({ accent: a.id })}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                        active
                          ? 'border-[var(--os-accent)] bg-[var(--os-accent-soft)]'
                          : 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/6'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: a.swatch }}
                        aria-hidden="true"
                      />
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Wallpaper</h2>
              <div className="grid grid-cols-2 gap-3">
                {WALLPAPERS.map((wp) => {
                  const active = settings.wallpaperId === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => updateSettings({ wallpaperId: wp.id })}
                      className={`group rounded-xl overflow-hidden border text-left transition-colors ${
                        active
                          ? 'border-[var(--os-accent)] ring-1 ring-[var(--os-accent)]'
                          : 'border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/25'
                      }`}
                    >
                      <div className="aspect-video w-full overflow-hidden bg-slate-800">
                        <img
                          src={wp.url}
                          alt={wp.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      </div>
                      <div className="px-3 py-2 bg-slate-50 dark:bg-white/3">
                        <div className="text-xs font-medium">{wp.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{wp.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/8">
              <h2 className="text-sm font-semibold">Desktop &amp; Terminal</h2>
              <label className="flex items-center justify-between text-xs max-w-md cursor-pointer">
                <span>Show desktop icons</span>
                <input
                  type="checkbox"
                  checked={settings.showDesktopIcons}
                  onChange={(e) => updateSettings({ showDesktopIcons: e.target.checked })}
                  className="accent-[var(--os-accent)] h-4 w-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs max-w-md cursor-pointer">
                <span>Use 24-hour clock format</span>
                <input
                  type="checkbox"
                  checked={settings.clock24h}
                  onChange={(e) => updateSettings({ clock24h: e.target.checked })}
                  className="accent-[var(--os-accent)] h-4 w-4"
                />
              </label>
              <div className="flex items-center justify-between text-xs max-w-md">
                <span>Terminal font size ({settings.terminalFontSize}px)</span>
                <input
                  type="range"
                  min={11}
                  max={18}
                  value={settings.terminalFontSize}
                  onChange={(e) => updateSettings({ terminalFontSize: Number(e.target.value) })}
                  className="w-36 accent-[var(--os-accent)]"
                />
              </div>
            </section>
          </>
        )}

        {section === 'ubuntu' && (
          <div className="space-y-6 max-w-lg">
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Power Mode</h2>
              <div className="grid grid-cols-3 gap-2 max-w-sm">
                {(
                  [
                    { id: 'power-saver', label: 'Power Saver' },
                    { id: 'balanced', label: 'Balanced' },
                    { id: 'performance', label: 'Performance' },
                  ] as { id: PowerMode; label: string }[]
                ).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => updateSettings({ powerMode: pm.id })}
                    className={`h-9 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                      settings.powerMode === pm.id
                        ? 'border-[var(--os-accent)] bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                        : 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/6'
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/8">
              <h2 className="text-sm font-semibold">Display &amp; Notifications</h2>
              <div className="flex items-center justify-between text-xs max-w-md">
                <span>Screen brightness ({settings.brightness}%)</span>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={settings.brightness}
                  onChange={(e) => updateSettings({ brightness: Number(e.target.value) })}
                  className="w-40 accent-[var(--os-accent)]"
                />
              </div>
              <label className="flex items-center justify-between text-xs max-w-md cursor-pointer">
                <span>Do Not Disturb (silence toast popups)</span>
                <input
                  type="checkbox"
                  checked={settings.doNotDisturb}
                  onChange={(e) => updateSettings({ doNotDisturb: e.target.checked })}
                  className="accent-[var(--os-accent)] h-4 w-4"
                />
              </label>
            </section>
          </div>
        )}

        {section === 'system' && (
          <div className="space-y-6 max-w-lg">
            <PWAInstallButton variant="row" />

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">User Account</h2>
              <form onSubmit={saveUsername} className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={userDraft}
                    onChange={(e) => {
                      setUserDraft(e.target.value);
                      if (userError) setUserError(null);
                    }}
                    placeholder="Enter username"
                    aria-label="Username"
                    className="flex-1 h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-sm font-mono outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-[var(--os-accent)] text-white text-xs font-medium hover:opacity-90"
                  >
                    Save
                  </button>
                </div>
                {userError ? (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">{userError}</p>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    Prompt preview: {userDraft.trim() || settings.username}@{settings.hostname}:~$
                  </p>
                )}
              </form>
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Hostname</h2>
              <form onSubmit={saveHostname} className="flex items-center gap-2">
                <input
                  type="text"
                  value={hostDraft}
                  onChange={(e) => setHostDraft(e.target.value)}
                  aria-label="Hostname"
                  className="flex-1 h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-sm font-mono outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[var(--os-accent)] text-white text-xs font-medium hover:opacity-90"
                >
                  Save
                </button>
              </form>
            </section>

            <section className="divide-y divide-slate-200 dark:divide-white/8 border-y border-slate-200 dark:border-white/8 text-xs">
              {[
                ['Distribution', `${OS_INFO.name} ${OS_INFO.version}`],
                ['Kernel', OS_INFO.kernel],
                ['Desktop', OS_INFO.desktop],
                ['Shell', OS_INFO.shell],
                ['Virtual Storage Used', `${formatBytes(stats.usedBytes)} (${stats.fileCount} files)`],
              ].map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{k}</span>
                  <span className="font-mono font-medium">{v}</span>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Reset Environment</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Restore default starter files, clear terminal history, and reset preferences to factory defaults.
              </p>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                >
                  <RotateCcw size={13} />
                  Reset Open Source OS
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetSystem();
                      setConfirmReset(false);
                    }}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-500"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/8"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {section === 'shortcuts' && (
          <div className="max-w-lg divide-y divide-slate-200 dark:divide-white/8 border-y border-slate-200 dark:border-white/8 text-sm">
            {[
              ['Ctrl + Alt + T', 'Open new Terminal'],
              ['Ctrl + Alt + L', 'Lock screen'],
              ['Ctrl + Alt + Left / Right', 'Tile active window left / right'],
              ['Ctrl + Alt + Up / Down', 'Maximize / restore active window'],
              ['Ctrl + Alt + 1–4', 'Switch between Workspaces 1–4'],
              ['Ctrl + K', 'Toggle Activities launcher'],
              ['Alt + F4', 'Close active window'],
              ['Ctrl + S', 'Save file in Text Editor / Code Studio'],
              ['Ctrl + Enter', 'Run code in Code Studio'],
              ['Ctrl + L', 'Clear Terminal output'],
              ['Tab', 'Autocomplete commands & paths'],
              ['Double-click titlebar', 'Maximize or restore window'],
            ].map(([shortcut, action]) => (
              <div key={shortcut} className="py-2.5 flex items-center justify-between gap-4">
                <span className="font-mono text-xs text-[var(--os-accent)]">{shortcut}</span>
                <span className="text-slate-600 dark:text-slate-300 text-xs">{action}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
