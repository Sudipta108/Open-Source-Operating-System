import { useEffect, useState } from 'react';
import { Delete } from 'lucide-react';

export function CalculatorApp() {
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState('0');
  const [history, setHistory] = useState<string[]>([]);

  const evaluate = (raw: string) => {
    const cleaned = raw.replace(/×/g, '*').replace(/÷/g, '/').replace(/[^0-9+\-*/().%\s]/g, '');
    if (!cleaned.trim()) return;
    try {
      const fn = new Function(`"use strict"; return (${cleaned});`);
      const val = fn();
      if (typeof val === 'number' && Number.isFinite(val)) {
        const formatted = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(8)));
        setResult(formatted);
        setHistory((prev) => [`${raw} = ${formatted}`, ...prev].slice(0, 6));
        setExpr(formatted);
      } else {
        setResult('Error');
      }
    } catch {
      setResult('Error');
    }
  };

  const press = (key: string) => {
    if (key === 'C') {
      setExpr('');
      setResult('0');
      return;
    }
    if (key === 'DEL') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '=') {
      evaluate(expr);
      return;
    }
    setExpr((prev) => (prev === '0' && /[0-9]/.test(key) ? key : prev + key));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') {
        return;
      }
      if (/^[0-9+\-*/().%]$/.test(e.key)) {
        setExpr((prev) => prev + e.key);
      } else if (e.key === 'Enter') {
        evaluate(expr);
      } else if (e.key === 'Backspace') {
        setExpr((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        setExpr('');
        setResult('0');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expr]);

  const keys = [
    ['C', '(', ')', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '-'],
    ['1', '2', '3', '+'],
    ['0', '.', 'DEL', '='],
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-[#11151a] text-slate-900 dark:text-slate-100 p-3 gap-3">
      {/* Display */}
      <div className="rounded-xl bg-white dark:bg-[#181d25] border border-slate-200 dark:border-white/8 p-4 flex flex-col justify-between min-h-[112px]">
        <div className="text-[11px] font-mono text-slate-400 text-right truncate min-h-[16px]">
          {history[0] ?? ''}
        </div>
        <div className="text-right space-y-0.5 mt-2">
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate min-h-[18px]">
            {expr || '\u00A0'}
          </div>
          <div className="text-3xl font-semibold font-mono tabular-nums truncate">{result}</div>
        </div>
      </div>

      {/* Keypad */}
      <div className="flex-1 grid grid-rows-5 gap-2">
        {keys.map((row, rIdx) => (
          <div key={rIdx} className="grid grid-cols-4 gap-2">
            {row.map((k) => {
              const isEquals = k === '=';
              const isOp = ['÷', '×', '-', '+', '(', ')'].includes(k);
              const isClear = k === 'C';
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => press(k)}
                  className={`rounded-xl font-medium text-base inline-flex items-center justify-center transition-colors active:scale-95 ${
                    isEquals
                      ? 'bg-[var(--os-accent)] text-white hover:opacity-90'
                      : isClear
                        ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                        : isOp
                          ? 'bg-slate-200/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-slate-300/80 dark:hover:bg-white/15'
                          : 'bg-white dark:bg-[#1a2029] border border-slate-200/70 dark:border-white/6 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  {k === 'DEL' ? <Delete size={17} /> : k}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
