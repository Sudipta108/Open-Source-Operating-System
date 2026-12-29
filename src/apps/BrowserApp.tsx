import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Compass,
  ExternalLink,
  FileCode2,
  Globe,
  History,
  Home,
  Lock,
  Plus,
  RotateCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { OS_INFO } from '../os/constants';
import { useOs } from '../os/OsContext';
import { HOME_DIR, normalizePath } from '../os/vfs';

interface BrowserAppProps {
  windowId: string;
  launchData?: Record<string, string>;
}

interface Bookmark {
  label: string;
  url: string;
  fixed?: boolean;
}

interface HistoryEntry {
  url: string;
  title: string;
  visitedAt: number;
}

interface BrowserTab {
  id: string;
  history: string[];
  histIdx: number;
  address: string;
  reloadKey: number;
}

type SearchEngine = 'google' | 'wikipedia';

interface SearchHit {
  pageid: number;
  title: string;
  snippet: string;
}

interface GoogleSource {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  publishedAt?: string;
  internalUrl?: string;
  openExternal?: boolean;
}

interface GoogleSearchResult {
  query: string;
  summary: string;
  sources: GoogleSource[];
  suggestions: string[];
}

interface WikiSummary {
  title: string;
  description?: string;
  extract?: string;
  thumbnail?: { source: string };
  content_urls?: { desktop?: { page?: string } };
}

const BOOKMARKS_KEY = 'opensource_os_browser_bookmarks_v1';
const HISTORY_KEY = 'opensource_os_browser_history_v1';
const ENGINE_KEY = 'opensource_os_browser_engine_v1';

const FIXED_BOOKMARKS: Bookmark[] = [
  { label: 'Start', url: 'opensource://start', fixed: true },
  { label: 'Google', url: 'opensource://google', fixed: true },
  { label: 'Local HTML', url: `file://${HOME_DIR}/Projects/index.html`, fixed: true },
  { label: 'Docs', url: 'opensource://docs', fixed: true },
  { label: 'History', url: 'opensource://history', fixed: true },
];

const QUICK_SITES = [
  {
    label: 'Google',
    url: 'opensource://google',
    subtitle: 'Search the web',
  },
  {
    label: 'Wikipedia',
    url: 'https://en.m.wikipedia.org/wiki/Main_Page',
    subtitle: 'Free encyclopedia',
  },
  {
    label: 'Local HTML',
    url: `file://${HOME_DIR}/Projects/index.html`,
    subtitle: '~/Projects/index.html',
  },
  {
    label: 'User Guide',
    url: 'opensource://docs',
    subtitle: 'OS shortcuts & help',
  },
];

