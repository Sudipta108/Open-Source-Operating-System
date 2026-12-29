import { useEffect, useMemo, useState } from 'react';
import { Search, XCircle } from 'lucide-react';
import { OS_INFO } from '../os/constants';
import { useOs } from '../os/OsContext';
import { formatBytes, getVfsStats } from '../os/vfs';

function SparkArea({ values, color, label, current }: { values: number[]; color: string; label: string; current: string }) {
  const w = 320;
  const h = 92;
  const max = 100;
  const step = w / Math.max(1, values.length - 1);
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 10) - 4).toFixed(1)}`);
  const linePath = `M ${points.join(' L ')}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;

  return (
    <div className="p-4 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-white/3 space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</span>
        <span className="text-lg font-semibold font-mono tabular-nums" style={{ color }}>
          {current}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24 overflow-visible" preserveAspectRatio="none">
        <line x1="0" y1={h * 0.25} x2={w} y2={h * 0.25} stroke="currentColor" className="text-slate-200 dark:text-white/6" strokeDasharray="3 3" />
        <line x1="0" y1={h * 0.5} x2={w} y2={h * 0.5} stroke="currentColor" className="text-slate-200 dark:text-white/6" strokeDasharray="3 3" />
        <line x1="0" y1={h * 0.75} x2={w} y2={h * 0.75} stroke="currentColor" className="text-slate-200 dark:text-white/6" strokeDasharray="3 3" />
        <path d={areaPath} fill={color} fillOpacity={0.14} />
        <path d={linePath} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function MonitorApp() {
  const { windows, settings, closeWindow, vfs, bootTime } = useOs();
  const [tab, setTab] = useState<'processes' | 'resources' | 'system'>('resources');
  const [query, setQuery] = useState('');
  const [cpuHist, setCpuHist] = useState<number[]>(() => Array.from({ length: 28 }, (_, i) => 12 + Math.sin(i * 0.4) * 5));
  const [memHist, setMemHist] = useState<number[]>(() => Array.from({ length: 28 }, () => 18));

  useEffect(() => {
    const t = window.setInterval(() => {
      const appLoad = Math.min(45, windows.length * 4.5);
      const nextCpu = Math.max(4, Math.min(96, 8 + appLoad + Math.random() * 9));
      const usedMB = 1840 + windows.length * 165 + Math.random() * 45;
      const nextMem = Math.min(95, (usedMB / OS_INFO.memoryTotalMB) * 100);
      setCpuHist((prev) => [...prev.slice(1), nextCpu]);
      setMemHist((prev) => [...prev.slice(1), nextMem]);
    }, 1400);
    return () => window.clearInterval(t);
  }, [windows.length]);

  const processes = useMemo(() => {
    const base: Array<{
      pid: number;
      name: string;
      user: string;
      cpu: number;
      memMB: number;
      state: string;
      killable: boolean;
      windowId?: string;
    }> = [
      { pid: 1, name: 'systemd', user: 'root', cpu: 0.1, memMB: 48, state: 'Sleeping', killable: false },
      { pid: 118, name: 'systemd-journald', user: 'root', cpu: 0.0, memMB: 34, state: 'Sleeping', killable: false },
      { pid: 245, name: 'NetworkManager', user: 'root', cpu: 0.2, memMB: 62, state: 'Sleeping', killable: false },
      { pid: 412, name: 'os-compositor', user: settings.username, cpu: 1.6, memMB: 320, state: 'Running', killable: false },
      { pid: 488, name: 'pipewire', user: settings.username, cpu: 0.3, memMB: 96, state: 'Sleeping', killable: false },
    ];
    const winProcs = windows.map((w, idx) => ({
      pid: 1000 + idx * 17,
      name: `osos-${w.appId} (${w.title})`,
      user: settings.username,
      cpu: w.appId === 'monitor' ? 2.4 : w.appId === 'browser' ? 3.2 : 0.8,
      memMB: w.appId === 'browser' ? 420 : w.appId === 'editor' ? 210 : 145,
      state: w.minimized ? 'Sleeping' : 'Running',
      killable: true,
      windowId: w.id,
    }));
    const list = [...winProcs, ...base];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q));
  }, [windows, settings.username, query]);

  const vfsStats = useMemo(() => getVfsStats(vfs), [vfs]);
  const uptimeSecs = Math.max(1, Math.floor((Date.now() - bootTime) / 1000));
  const latestCpu = cpuHist[cpuHist.length - 1] ?? 10;
  const latestMem = memHist[memHist.length - 1] ?? 18;
  const usedGB = ((latestMem / 100) * OS_INFO.memoryTotalMB) / 1024;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100">
      {/* Segmented header */}
      <div className="px-3 sm:px-4 py-2 border-b border-slate-200 dark:border-white/8 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-white/6">
          {(['resources', 'processes', 'system'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                tab === t
                  ? 'bg-white dark:bg-[#1c232d] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'processes' && (
          <div className="relative flex-1 min-w-[140px] max-w-[190px]">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter processes..."
              className="w-full h-7 pl-7 pr-2 rounded-md bg-slate-100 dark:bg-white/6 text-xs outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
            />
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto os-scroll p-4">
        {tab === 'resources' && (
          <div className="space-y-4">
            <SparkArea
              values={cpuHist}
              color="#38bdf8"
              label="CPU Usage (8 cores)"
              current={`${latestCpu.toFixed(1)}%`}
            />
            <SparkArea
              values={memHist}
              color="#10b981"
              label="Memory"
              current={`${usedGB.toFixed(1)} / 16.0 GiB`}
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-white/3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Open Windows</div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{windows.length}</div>
              </div>
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-white/3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Virtual Storage</div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{formatBytes(vfsStats.usedBytes)}</div>
              </div>
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-white/3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Session Uptime</div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">
                  {Math.floor(uptimeSecs / 60)}m {uptimeSecs % 60}s
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'processes' && (
          <div className="overflow-x-auto no-scrollbar">
            <div className="text-xs min-w-[520px]">
              <div className="grid grid-cols-[60px_1fr_72px_72px_84px_64px] gap-2 px-3 py-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/8">
                <span>PID</span>
                <span>Process</span>
                <span className="text-right">CPU</span>
                <span className="text-right">Memory</span>
                <span className="text-right">Status</span>
                <span className="text-right">Action</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {processes.map((p) => (
                  <div
                    key={p.pid}
                    className="grid grid-cols-[60px_1fr_72px_72px_84px_64px] gap-2 px-3 h-10 sm:h-9 items-center hover:bg-slate-50 dark:hover:bg-white/4"
                  >
                    <span className="font-mono tabular-nums text-slate-500">{p.pid}</span>
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="text-right font-mono tabular-nums">{p.cpu.toFixed(1)}%</span>
                    <span className="text-right font-mono tabular-nums">{p.memMB} MB</span>
                    <span className="text-right text-slate-500 dark:text-slate-400">{p.state}</span>
                    <div className="flex justify-end">
                      {p.killable && 'windowId' in p && p.windowId ? (
                        <button
                          type="button"
                          onClick={() => closeWindow(p.windowId!)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-500 hover:text-rose-400"
                          title="End process"
                        >
                          <XCircle size={13} />
                          End
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'system' && (
          <div className="divide-y divide-slate-200 dark:divide-white/8 border-y border-slate-200 dark:border-white/8 text-sm">
            {[
              ['Operating System', `${OS_INFO.name} ${OS_INFO.version}`],
              ['Codename', OS_INFO.codename],
              ['Kernel', OS_INFO.kernel],
              ['Architecture', OS_INFO.arch],
              ['Hostname', settings.hostname],
              ['Desktop Environment', OS_INFO.desktop],
              ['Processor', OS_INFO.cpu],
              ['Memory', '16.0 GiB'],
              ['Filesystem Objects', `${vfsStats.fileCount} files · ${vfsStats.dirCount} folders`],
            ].map(([k, v]) => (
              <div key={k} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">{k}</span>
                <span className="font-medium font-mono text-xs text-right">{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
