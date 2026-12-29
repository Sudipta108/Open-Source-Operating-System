import { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  Download,
  ExternalLink,
  Package,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useOs } from '../os/OsContext';
import {
  getUpdatablePackages,
  loadPackageState,
  savePackageState,
  UBUNTU_PACKAGES,
  type PackageDef,
  type PackageStoreState,
} from '../os/packages';

type StoreTab = 'explore' | 'installed' | 'updates';
type CategoryFilter = 'All' | PackageDef['category'];

const CATEGORIES: CategoryFilter[] = ['All', 'Development', 'Utilities', 'System', 'Internet', 'Media'];

export function StoreApp() {
  const { openApp, notify } = useOs();
  const [pkgState, setPkgState] = useState<PackageStoreState>(() => loadPackageState());
  const [tab, setTab] = useState<StoreTab>('explore');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [updatingAll, setUpdatingAll] = useState(false);

  const updatable = useMemo(() => getUpdatablePackages(pkgState), [pkgState]);

  const persist = (next: PackageStoreState) => {
    setPkgState(next);
    savePackageState(next);
  };

  const handleInstall = (pkg: PackageDef) => {
    if (busyId) return;
    setBusyId(pkg.id);
    window.setTimeout(() => {
      const nextInstalled = pkgState.installed.includes(pkg.id)
        ? pkgState.installed
        : [...pkgState.installed, pkg.id];
      const next: PackageStoreState = {
        ...pkgState,
        installed: nextInstalled,
        versions: { ...pkgState.versions, [pkg.id]: pkg.latestVersion },
      };
      persist(next);
      setBusyId(null);
      notify('Installed', `${pkg.name} (${pkg.source}) is ready to use.`);
    }, 320);
  };

  const handleRemove = (pkg: PackageDef) => {
    if (busyId) return;
    setBusyId(pkg.id);
    window.setTimeout(() => {
      const next: PackageStoreState = {
        ...pkgState,
        installed: pkgState.installed.filter((id) => id !== pkg.id),
      };
      persist(next);
      setBusyId(null);
      notify('Removed', `${pkg.name} was uninstalled.`);
    }, 220);
  };

  const handleUpdateOne = (pkg: PackageDef) => {
    if (busyId) return;
    setBusyId(pkg.id);
    window.setTimeout(() => {
      const next: PackageStoreState = {
        ...pkgState,
        versions: { ...pkgState.versions, [pkg.id]: pkg.latestVersion },
      };
      persist(next);
      setBusyId(null);
      notify('Updated', `${pkg.name} upgraded to ${pkg.latestVersion}.`);
    }, 280);
  };

  const handleUpdateAll = () => {
    if (updatable.length === 0 || updatingAll) return;
    setUpdatingAll(true);
    window.setTimeout(() => {
      const nextVersions = { ...pkgState.versions };
      for (const p of updatable) nextVersions[p.id] = p.latestVersion;
      persist({ ...pkgState, versions: nextVersions });
      setUpdatingAll(false);
      notify('System Up to Date', `Upgraded ${updatable.length} package${updatable.length === 1 ? '' : 's'}.`);
    }, 520);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return UBUNTU_PACKAGES.filter((pkg) => {
      if (tab === 'installed' && !pkgState.installed.includes(pkg.id)) return false;
      if (tab === 'updates' && !updatable.some((u) => u.id === pkg.id)) return false;
      if (tab === 'explore' && category !== 'All' && pkg.category !== category) return false;
      if (q) {
        return (
          pkg.name.toLowerCase().includes(q) ||
          pkg.id.toLowerCase().includes(q) ||
          pkg.summary.toLowerCase().includes(q) ||
          pkg.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tab, category, query, pkgState.installed, updatable]);

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100">
      {/* Sidebar / Mobile Tabs */}
      <aside className="w-full md:w-44 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#141920] p-2 md:p-2.5 flex flex-row md:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden md:block px-2 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          App Center
        </div>

        {(
          [
            { id: 'explore', label: 'Explore', count: UBUNTU_PACKAGES.length, icon: Package },
            { id: 'installed', label: 'Installed', count: pkgState.installed.length, icon: Check },
            { id: 'updates', label: 'Updates', count: updatable.length, icon: ArrowUpCircle },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`md:w-full h-9 md:h-8 px-3 md:px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/8'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Icon size={14} className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="text-[11px] tabular-nums opacity-75">{item.count}</span>
            </button>
          );
        })}

        <div className="hidden md:block mt-auto pt-3 border-t border-slate-200 dark:border-white/8 px-2 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div>apt &amp; snap synced</div>
          <div className="font-mono text-[10px] opacity-80">Run `apt list` in Terminal</div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-white/8 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search packages (apt & snap)..."
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-xs outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
            />
          </div>

          {tab === 'updates' && (
            <button
              type="button"
              onClick={handleUpdateAll}
              disabled={updatable.length === 0 || updatingAll}
              className="h-8 px-3.5 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw size={13} className={updatingAll ? 'animate-spin' : ''} />
              {updatingAll ? 'Updating...' : updatable.length > 0 ? `Update All (${updatable.length})` : 'All Up to Date'}
            </button>
          )}
        </div>

        {/* Category Filter Bar */}
        {tab === 'explore' && (
          <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/6 flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar shrink-0">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-slate-900 text-white dark:bg-white/90 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/8'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Package Grid / List */}
        <div className="flex-1 overflow-y-auto os-scroll p-5">
          {filtered.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400 gap-2">
              <Package size={28} strokeWidth={1.4} className="opacity-50" />
              <div className="text-sm font-medium">
                {tab === 'updates' ? 'All installed software is up to date' : 'No matching packages found'}
              </div>
              {tab === 'updates' && (
                <div className="text-xs opacity-80">Last checked just now via apt &amp; snap</div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filtered.map((pkg) => {
                const isInstalled = pkgState.installed.includes(pkg.id);
                const installedVer = pkgState.versions[pkg.id] ?? pkg.version;
                const hasUpdate = isInstalled && installedVer !== pkg.latestVersion;
                const isBusy = busyId === pkg.id || (updatingAll && hasUpdate);

                return (
                  <div
                    key={pkg.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-white/[0.03] flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {pkg.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {pkg.publisher} · {pkg.source} · {pkg.sizeMB.toFixed(1)} MB
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {hasUpdate ? `${installedVer} → ${pkg.latestVersion}` : installedVer}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex-1">
                      {pkg.summary}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {pkg.category}
                        {isInstalled ? ' · Installed' : ''}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasUpdate && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateOne(pkg)}
                            className="h-7 px-2.5 rounded-md text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1"
                          >
                            <RefreshCw size={12} className={isBusy ? 'animate-spin' : ''} />
                            Update
                          </button>
                        )}
                        {isInstalled && pkg.appId && (
                          <button
                            type="button"
                            onClick={() => openApp(pkg.appId!)}
                            className="h-7 px-2.5 rounded-md text-xs font-medium bg-slate-200/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-slate-300/80 dark:hover:bg-white/15 inline-flex items-center gap-1"
                          >
                            <ExternalLink size={12} />
                            Open
                          </button>
                        )}
                        {isInstalled ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemove(pkg)}
                            className="h-7 px-2.5 rounded-md text-xs font-medium border border-slate-300 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:text-rose-600 hover:border-rose-400/50 disabled:opacity-50 inline-flex items-center gap-1"
                          >
                            <Trash2 size={12} />
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleInstall(pkg)}
                            className="h-7 px-3 rounded-md text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
                          >
                            <Download size={12} />
                            {isBusy ? 'Installing...' : 'Install'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