function stripHtmlTags(input: string): string {
  return input
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function cleanPlainSummary(input: string): string[] {
  return input
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function mapGoogleUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const isGoogleHost = /^google\.([a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host);
    if (!isGoogleHost) return null;
    if (parsed.pathname === '/search') {
      const q = parsed.searchParams.get('q')?.trim();
      if (q) return `opensource://search?q=${encodeURIComponent(q)}`;
    }
    if (parsed.pathname === '/' || parsed.pathname === '' || parsed.pathname === '/webhp') {
      return 'opensource://google';
    }
    return null;
  } catch {
    return null;
  }
}

function buildSearchUrl(query: string, engine: SearchEngine): string {
  const encoded = encodeURIComponent(query.trim());
  return engine === 'wikipedia'
    ? `opensource://search?engine=wikipedia&q=${encoded}`
    : `opensource://search?q=${encoded}`;
}

function parseSearchParams(url: string, fallbackEngine: SearchEngine): { query: string; engine: SearchEngine } {
  const idx = url.indexOf('?');
  const params = new URLSearchParams(idx >= 0 ? url.slice(idx + 1) : '');
  const query = (params.get('q') || '').trim();
  const explicitEngine = params.get('engine');
  const engine: SearchEngine =
    explicitEngine === 'wikipedia'
      ? 'wikipedia'
      : explicitEngine === 'google'
        ? 'google'
        : fallbackEngine;
  return { query, engine };
}

function normalizeAddress(raw: string, engine: SearchEngine): string {
  const target = raw.trim();
  if (!target) return 'opensource://start';
  if (target.startsWith('opensource://') || target.startsWith('file://')) return target;
  if (target.startsWith('/') || target.startsWith('~/')) {
    return `file://${normalizePath(target, HOME_DIR)}`;
  }
  if (/^https?:\/\//i.test(target)) {
    return mapGoogleUrl(target) ?? target;
  }
  // Treat single-token strings with a dot and no spaces as domain URLs
  if (!/\s/.test(target) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(target)) {
    const full = `https://${target}`;
    return mapGoogleUrl(full) ?? full;
  }
  if (!/\s/.test(target) && /^localhost(:\d+)?(\/.*)?$/i.test(target)) {
    return `http://${target}`;
  }
  // Otherwise treat as a live web search query
  return buildSearchUrl(target, engine);
}

function deriveTitle(url: string): string {
  if (url === 'opensource://start') return 'New Tab';
  if (url === 'opensource://google') return 'Google';
  if (url === 'opensource://docs') return 'User Guide';
  if (url === 'opensource://notes') return 'Release Notes';
  if (url === 'opensource://history') return 'History';
  if (url.startsWith('opensource://search?')) {
    const { query, engine } = parseSearchParams(url, 'google');
    return `${query || 'Search'} — ${engine === 'google' ? 'Google' : 'Wikipedia'}`;
  }
  if (url.startsWith('opensource://wiki/')) {
    const t = decodeURIComponent(url.slice('opensource://wiki/'.length)).replace(/_/g, ' ');
    return t;
  }
  if (url.startsWith('file://')) {
    return url.split('/').pop() || 'Local File';
  }
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function GoogleWordmark({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  const cls = size === 'lg' ? 'text-4xl sm:text-5xl font-semibold tracking-tight' : 'text-xl font-semibold tracking-tight';
  return (
    <span className={`${cls} select-none`} aria-label="Google">
      <span className="text-[#4285F4]">G</span>
      <span className="text-[#EA4335]">o</span>
      <span className="text-[#FBBC05]">o</span>
      <span className="text-[#4285F4]">g</span>
      <span className="text-[#34A853]">l</span>
      <span className="text-[#EA4335]">e</span>
    </span>
  );
}

function GoogleBadgeIcon() {
  return (
    <span className="text-sm font-bold leading-none select-none">
      <span className="text-[#4285F4]">G</span>
    </span>
  );
}

function loadSavedEngine(): SearchEngine {
  try {
    return localStorage.getItem(ENGINE_KEY) === 'wikipedia' ? 'wikipedia' : 'google';
  } catch {
    return 'google';
  }
}

function loadSavedBookmarks(): Bookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((b): b is Bookmark => typeof b?.label === 'string' && typeof b?.url === 'string')
      : [];
  } catch {
    return [];
  }
}

function loadSavedHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
  } catch {
    return [];
  }
}

let tabCounter = 1;
function makeTab(url: string): BrowserTab {
  tabCounter += 1;
  return {
    id: `tab-${tabCounter}-${Date.now().toString(36)}`,
    history: [url],
    histIdx: 0,
    address: url === 'opensource://start' ? '' : url,
    reloadKey: 0,
  };
}

