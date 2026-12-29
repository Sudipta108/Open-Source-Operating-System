import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Short cooldown if the Gemini API returns 429 quota exceeded so searches stay fast
let geminiCooldownUntil = 0;

interface SearchSource {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  publishedAt?: string;
  internalUrl?: string;
  openExternal?: boolean;
}

interface CitationAnnotation {
  type?: string;
  url?: string;
  title?: string;
}

interface OutputBlock {
  type?: string;
  annotations?: CitationAnnotation[];
}

interface InteractionStep {
  type?: string;
  content?: OutputBlock[];
}

function toSafeHttpUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#039;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function stripTags(input: string): string {
  return decodeXmlEntities(input)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? match[1] : '';
}

function formatPubDate(raw: string): string | undefined {
  const d = new Date(raw.trim());
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

async function fetchGoogleSuggestions(query: string): Promise<string[]> {
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenSourceOS/1.0)' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
    return data[1]
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== query.toLowerCase())
      .slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchGoogleNewsResults(query: string): Promise<SearchSource[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenSourceOS/1.0)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const out: SearchSource[] = [];
    const seen = new Set<string>();

    for (const item of items) {
      const rawLink = decodeXmlEntities(extractTag(item, 'link')).trim();
      const safeUrl = toSafeHttpUrl(rawLink);
      if (!safeUrl || seen.has(safeUrl)) continue;
      seen.add(safeUrl);

      let title = stripTags(extractTag(item, 'title'));
      const sourceMatch = item.match(/<source(?:\s+url="([^"]*)")?[^>]*>([\s\S]*?)<\/source>/i);
      const sourceName = sourceMatch ? stripTags(sourceMatch[2]) : '';
      const sourceUrl = sourceMatch?.[1] ? toSafeHttpUrl(decodeXmlEntities(sourceMatch[1])) : null;
      if (sourceName && title.endsWith(` - ${sourceName}`)) {
        title = title.slice(0, -(sourceName.length + 3)).trim();
      }
      if (!title) continue;

      const domain = sourceUrl ? extractDomain(sourceUrl) : sourceName || 'news.google.com';
      const publishedAt = formatPubDate(extractTag(item, 'pubDate'));

      out.push({
        title,
        url: safeUrl,
        domain: sourceName ? `${sourceName} · ${domain}` : domain,
        publishedAt,
        openExternal: true,
      });
      if (out.length >= 6) break;
    }

    return out;
  } catch {
    return [];
  }
}

async function fetchDuckDuckGoAnswer(
  query: string,
): Promise<{ summary: string; source?: SearchSource }> {
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenSourceOS/1.0)' },
    });
    if (!res.ok) return { summary: '' };
    const data = (await res.json()) as {
      Answer?: string;
      AbstractText?: string;
      AbstractURL?: string;
      AbstractSource?: string;
      Heading?: string;
    };
    const answer = typeof data.Answer === 'string' ? stripTags(data.Answer) : '';
    const abstract = typeof data.AbstractText === 'string' ? stripTags(data.AbstractText) : '';
    const summary = answer || abstract;
    const safeUrl =
      typeof data.AbstractURL === 'string' ? toSafeHttpUrl(data.AbstractURL) : null;

    if (safeUrl && summary) {
      return {
        summary,
        source: {
          title: (typeof data.Heading === 'string' && data.Heading.trim()) || extractDomain(safeUrl),
          url: safeUrl,
          domain: (typeof data.AbstractSource === 'string' && data.AbstractSource.trim()) || extractDomain(safeUrl),
          snippet: abstract || answer,
          openExternal: true,
        },
      };
    }
    return { summary };
  } catch {
    return { summary: '' };
  }
}

