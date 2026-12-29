import React, { useEffect, useRef, useState } from 'react';
import { STORAGE_KEYS } from '../os/constants';
import { useOs } from '../os/OsContext';
import {
  autocompleteInput,
  continueInteractiveC,
  executeCommandLine,
  type PendingInteractiveC,
  type TermLine,
} from '../os/shell';
import { displayPath, HOME_DIR, normalizePath } from '../os/vfs';

interface TerminalAppProps {
  windowId: string;
  launchData?: Record<string, string>;
}

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.history);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-100) : [];
  } catch {
    return [];
  }
}

export function TerminalApp({ windowId, launchData }: TerminalAppProps) {
  const {
    vfs,
    setVfs,
    settings,
    updateSettings,
    windows,
    bootTime,
    openApp,
    closeWindow,
    setPowerState,
    updateWindowTitle,
  } = useOs();

  const initialCwd = launchData?.cwd ? normalizePath(launchData.cwd, HOME_DIR) : HOME_DIR;

  const [cwd, setCwd] = useState(initialCwd);
  const [env, setEnv] = useState<Record<string, string>>({
    USER: settings.username,
    HOME: HOME_DIR,
    SHELL: '/bin/bash',
    PWD: initialCwd,
    TERM: 'xterm-256color',
    LANG: 'en_US.UTF-8',
  });
  const [lines, setLines] = useState<TermLine[]>(() => {
    if (launchData?.greet) {
      return [
        { id: 'w-1', text: 'Open Source OS 26.04 LTS (Glacier) — linux 6.12.11-opensource', tone: 'accent' },
        { id: 'w-2', text: "Type 'help' for Linux commands, or try: cd ~/Projects && gcc main.c -o main && ./main", tone: 'muted' },
        { id: 'w-3', text: '', tone: 'normal' },
      ];
    }
    return [];
  });
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>(() => loadHistory());
  const [histIndex, setHistIndex] = useState<number>(-1);
  const [pendingC, setPendingC] = useState<PendingInteractiveC | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const didAutoRun = useRef(false);

  const promptPrefix = `${settings.username}@${settings.hostname}:${displayPath(cwd)}$`;

  useEffect(() => {
    updateWindowTitle(windowId, `Terminal — ${displayPath(cwd)}`);
  }, [windowId, cwd, updateWindowTitle]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [lines]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const persistHistory = (nextHist: string[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(nextHist.slice(-100)));
    } catch {
      // Ignore quota errors
    }
  };

  const runCommand = (raw: string) => {
    if (pendingC) {
      const echoLine: TermLine = {
        id: `in-${Date.now()}`,
        text: raw,
        tone: 'normal',
      };
      const cont = continueInteractiveC(pendingC, raw);
      setLines((prev) => [...prev, echoLine, ...cont.lines].slice(-500));
      setPendingC(cont.nextPending ?? null);
      return;
    }

    const trimmed = raw.trim();
    const promptLine: TermLine = {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: `${promptPrefix} ${raw}`,
      tone: 'prompt',
    };

    if (!trimmed) {
      setLines((prev) => [...prev, promptLine]);
      return;
    }

    const nextHist = [...history.filter((h) => h !== trimmed), trimmed].slice(-100);
    setHistory(nextHist);
    persistHistory(nextHist);
    setHistIndex(-1);

    const res = executeCommandLine(trimmed, {
      vfs,
      cwd,
      env,
      history: nextHist,
      settings,
      windows,
      bootTime,
    });

    if (res.vfs !== vfs) setVfs(res.vfs);
    if (res.cwd !== cwd) setCwd(res.cwd);
    setEnv(res.env);

    if (res.effects.clear) {
      setLines([]);
    } else {
      setLines((prev) => [...prev, promptLine, ...res.lines].slice(-500));
    }

    if (res.effects.clearHistory) {
      setHistory([]);
      persistHistory([]);
    }
    if (res.effects.pendingC) setPendingC(res.effects.pendingC);
    if (res.effects.updateSettings) updateSettings(res.effects.updateSettings);
    if (res.effects.openApp) openApp(res.effects.openApp.appId, res.effects.openApp.launchData);
    if (res.effects.power) setPowerState(res.effects.power);
    if (res.effects.closeWindowId) closeWindow(res.effects.closeWindowId);
    if (res.effects.exit) closeWindow(windowId);
  };

  // Auto-run command passed from Editor ("Compile & Run")
  useEffect(() => {
    if (launchData?.run && !didAutoRun.current) {
      didAutoRun.current = true;
      runCommand(launchData.run);
    }
  }, [launchData?.run]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = input;
      setInput('');
      runCommand(val);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setLines([]);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (pendingC) {
        setLines((prev) => [
          ...prev,
          { id: `c-${Date.now()}`, text: `${input}^C (process terminated)`, tone: 'muted' },
        ]);
        setPendingC(null);
      } else {
        setLines((prev) => [
          ...prev,
          { id: `c-${Date.now()}`, text: `${promptPrefix} ${input}^C`, tone: 'prompt' },
        ]);
      }
      setInput('');
      return;
    }

    if (pendingC) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const nextIdx = histIndex === -1 ? history.length - 1 : Math.max(0, histIndex - 1);
      setHistIndex(nextIdx);
      setInput(history[nextIdx]);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIndex === -1) return;
      const nextIdx = histIndex + 1;
      if (nextIdx >= history.length) {
        setHistIndex(-1);
        setInput('');
      } else {
        setHistIndex(nextIdx);
        setInput(history[nextIdx]);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const { next, suggestions } = autocompleteInput(input, vfs, cwd);
      if (next !== input) {
        setInput(next);
      } else if (suggestions.length > 1) {
        setLines((prev) => [
          ...prev,
          { id: `pt-${Date.now()}`, text: `${promptPrefix} ${input}`, tone: 'prompt' },
          { id: `sg-${Date.now()}`, text: suggestions.join('   '), tone: 'muted' },
        ]);
      }
    }
  };

  const toneClass = (tone?: TermLine['tone']) => {
    switch (tone) {
      case 'error':
        return 'text-rose-400';
      case 'accent':
        return 'text-sky-400';
      case 'success':
        return 'text-emerald-400';
      case 'muted':
        return 'text-slate-400';
      case 'prompt':
        return 'text-slate-100';
      default:
        return 'text-slate-200';
    }
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[#0f1318] text-slate-200 font-mono cursor-text"
      style={{ fontSize: settings.terminalFontSize }}
      onClick={() => inputRef.current?.focus()}
    >
      <div className="flex-1 overflow-y-auto os-scroll px-4 py-3 leading-relaxed selectable">
        {lines.map((line) => (
          <div key={line.id} className={`whitespace-pre-wrap break-words ${toneClass(line.tone)}`}>
            {line.tone === 'prompt' ? (
              <>
                <span className="text-emerald-400 font-medium">
                  {line.text.split(':')[0]}
                </span>
                <span className="text-slate-400">:</span>
                <span className="text-sky-400 font-medium">
                  {line.text.slice(line.text.indexOf(':') + 1, line.text.indexOf('$'))}
                </span>
                <span className="text-slate-300">
                  {line.text.slice(line.text.indexOf('$'))}
                </span>
              </>
            ) : (
              line.text || '\u00A0'
            )}
          </div>
        ))}

        {/* Active prompt line */}
        <div className="flex items-center gap-1.5 min-w-0">
          {pendingC ? (
            <span className="shrink-0 whitespace-nowrap text-amber-400 font-medium">
              stdin&gt;
            </span>
          ) : (
            <span className="shrink-0 whitespace-nowrap">
              <span className="text-emerald-400 font-medium">
                {settings.username}@{settings.hostname}
              </span>
              <span className="text-slate-400">:</span>
              <span className="text-sky-400 font-medium">{displayPath(cwd)}</span>
              <span className="text-slate-300">$</span>
            </span>
          )}
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder={pendingC ? 'Enter input for program (Ctrl+C to cancel)...' : ''}
            aria-label={pendingC ? 'Program standard input' : 'Terminal command input'}
            className="flex-1 min-w-0 bg-transparent text-slate-100 placeholder:text-slate-600 outline-none caret-sky-400"
          />
        </div>
        <div ref={endRef} />
      </div>

      {/* Android touch accessory key bar */}
      <div className="md:hidden shrink-0 border-t border-white/10 bg-[#151b23] px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {[
          {
            label: 'Tab',
            onTap: () => {
              if (pendingC) return;
              const { next, suggestions } = autocompleteInput(input, vfs, cwd);
              if (next !== input) setInput(next);
              else if (suggestions.length > 1) {
                setLines((prev) => [
                  ...prev,
                  { id: `pt-${Date.now()}`, text: `${promptPrefix} ${input}`, tone: 'prompt' },
                  { id: `sg-${Date.now()}`, text: suggestions.join('   '), tone: 'muted' },
                ]);
              }
              inputRef.current?.focus();
            },
          },
          {
            label: 'Ctrl+C',
            onTap: () => {
              if (pendingC) {
                setLines((prev) => [
                  ...prev,
                  { id: `c-${Date.now()}`, text: `${input}^C (process terminated)`, tone: 'muted' },
                ]);
                setPendingC(null);
              } else {
                setLines((prev) => [
                  ...prev,
                  { id: `c-${Date.now()}`, text: `${promptPrefix} ${input}^C`, tone: 'prompt' },
                ]);
              }
              setInput('');
              inputRef.current?.focus();
            },
          },
          {
            label: 'Ctrl+L',
            onTap: () => {
              setLines([]);
              inputRef.current?.focus();
            },
          },
          {
            label: '↑',
            onTap: () => {
              if (history.length === 0) return;
              const nextIdx = histIndex === -1 ? history.length - 1 : Math.max(0, histIndex - 1);
              setHistIndex(nextIdx);
              setInput(history[nextIdx]);
              inputRef.current?.focus();
            },
          },
          {
            label: '↓',
            onTap: () => {
              if (histIndex === -1) return;
              const nextIdx = histIndex + 1;
              if (nextIdx >= history.length) {
                setHistIndex(-1);
                setInput('');
              } else {
                setHistIndex(nextIdx);
                setInput(history[nextIdx]);
              }
              inputRef.current?.focus();
            },
          },
          ...['/', '-', '~', '|', '&&', '*'].map((sym) => ({
            label: sym,
            onTap: () => {
              setInput((prev) => prev + sym);
              inputRef.current?.focus();
            },
          })),
          {
            label: 'Run',
            onTap: () => {
              const val = input;
              setInput('');
              runCommand(val);
              inputRef.current?.focus();
            },
            accent: true,
          },
        ].map((btn) => (
          <button
            key={btn.label}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              btn.onTap();
            }}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono font-medium whitespace-nowrap shrink-0 active:scale-95 transition ${
              'accent' in btn && btn.accent
                ? 'bg-[var(--os-accent)] text-white'
                : 'bg-white/10 text-slate-200 active:bg-white/20'
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
}