export function BrowserApp({ windowId, launchData }: BrowserAppProps) {
  const { vfs, openApp, updateWindowTitle } = useOs();
  const initialUrl = launchData?.url || 'opensource://start';

  const [tabs, setTabs] = useState<BrowserTab[]>(() => [makeTab(initialUrl)]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [startQuery, setStartQuery] = useState('');
  const [googleInput, setGoogleInput] = useState('');
  const [searchEngine, setSearchEngine] = useState<SearchEngine>(() => loadSavedEngine());

  const [savedBookmarks, setSavedBookmarks] = useState<Bookmark[]>(() => loadSavedBookmarks());
  const [browsingHistory, setBrowsingHistory] = useState<HistoryEntry[]>(() => loadSavedHistory());

  // Live search & reader state
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [googleResult, setGoogleResult] = useState<GoogleSearchResult | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [wikiSummary, setWikiSummary] = useState<WikiSummary | null>(null);
  const [wikiLoading, setWikiLoading] = useState(false);
  const [wikiError, setWikiError] = useState<string | null>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const currentUrl = activeTab.history[activeTab.histIdx];

  const allBookmarks = useMemo(
    () => [...FIXED_BOOKMARKS, ...savedBookmarks],
    [savedBookmarks],
  );
  const isBookmarked = savedBookmarks.some((b) => b.url === currentUrl);

  const chooseEngine = (next: SearchEngine) => {
    setSearchEngine(next);
    try {
      localStorage.setItem(ENGINE_KEY, next);
    } catch {
      // Ignore quota errors
    }
  };

  const persistBookmarks = (next: Bookmark[]) => {
    setSavedBookmarks(next);
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const recordHistory = (url: string) => {
    if (url === 'opensource://start' || url === 'opensource://history') return;
    const entry: HistoryEntry = {
      url,
      title: deriveTitle(url),
      visitedAt: Date.now(),
    };
    setBrowsingHistory((prev) => {
      const next = [entry, ...prev.filter((h) => h.url !== url)].slice(0, 60);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  };

  const clearHistory = () => {
    setBrowsingHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore quota errors
    }
  };

  const updateTab = (tabId: string, updater: (t: BrowserTab) => BrowserTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  };

  const navigate = (raw: string, tabId = activeTab.id) => {
    const target = normalizeAddress(raw, searchEngine);
    updateTab(tabId, (t) => {
      const nextHist = t.history.slice(0, t.histIdx + 1);
      nextHist.push(target);
      return {
        ...t,
        history: nextHist,
        histIdx: nextHist.length - 1,
        address: target === 'opensource://start' ? '' : target === 'opensource://google' ? 'https://www.google.com' : target,
      };
    });
    recordHistory(target);
  };

  const handleNewTab = (url = 'opensource://start') => {
    const next = makeTab(url);
    setTabs((prev) => [...prev, next]);
    setActiveTabId(next.id);
    if (url !== 'opensource://start') recordHistory(url);
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length === 1) {
        const replacement = makeTab('opensource://start');
        setActiveTabId(replacement.id);
        return [replacement];
      }
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const fallback = next[Math.min(idx, next.length - 1)];
        setActiveTabId(fallback.id);
      }
      return next;
    });
  };

  const toggleBookmark = () => {
    if (currentUrl === 'opensource://start' || FIXED_BOOKMARKS.some((b) => b.url === currentUrl)) {
      return;
    }
    if (isBookmarked) {
      persistBookmarks(savedBookmarks.filter((b) => b.url !== currentUrl));
    } else {
      const label = deriveTitle(currentUrl).slice(0, 22);
      persistBookmarks([...savedBookmarks, { label, url: currentUrl }]);
    }
  };

  // Handle external launch URLs (e.g. opening an HTML file from Files)
  useEffect(() => {
    if (launchData?.url && launchData.url !== currentUrl) {
      navigate(launchData.url);
    }
  }, [launchData?._seq, launchData?.url]);

  // Keep OS window title synced with active tab
  useEffect(() => {
    updateWindowTitle(windowId, `${deriveTitle(currentUrl)} — Browser`);
  }, [currentUrl, updateWindowTitle, windowId]);

  // Keep inline Google/search input synced when switching search pages
  useEffect(() => {
    if (currentUrl.startsWith('opensource://search?')) {
      const { query } = parseSearchParams(currentUrl, 'google');
      setGoogleInput(query);
    }
  }, [currentUrl]);

  // Live Google or Wikipedia search for opensource://search?...
  useEffect(() => {
    if (!currentUrl.startsWith('opensource://search?')) return;
    const { query, engine } = parseSearchParams(currentUrl, 'google');
    if (!query) return;

    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);
    setSearchHits([]);
    setGoogleResult(null);

    if (engine === 'google') {
      fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      })
        .then(async (res) => {
          const data = (await res.json().catch(() => ({}))) as {
            query?: string;
            summary?: string;
            sources?: GoogleSource[];
            suggestions?: string[];
            error?: string;
          };
          if (!res.ok) {
            throw new Error(data.error || 'Could not reach Google Search right now.');
          }
          return {
            query: data.query || query,
            summary: typeof data.summary === 'string' ? data.summary : '',
            sources: Array.isArray(data.sources)
              ? data.sources.filter((s) => s && typeof s.url === 'string' && isSafeHttpUrl(s.url))
              : [],
            suggestions: Array.isArray(data.suggestions)
              ? data.suggestions.filter((s): s is string => typeof s === 'string').slice(0, 6)
              : [],
          };
        })
        .then((result) => {
          if (!cancelled) setGoogleResult(result);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setSearchError(
              err instanceof Error && err.message
                ? err.message
                : 'Could not reach Google Search right now. You can open google.com directly or try Wikipedia.',
            );
          }
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    } else {
      fetch(
        `https://en.wikipedia.org/w/api.php?origin=*&action=query&list=search&srlimit=10&format=json&srsearch=${encodeURIComponent(query)}`,
      )
        .then((res) => {
          if (!res.ok) throw new Error(`Search failed (${res.status})`);
          return res.json();
        })
        .then((data) => {
          if (cancelled) return;
          const rows = (data?.query?.search ?? []) as Array<{
            pageid: number;
            title: string;
            snippet: string;
          }>;
          setSearchHits(
            rows.map((r) => ({
              pageid: r.pageid,
              title: r.title,
              snippet: stripHtmlTags(r.snippet || ''),
            })),
          );
        })
        .catch(() => {
          if (!cancelled) {
            setSearchError('Could not reach live search right now. Check your connection or open the query externally.');
          }
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [currentUrl, activeTab.reloadKey]);

  // Live Wikipedia article summary reader for opensource://wiki/...
  useEffect(() => {
    if (!currentUrl.startsWith('opensource://wiki/')) return;
    const slug = currentUrl.slice('opensource://wiki/'.length);
    if (!slug) return;

    let cancelled = false;
    setWikiLoading(true);
    setWikiError(null);
    setWikiSummary(null);

    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Article unavailable (${res.status})`);
        return res.json();
      })
      .then((data: WikiSummary) => {
        if (!cancelled) setWikiSummary(data);
      })
      .catch(() => {
        if (!cancelled) {
          setWikiError('Could not load this article. You can open the full page in a new browser tab.');
        }
      })
      .finally(() => {
        if (!cancelled) setWikiLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUrl, activeTab.reloadKey]);

  const renderBody = () => {
    if (currentUrl === 'opensource://start') {
      return (
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
          <div className="space-y-2 text-center sm:text-left">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              {OS_INFO.name} Browser
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Search with Google, visit any website, or preview local HTML files in your OS.
            </p>
          </div>

          <div className="space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!startQuery.trim()) return;
                const q = startQuery;
                setStartQuery('');
                navigate(q);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={startQuery}
                  onChange={(e) => setStartQuery(e.target.value)}
                  placeholder={
                    searchEngine === 'google'
                      ? 'Search Google or enter website URL...'
                      : 'Search Wikipedia or enter website URL...'
                  }
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/12 text-sm outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-4 rounded-xl bg-[var(--os-accent)] text-white text-sm font-medium hover:opacity-90 active:scale-[0.98] transition shrink-0"
              >
                {searchEngine === 'google' ? 'Search' : 'Go'}
              </button>
            </form>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Search with:</span>
              <button
                type="button"
                onClick={() => chooseEngine('google')}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  searchEngine === 'google'
                    ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                    : 'hover:bg-slate-200/70 dark:hover:bg-white/8'
                }`}
              >
                Google
              </button>
              <button
                type="button"
                onClick={() => chooseEngine('wikipedia')}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  searchEngine === 'wikipedia'
                    ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                    : 'hover:bg-slate-200/70 dark:hover:bg-white/8'
                }`}
              >
                Wikipedia
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {QUICK_SITES.map((site) => (
              <button
                key={site.url}
                type="button"
                onClick={() => navigate(site.url)}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/4 hover:bg-slate-100 dark:hover:bg-white/8 text-left space-y-1.5 transition-colors"
              >
                <div className="h-8 w-8 rounded-lg bg-[var(--os-accent-soft)] text-[var(--os-accent)] inline-flex items-center justify-center">
                  {site.url === 'opensource://google' ? (
                    <GoogleBadgeIcon />
                  ) : site.url.startsWith('file://') ? (
                    <FileCode2 size={16} />
                  ) : site.url.startsWith('opensource://') ? (
                    <BookOpen size={16} />
                  ) : (
                    <Globe size={16} />
                  )}
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {site.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {site.subtitle}
                </div>
              </button>
            ))}
          </div>

          {browsingHistory.length > 0 && (
            <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/8">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Clock size={12} />
                  Recently visited
                </span>
                <button
                  type="button"
                  onClick={() => navigate('opensource://history')}
                  className="text-xs text-[var(--os-accent)] hover:underline"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/6">
                {browsingHistory.slice(0, 4).map((h) => (
                  <button
                    key={`${h.url}-${h.visitedAt}`}
                    type="button"
                    onClick={() => navigate(h.url)}
                    className="w-full py-2 flex items-center justify-between gap-3 text-left hover:text-[var(--os-accent)] transition-colors"
                  >
                    <span className="text-xs font-medium truncate">{h.title}</span>
                    <span className="text-[11px] font-mono text-slate-400 truncate max-w-[180px]">
                      {h.url}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      );
    }

    if (currentUrl === 'opensource://google') {
      const quickGoogleLinks = [
        { label: 'Images', href: 'https://images.google.com' },
        { label: 'News', href: 'https://news.google.com' },
        { label: 'Maps', href: 'https://maps.google.com' },
        { label: 'YouTube', href: 'https://www.youtube.com' },
      ];
      return (
        <div className="min-h-full flex flex-col items-center justify-center px-4 sm:px-6 py-12">
          <div className="w-full max-w-xl flex flex-col items-center gap-7">
            <GoogleWordmark size="lg" />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = googleInput.trim();
                if (!q) return;
                chooseEngine('google');
                navigate(buildSearchUrl(q, 'google'));
              }}
              className="w-full space-y-4"
            >
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={googleInput}
                  onChange={(e) => setGoogleInput(e.target.value)}
                  placeholder="Search Google..."
                  aria-label="Search Google"
                  className="w-full h-12 pl-11 pr-4 rounded-full bg-white dark:bg-[#1a1f27] border border-slate-300 dark:border-white/15 text-sm shadow-sm outline-none focus:ring-2 focus:ring-[#4285F4]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/14 text-slate-800 dark:text-slate-100 transition-colors"
                >
                  Google Search
                </button>
                <a
                  href="https://www.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/14 text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 transition-colors"
                >
                  Open google.com
                  <ExternalLink size={12} />
                </a>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
              {quickGoogleLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  {link.label}
                  <ExternalLink size={10} />
                </a>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (currentUrl.startsWith('opensource://search?')) {
      const { query, engine } = parseSearchParams(currentUrl, 'google');
      const externalGoogleUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
      const summaryParagraphs = googleResult ? cleanPlainSummary(googleResult.summary) : [];

      return (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-5 selectable">
          {/* Search header */}
          <div className="space-y-3 pb-3 border-b border-slate-200 dark:border-white/8">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = googleInput.trim();
                if (!q) return;
                navigate(buildSearchUrl(q, engine));
              }}
              className="flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <button
                type="button"
                onClick={() => navigate('opensource://google')}
                className="self-start sm:self-auto shrink-0"
                title="Google Home"
              >
                <GoogleWordmark size="sm" />
              </button>
              <div className="relative flex-1 min-w-0">
                <Search
                  size={14}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={googleInput}
                  onChange={(e) => setGoogleInput(e.target.value)}
                  placeholder="Search Google..."
                  aria-label="Search query"
                  className="w-full h-10 pl-9 pr-4 rounded-full bg-slate-100 dark:bg-[#1a1f27] border border-slate-200 dark:border-white/12 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#4285F4]"
                />
              </div>
              <button
                type="submit"
                className="h-10 px-4 rounded-full bg-[#4285F4] text-white text-xs font-medium hover:opacity-90 shrink-0"
              >
                Search
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    chooseEngine('google');
                    navigate(buildSearchUrl(query, 'google'));
                  }}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    engine === 'google'
                      ? 'bg-[#4285F4]/12 text-[#4285F4]'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/6'
                  }`}
                >
                  Google
                </button>
                <button
                  type="button"
                  onClick={() => {
                    chooseEngine('wikipedia');
                    navigate(buildSearchUrl(query, 'wikipedia'));
                  }}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    engine === 'wikipedia'
                      ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/6'
                  }`}
                >
                  Wikipedia
                </button>
              </div>

              <a
                href={externalGoogleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8 inline-flex items-center gap-1.5 shrink-0"
              >
                <span>Open on google.com</span>
                <ExternalLink size={11} />
              </a>
            </div>
          </div>

          {searchLoading ? (
            <div className="space-y-4 py-3">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/8 space-y-2 animate-pulse">
                <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-white/10" />
                <div className="h-3 w-full rounded bg-slate-100 dark:bg-white/6" />
                <div className="h-3 w-5/6 rounded bg-slate-100 dark:bg-white/6" />
              </div>
              {[1, 2, 3].map((n) => (
                <div key={n} className="space-y-1.5 animate-pulse">
                  <div className="h-3 w-36 rounded bg-slate-100 dark:bg-white/6" />
                  <div className="h-4 w-56 rounded bg-slate-200 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : searchError ? (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 space-y-3">
              <p>{searchError}</p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={externalGoogleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4285F4] text-white font-medium"
                >
                  Open on Google <ExternalLink size={11} />
                </a>
                {engine === 'google' && (
                  <button
                    type="button"
                    onClick={() => {
                      chooseEngine('wikipedia');
                      navigate(buildSearchUrl(query, 'wikipedia'));
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-900 dark:text-white font-medium"
                  >
                    Try Wikipedia
                  </button>
                )}
              </div>
            </div>
          ) : engine === 'google' ? (
            <div className="space-y-6">
              {summaryParagraphs.length > 0 && (
                <section className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] space-y-2.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Summary
                  </div>
                  <div className="space-y-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {summaryParagraphs.map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                  </div>
                </section>
              )}

              {googleResult && googleResult.sources.length > 0 ? (
                <section className="space-y-4">
                  {googleResult.sources.map((source) => (
                    <div
                      key={source.url}
                      className="space-y-1 pb-3.5 border-b border-slate-100 dark:border-white/6 last:border-b-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {source.domain}
                          {source.publishedAt ? ` · ${source.publishedAt}` : ''}
                        </span>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-white inline-flex items-center gap-1 shrink-0"
                          title="Open in new tab"
                        >
                          New tab <ExternalLink size={10} />
                        </a>
                      </div>
                      {source.openExternal ? (
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm sm:text-base font-medium text-[#1a0dab] dark:text-[#8ab4f8] hover:underline text-left inline-flex items-center gap-1.5"
                        >
                          <span>{source.title}</span>
                          <ExternalLink size={12} className="shrink-0 opacity-65" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate(source.internalUrl || source.url)}
                          className="text-sm sm:text-base font-medium text-[#1a0dab] dark:text-[#8ab4f8] hover:underline text-left block"
                        >
                          {source.title}
                        </button>
                      )}
                      {source.snippet && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                          {source.snippet}
                        </p>
                      )}
                      {!source.openExternal && (
                        <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 truncate">
                          {source.url}
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              ) : summaryParagraphs.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No results found for &ldquo;{query}&rdquo;.
                  </p>
                  <a
                    href={externalGoogleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[#4285F4] text-white"
                  >
                    Search on google.com <ExternalLink size={12} />
                  </a>
                </div>
              ) : null}

              {googleResult && googleResult.suggestions.length > 0 && (
                <section className="pt-3 border-t border-slate-200 dark:border-white/8 space-y-2.5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Related searches
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {googleResult.suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => navigate(buildSearchUrl(suggestion, 'google'))}
                        className="px-3 py-1.5 rounded-full text-xs bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Search size={11} className="text-slate-400" />
                        <span>{suggestion}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : searchHits.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No instant Wikipedia results found for &ldquo;{query}&rdquo;.
              </p>
              <a
                href={externalGoogleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#4285F4] text-white"
              >
                Search on Google <ExternalLink size={12} />
              </a>
            </div>
          ) : (
            <div className="space-y-4">
              {searchHits.map((hit) => {
                const slug = encodeURIComponent(hit.title.replace(/\s+/g, '_'));
                return (
                  <div
                    key={hit.pageid}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-white/[0.03] space-y-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`opensource://wiki/${slug}`)}
                      className="text-sm font-semibold text-[var(--os-accent)] hover:underline text-left"
                    >
                      {hit.title}
                    </button>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {hit.snippet}...
                    </p>
                    <div className="flex items-center gap-3 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => navigate(`opensource://wiki/${slug}`)}
                        className="hover:text-slate-900 dark:hover:text-white"
                      >
                        Read summary
                      </button>
                      <span aria-hidden="true">·</span>
                      <a
                        href={`https://en.wikipedia.org/wiki/${slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        Full article <ExternalLink size={10} />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (currentUrl.startsWith('opensource://wiki/')) {
      const slug = currentUrl.slice('opensource://wiki/'.length);
      const externalWiki =
        wikiSummary?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${slug}`;
      return (
        <article className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-5 selectable">
          {wikiLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-7 w-64 rounded bg-slate-200 dark:bg-white/10" />
              <div className="h-4 w-40 rounded bg-slate-100 dark:bg-white/5" />
              <div className="h-24 w-full rounded bg-slate-100 dark:bg-white/5" />
            </div>
          ) : wikiError || !wikiSummary ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {wikiError || 'Article not found.'}
              </p>
              <a
                href={externalWiki}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white"
              >
                Open Wikipedia <ExternalLink size={12} />
              </a>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 dark:border-white/8 pb-4">
                <div className="space-y-1">
                  <h1 className="text-2xl font-semibold tracking-tight">{wikiSummary.title}</h1>
                  {wikiSummary.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {wikiSummary.description}
                    </p>
                  )}
                </div>
                {wikiSummary.thumbnail?.source && (
                  <img
                    src={wikiSummary.thumbnail.source}
                    alt={wikiSummary.title}
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
                  />
                )}
              </div>

              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                {wikiSummary.extract || 'No summary available.'}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate(`https://en.m.wikipedia.org/wiki/${slug}`)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90"
                >
                  Open Live Page
                </button>
                <a
                  href={externalWiki}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/14 inline-flex items-center gap-1.5"
                >
                  Open in new browser tab <ExternalLink size={12} />
                </a>
              </div>
            </>
          )}
        </article>
      );
    }

    if (currentUrl === 'opensource://history') {
      return (
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History size={18} className="text-[var(--os-accent)]" />
              <h1 className="text-lg font-semibold">Browsing History</h1>
            </div>
            {browsingHistory.length > 0 && (
              <button
                type="button"
                onClick={clearHistory}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                Clear history
              </button>
            )}
          </div>

          {browsingHistory.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
              No visited pages yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/8 border-y border-slate-200 dark:border-white/8">
              {browsingHistory.map((h) => (
                <button
                  key={`${h.url}-${h.visitedAt}`}
                  type="button"
                  onClick={() => navigate(h.url)}
                  className="w-full py-2.5 px-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/4 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{h.title}</div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">{h.url}</div>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {new Date(h.visitedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (currentUrl === 'opensource://docs') {
      return (
        <article className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6 text-sm leading-relaxed selectable">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Open Source OS User Guide</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1">
              {OS_INFO.version} · Kernel {OS_INFO.kernel}
            </p>
          </div>
          <section className="space-y-2">
            <h2 className="text-base font-semibold">Keyboard Shortcuts</h2>
            <div className="divide-y divide-slate-200 dark:divide-white/8 border-y border-slate-200 dark:border-white/8">
              {[
                ['Ctrl + Alt + T', 'Open a new Terminal window'],
                ['Ctrl + K', 'Open Activities search overlay'],
                ['Alt + F4', 'Close the active window'],
                ['Ctrl + S', 'Save file inside Text Editor / Code Studio'],
                ['Tab', 'Autocomplete commands and paths in Terminal'],
              ].map(([k, desc]) => (
                <div key={k} className="py-2 flex items-center justify-between gap-4">
                  <span className="font-mono text-xs text-[var(--os-accent)]">{k}</span>
                  <span className="text-slate-600 dark:text-slate-300 text-right">{desc}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold">Live Filesystem Sync</h2>
            <p className="text-slate-600 dark:text-slate-300">
              All files in <code className="font-mono text-xs">{HOME_DIR}</code> persist in your browser.
              Create an HTML file in Terminal or edit{' '}
              <code className="font-mono text-xs">~/Projects/index.html</code> in Text Editor, then
              open it here using{' '}
              <code className="font-mono text-xs">file://{HOME_DIR}/Projects/index.html</code>.
            </p>
          </section>
        </article>
      );
    }

    if (currentUrl === 'opensource://notes') {
      const notes = vfs[`${HOME_DIR}/Downloads/changelog.txt`]?.content ?? '';
      return (
        <article className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-4 selectable">
          <div className="flex items-center gap-2">
            <Compass size={18} className="text-[var(--os-accent)]" />
            <h1 className="text-2xl font-semibold tracking-tight">Release Notes</h1>
          </div>
          <pre className="p-4 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {notes}
          </pre>
        </article>
      );
    }

    if (currentUrl.startsWith('file://')) {
      const p = normalizePath(currentUrl.slice(7), HOME_DIR);
      const node = vfs[p];
      if (!node || node.type !== 'file') {
        return (
          <div className="p-10 text-center space-y-2">
            <h2 className="text-lg font-semibold">File not found</h2>
            <p className="text-xs font-mono text-slate-500">{p}</p>
            <button
              type="button"
              onClick={() => openApp('files', { path: `${HOME_DIR}/Projects` })}
              className="mt-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white"
            >
              Browse Projects
            </button>
          </div>
        );
      }
      if (node.name.toLowerCase().endsWith('.html') || node.name.toLowerCase().endsWith('.htm')) {
        return (
          <iframe
            key={`${p}-${activeTab.reloadKey}`}
            title={node.name}
            srcDoc={node.content ?? ''}
            sandbox="allow-scripts"
            className="w-full h-full border-0 bg-white"
          />
        );
      }
      return (
        <pre className="p-5 font-mono text-xs leading-relaxed whitespace-pre-wrap selectable">
          {node.content ?? ''}
        </pre>
      );
    }

    // Live external website iframe
    if (isSafeHttpUrl(currentUrl)) {
      return (
        <div className="w-full h-full flex flex-col">
          <div className="px-3 py-1.5 bg-slate-100 dark:bg-[#141920] border-b border-slate-200 dark:border-white/8 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            <span className="truncate">
              If this site looks blank, it blocks embedded views.
            </span>
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--os-accent)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Open in new tab
              <ExternalLink size={11} />
            </a>
          </div>
          <iframe
            key={`${currentUrl}-${activeTab.reloadKey}`}
            title={deriveTitle(currentUrl)}
            src={currentUrl}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            referrerPolicy="no-referrer"
            className="flex-1 w-full border-0 bg-white"
          />
        </div>
      );
    }

    return (
      <div className="max-w-lg mx-auto px-6 py-16 text-center space-y-4">
        <h2 className="text-lg font-semibold">Unsupported Address</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Enter a website URL (like <span className="font-mono text-xs">example.com</span>), a
          search phrase, or a local file path.
        </p>
        <button
          type="button"
          onClick={() => navigate('opensource://start')}
          className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--os-accent)] text-white"
        >
          Back to Start Page
        </button>
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100">
      {/* Tab Strip */}
      <div className="h-9 px-2 pt-1 bg-slate-200/75 dark:bg-[#0d1117] border-b border-slate-300/60 dark:border-white/8 flex items-center gap-1 shrink-0 overflow-x-auto overflow-y-hidden no-scrollbar">
        {tabs.map((tab) => {
          const tabUrl = tab.history[tab.histIdx];
          const active = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`group h-8 max-w-[180px] min-w-[96px] flex-1 sm:flex-none px-2.5 rounded-t-lg flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors shrink-0 ${
                active
                  ? 'bg-slate-50 dark:bg-[#161b22] text-slate-900 dark:text-white font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-white/6'
              }`}
            >
              <span className="truncate">{deriveTitle(tabUrl)}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(tab.id);
                }}
                className="h-4 w-4 rounded inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/15 shrink-0"
                aria-label="Close tab"
              >
                <X size={11} />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => handleNewTab('opensource://start')}
          className="h-7 w-7 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/10 shrink-0"
          title="New tab"
          aria-label="New tab"
        >
          <Plus size={14} />
        </button>
      </div>

      {/* Address Toolbar */}
      <div className="h-12 sm:h-11 px-2 sm:px-3 border-b border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#161b22] flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (activeTab.histIdx > 0) {
                updateTab(activeTab.id, (t) => {
                  const nextIdx = t.histIdx - 1;
                  const nextUrl = t.history[nextIdx];
                  return {
                    ...t,
                    histIdx: nextIdx,
                    address:
                      nextUrl === 'opensource://start'
                        ? ''
                        : nextUrl === 'opensource://google'
                          ? 'https://www.google.com'
                          : nextUrl,
                  };
                });
              }
            }}
            disabled={activeTab.histIdx === 0}
            className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-35"
            aria-label="Back"
          >
            <ArrowLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeTab.histIdx < activeTab.history.length - 1) {
                updateTab(activeTab.id, (t) => {
                  const nextIdx = t.histIdx + 1;
                  const nextUrl = t.history[nextIdx];
                  return {
                    ...t,
                    histIdx: nextIdx,
                    address:
                      nextUrl === 'opensource://start'
                        ? ''
                        : nextUrl === 'opensource://google'
                          ? 'https://www.google.com'
                          : nextUrl,
                  };
                });
              }
            }}
            disabled={activeTab.histIdx >= activeTab.history.length - 1}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-35"
            aria-label="Forward"
          >
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            onClick={() =>
              updateTab(activeTab.id, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }))
            }
            className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
            aria-label="Reload"
          >
            <RotateCw size={13} />
          </button>
          <button
            type="button"
            onClick={() => navigate('opensource://start')}
            className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
            aria-label="Home"
          >
            <Home size={13} />
          </button>
        </div>

        <form
          className="flex-1 min-w-0 relative"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(activeTab.address);
          }}
        >
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            {currentUrl.startsWith('https://') || currentUrl === 'opensource://google' ? (
              <Lock size={12} className="text-emerald-500" />
            ) : (
              <Search size={12} />
            )}
          </span>
          <input
            type="text"
            value={activeTab.address}
            onChange={(e) =>
              updateTab(activeTab.id, (t) => ({ ...t, address: e.target.value }))
            }
            placeholder={
              searchEngine === 'google'
                ? 'Search Google or enter URL...'
                : 'Search Wikipedia or enter URL...'
            }
            aria-label="Address bar"
            className="w-full h-8 sm:h-7 pl-7 pr-8 rounded-md bg-white dark:bg-[#0d1116] border border-slate-200 dark:border-white/10 text-xs font-mono outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
          />
          {currentUrl !== 'opensource://start' &&
            !FIXED_BOOKMARKS.some((b) => b.url === currentUrl) && (
              <button
                type="button"
                onClick={toggleBookmark}
                title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 inline-flex items-center justify-center rounded ${
                  isBookmarked ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                }`}
              >
                <Star size={13} fill={isBookmarked ? 'currentColor' : 'none'} />
              </button>
            )}
        </form>
      </div>

      {/* Bookmarks */}
      <div className="h-8 px-3 border-b border-slate-200 dark:border-white/8 bg-slate-50/70 dark:bg-[#14181f] flex items-center gap-1 shrink-0 overflow-x-auto overflow-y-hidden no-scrollbar">
        {allBookmarks.map((b) => (
          <div key={b.url} className="inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={() => navigate(b.url)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                currentUrl === b.url
                  ? 'bg-slate-200 dark:bg-white/12 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/8'
              }`}
            >
              {b.label}
            </button>
            {!b.fixed && (
              <button
                type="button"
                onClick={() => persistBookmarks(savedBookmarks.filter((item) => item.url !== b.url))}
                className="p-0.5 text-slate-400 hover:text-rose-500"
                title={`Remove ${b.label}`}
                aria-label={`Remove bookmark ${b.label}`}
              >
                <X size={10} />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Viewport */}
      <div className="flex-1 min-h-0 overflow-y-auto os-scroll">
        {renderBody()}
      </div>
    </div>
  );
}
