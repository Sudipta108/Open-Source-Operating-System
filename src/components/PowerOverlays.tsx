import { useEffect, useState } from 'react';
import { ArrowRight, Power, RotateCcw } from 'lucide-react';
import { OS_INFO, WALLPAPERS } from '../os/constants';
import { useOs } from '../os/OsContext';

const BOOT_LINES = [
  'Linux version 6.12.11-opensource (gcc 14.2.0) #1 SMP PREEMPT_DYNAMIC',
  'ACPI: Early table checksum verification disabled',
  '[  OK  ] Started Journal Service.',
  '[  OK  ] Mounted Virtual Filesystem (/home/user).',
  '[  OK  ] Started Network Manager.',
  '[  OK  ] Started PipeWire Multimedia Service.',
  '[  OK  ] Reached target Graphical Interface.',
  'Starting Open Source OS Display Compositor...',
];

export function PowerOverlays() {
  const { powerState, setPowerState, settings } = useOs();
  const [bootStep, setBootStep] = useState(0);
  const [password, setPassword] = useState('');
  const [now, setNow] = useState(() => new Date());

  const wallpaper = WALLPAPERS.find((w) => w.id === settings.wallpaperId) ?? WALLPAPERS[0];

  useEffect(() => {
    if (powerState !== 'booting') {
      setBootStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setBootStep((prev) => {
        if (prev >= BOOT_LINES.length) {
          window.clearInterval(timer);
          setTimeout(() => setPowerState('locked'), 280);
          return prev;
        }
        return prev + 1;
      });
    }, 170);
    return () => window.clearInterval(timer);
  }, [powerState, setPowerState]);

  useEffect(() => {
    if (powerState !== 'locked') return;
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, [powerState]);

  if (powerState === 'active') return null;

  if (powerState === 'booting') {
    return (
      <div
        className="fixed inset-0 z-[9999] bg-[#0a0c10] text-slate-200 font-mono text-[13px] p-8 sm:p-14 flex flex-col justify-between cursor-pointer os-overlay-enter"
        onClick={() => setPowerState('active')}
      >
        <div className="max-w-3xl space-y-1.5">
          <div className="flex items-center gap-3 pb-4 mb-4 border-b border-white/10">
            <span className="font-sans font-semibold text-base tracking-tight text-white">
              {OS_INFO.name}
            </span>
            <span className="text-slate-500 text-xs">{OS_INFO.version}</span>
          </div>
          {BOOT_LINES.slice(0, bootStep).map((line, i) => (
            <div key={i} className="leading-relaxed">
              {line.startsWith('[  OK  ]') ? (
                <>
                  <span className="text-emerald-400">[  OK  ]</span>
                  <span>{line.slice(8)}</span>
                </>
              ) : (
                <span className="text-slate-400">{line}</span>
              )}
            </div>
          ))}
        </div>
        <div className="text-xs text-slate-500 font-sans">Click anywhere to skip boot sequence</div>
      </div>
    );
  }

  if (powerState === 'shutdown') {
    return (
      <div className="fixed inset-0 z-[9999] bg-[#080a0d] text-slate-200 flex flex-col items-center justify-center gap-6 os-overlay-enter">
        <div className="text-center space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-white">{OS_INFO.name} is powered off</h1>
          <p className="text-sm text-slate-400">Your files and preferences remain saved locally.</p>
        </div>
        <button
          type="button"
          onClick={() => setPowerState('booting')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium border border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <Power size={16} />
          Power On
        </button>
      </div>
    );
  }

  // Locked screen
  const h24 = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, '0');
  const timeText = settings.clock24h
    ? `${String(h24).padStart(2, '0')}:${mins}`
    : `${String(h24 % 12 || 12).padStart(2, '0')}:${mins} ${h24 >= 12 ? 'PM' : 'AM'}`;
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const dateText = `${weekday}, ${dd}/${mm}/${yyyy}`;

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setPassword('');
    setPowerState('active');
  };

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center os-overlay-enter overflow-hidden bg-slate-950">
      <div
        className="absolute inset-0 bg-cover bg-center scale-105 blur-xl opacity-65"
        style={{ backgroundImage: `url(${wallpaper.url}), ${wallpaper.gradient}` }}
      />
      <div className="absolute inset-0 bg-black/45" />

      <div className="relative z-10 flex flex-col items-center gap-8 px-6 w-full max-w-sm">
        <div className="text-center text-white">
          <div className="text-6xl sm:text-7xl font-semibold tracking-tight tabular-nums leading-none">
            {timeText}
          </div>
          <div className="mt-2.5 text-sm text-white/80 font-medium">{dateText}</div>
        </div>

        <form
          onSubmit={handleUnlock}
          className="w-full rounded-2xl bg-[#11151b]/75 backdrop-blur-xl border border-white/12 p-6 flex flex-col items-center gap-4 shadow-2xl"
        >
          <div className="h-16 w-16 rounded-full bg-slate-700/80 border border-white/20 flex items-center justify-center text-2xl font-semibold text-white">
            {settings.username.charAt(0).toUpperCase()}
          </div>
          <div className="text-center">
            <div className="text-base font-medium text-white">{settings.username}</div>
            <div className="text-xs text-slate-400">
              {settings.username}@{settings.hostname}
            </div>
          </div>
          <div className="w-full flex items-center gap-2">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Press Enter to unlock"
              autoFocus
              className="flex-1 h-10 px-3 rounded-lg bg-white/10 border border-white/15 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
            <button
              type="submit"
              className="h-10 w-10 shrink-0 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              aria-label="Unlock desktop"
            >
              <ArrowRight size={17} />
            </button>
          </div>
        </form>

        <div className="flex items-center gap-4 text-xs text-white/70">
          <button
            type="button"
            onClick={() => setPowerState('booting')}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
          >
            <RotateCcw size={13} />
            Restart
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setPowerState('shutdown')}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
          >
            <Power size={13} />
            Shut Down
          </button>
        </div>
      </div>
    </div>
  );
}