async function fetchWikipediaResults(query: string): Promise<SearchSource[]> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&srsearch=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: { 'User-Agent': 'OpenSourceOS/1.0 (browser-search)' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    const rows = data.query?.search ?? [];
    const out: SearchSource[] = [];
    for (const row of rows) {
      const title = typeof row.title === 'string' ? row.title.trim() : '';
      if (!title) continue;
      const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
      out.push({
        title,
        url: `https://en.wikipedia.org/wiki/${slug}`,
        domain: 'en.wikipedia.org',
        snippet: typeof row.snippet === 'string' ? stripTags(row.snippet) : undefined,
        internalUrl: `opensource://wiki/${slug}`,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function tryGeminiGroundedSearch(
  query: string,
): Promise<{ summary: string; sources: SearchSource[] } | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || Date.now() < geminiCooldownUntil) {
    return null;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 3500 },
    });

    const interactionPromise = ai.interactions.create({
      model: 'gemini-helium',
      input: query,
      system_instruction:
        'You are a web search engine result summarizer. Provide a concise, clear, factual summary answering the user query in 1-3 short plain-text paragraphs based on Google Search results. Do not use Markdown headings or HTML.',
      tools: [{ type: 'google_search' }],
      store: false,
    });

    interactionPromise.catch((err: unknown) => {
      const status =
        (err as { status?: number; cause?: { statusCode?: number } })?.status ??
        (err as { cause?: { statusCode?: number } })?.cause?.statusCode;
      if (status === 429) {
        geminiCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
    });

    const interaction = await Promise.race([
      interactionPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('search_timeout')), 3500),
      ),
    ]);

    const summary = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
    const seen = new Set<string>();
    const sources: SearchSource[] = [];
    const steps = Array.isArray((interaction as { steps?: unknown }).steps)
      ? (interaction as { steps: InteractionStep[] }).steps
      : [];

    for (const step of steps) {
      if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
      for (const block of step.content) {
        if (block?.type !== 'text' || !Array.isArray(block.annotations)) continue;
        for (const ann of block.annotations) {
          if (ann?.type !== 'url_citation' || typeof ann.url !== 'string') continue;
          const safeUrl = toSafeHttpUrl(ann.url);
          if (!safeUrl || seen.has(safeUrl)) continue;
          seen.add(safeUrl);
          const domain = extractDomain(safeUrl);
          const title =
            typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : domain;
          sources.push({ title, url: safeUrl, domain });
          if (sources.length >= 10) break;
        }
        if (sources.length >= 10) break;
      }
      if (sources.length >= 10) break;
    }

    if (!summary && sources.length === 0) return null;
    return { summary, sources };
  } catch (err: unknown) {
    const status =
      (err as { status?: number; cause?: { statusCode?: number } })?.status ??
      (err as { cause?: { statusCode?: number } })?.cause?.statusCode;
    if (status === 429) {
      geminiCooldownUntil = Date.now() + 5 * 60 * 1000;
    } else if (err instanceof Error && err.message === 'search_timeout') {
      geminiCooldownUntil = Math.max(geminiCooldownUntil, Date.now() + 2 * 60 * 1000);
    }
    return null;
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/suggest', async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery || rawQuery.length > 200) {
      res.json({ suggestions: [] });
      return;
    }
    const suggestions = await fetchGoogleSuggestions(rawQuery);
    res.json({ suggestions });
  });

  app.post('/api/search', async (req, res) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Please enter a search query.' });
      return;
    }
    if (rawQuery.length > 300) {
      res.status(400).json({ error: 'Search query must be 300 characters or fewer.' });
      return;
    }

    // Run live Google/web sources in parallel with Gemini grounding so fallback is instant
    const [grounded, ddg, wiki, news, suggestions] = await Promise.all([
      tryGeminiGroundedSearch(rawQuery),
      fetchDuckDuckGoAnswer(rawQuery),
      fetchWikipediaResults(rawQuery),
      fetchGoogleNewsResults(rawQuery),
      fetchGoogleSuggestions(rawQuery),
    ]);

    if (grounded) {
      res.json({
        query: rawQuery,
        summary: grounded.summary,
        sources: grounded.sources,
        suggestions,
        provider: 'google-grounded',
      });
      return;
    }

    const seen = new Set<string>();
    const combined: SearchSource[] = [];
    const pushUnique = (item: SearchSource) => {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        combined.push(item);
      }
    };

    if (ddg.source) pushUnique(ddg.source);
    for (const item of wiki) pushUnique(item);
    for (const item of news) pushUnique(item);

    if (!ddg.summary && combined.length === 0) {
      res.status(502).json({
        error: 'Could not reach live search right now. You can open google.com directly or try Wikipedia.',
      });
      return;
    }

    res.json({
      query: rawQuery,
      summary: ddg.summary,
      sources: combined.slice(0, 12),
      suggestions,
      provider: 'live-web',
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
