import { runCSource } from './cRuntime';

export type CodeLang = 'c' | 'cpp' | 'java' | 'python';

export interface RunOutput {
  ok: boolean;
  output: string;
  errors: string[];
  exitCode: number;
  elapsedMs: number;
}

export const LANG_META: Record<
  CodeLang,
  { label: string; ext: string; defaultFile: string; template: string }
> = {
  c: {
    label: 'C',
    ext: '.c',
    defaultFile: 'main.c',
    template: `#include <stdio.h>

int main(void) {
    
    return 0;
}
`,
  },
  cpp: {
    label: 'C++',
    ext: '.cpp',
    defaultFile: 'main.cpp',
    template: `#include <iostream>
using namespace std;

int main() {
    
    return 0;
}
`,
  },
  java: {
    label: 'Java',
    ext: '.java',
    defaultFile: 'Main.java',
    template: `public class Main {
    public static void main(String[] args) {
        
    }
}
`,
  },
  python: {
    label: 'Python',
    ext: '.py',
    defaultFile: 'script.py',
    template: `def main():
    pass

if __name__ == "__main__":
    main()
`,
  },
};

export function detectLangFromName(filename: string): CodeLang {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx') || lower.endsWith('.hpp')) return 'cpp';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.py')) return 'python';
  return 'c';
}

// ---------- C++ -> C Preprocessor Adapter ----------

function splitTopLevel(expr: string, delim: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let depth = 0;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && i + 1 < expr.length) cur += expr[++i];
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && expr.startsWith(delim, i)) {
      parts.push(cur.trim());
      cur = '';
      i += delim.length - 1;
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function guessPrintfSpec(expr: string): string {
  const t = expr.trim();
  if (t.startsWith('"') && t.endsWith('"')) return '%s';
  if (t.startsWith("'") && t.endsWith("'")) return '%c';
  if (/\d+\.\d+/.test(t)) return '%g';
  return '%g';
}

export function transpileBasicCppToC(source: string): string {
  let code = source
    .replace(/^\s*#\s*include\s*<iostream>.*$/gm, '#include <stdio.h>')
    .replace(/^\s*#\s*include\s*<cmath>.*$/gm, '#include <math.h>')
    .replace(/^\s*#\s*include\s*<cstring>.*$/gm, '#include <string.h>')
    .replace(/^\s*#\s*include\s*<cstdlib>.*$/gm, '#include <stdlib.h>')
    .replace(/^\s*#\s*include\s*<string>.*$/gm, '')
    .replace(/^\s*using\s+namespace\s+std\s*;/gm, '')
    .replace(/\bstd::/g, '');

  // Handle simple `string name = "abc";`
  code = code.replace(/\bstring\s+([A-Za-z_]\w*)\s*=/g, 'char $1[256] =');
  code = code.replace(/\bstring\s+([A-Za-z_]\w*)\s*;/g, 'char $1[256];');
  code = code.replace(/\bbool\b/g, 'int');
  code = code.replace(/\bnullptr\b/g, '0');

  // Convert cout << a << b << endl; -> printf(...)
  code = code.replace(/\bcout\s*<<([^;]+);/g, (_, body: string) => {
    const items = splitTopLevel(body, '<<');
    let fmt = '';
    const args: string[] = [];
    for (const item of items) {
      if (item === 'endl') {
        fmt += '\\n';
      } else if (item.startsWith('"') && item.endsWith('"')) {
        fmt += item.slice(1, -1).replace(/%/g, '%%');
      } else if (item.startsWith("'") && item.endsWith("'")) {
        const inner = item.slice(1, -1);
        fmt += inner.replace(/%/g, '%%');
      } else {
        fmt += guessPrintfSpec(item);
        args.push(item);
      }
    }
    return args.length ? `printf("${fmt}", ${args.join(', ')});` : `printf("${fmt}");`;
  });

  // Convert cin >> a >> b; -> scanf(...)
  code = code.replace(/\bcin\s*>>([^;]+);/g, (_, body: string) => {
    const items = splitTopLevel(body, '>>');
    const fmt = items.map(() => '%lf').join(' ');
    const refs = items.map((x) => (x.startsWith('&') ? x : `&${x}`));
    return `scanf("${fmt}", ${refs.join(', ')});`;
  });

  return code;
}

// ---------- Basic Java Runner ----------

function runBasicJava(source: string, stdin: string): RunOutput {
  const t0 = performance.now();
  const output: string[] = [];
  const tokens = stdin.trim() ? stdin.trim().split(/\s+/) : [];
  let tokPos = 0;

  try {
    // Strip package/import lines
    let body = source
      .replace(/^\s*package\s+[^;]+;/gm, '')
      .replace(/^\s*import\s+[^;]+;/gm, '');

    // Strip single-line and block comments safely (preserving strings)
    const classMatch = body.match(/class\s+([A-Za-z_]\w*)\s*\{([\s\S]*)\}\s*$/);
    if (!classMatch) {
      return {
        ok: false,
        output: '',
        errors: ['Main.java:1: error: expected a class declaration (e.g. public class Main { ... })'],
        exitCode: 1,
        elapsedMs: performance.now() - t0,
      };
    }

    let inner = classMatch[2];

    // Translate basic Java methods inside the class to JS functions
    inner = inner
      .replace(/\b(public|private|protected)\s+/g, '')
      .replace(/\bstatic\s+void\s+main\s*\([^)]*\)/g, 'function __java_main__()')
      .replace(
        /\bstatic\s+(?:final\s+)?(?:int|long|double|float|boolean|char|String|void)(?:\[\])?\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/g,
        (_, fnName: string, rawParams: string) => {
          const cleanParams = rawParams
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => {
              const parts = p.split(/\s+/);
              return parts[parts.length - 1].replace(/\[\]/g, '');
            })
            .join(', ');
          return `function ${fnName}(${cleanParams})`;
        },
      )
      .replace(/\bfinal\s+/g, 'const ')
      .replace(/\bnew\s+(?:int|double|float|long|String|boolean)\s*\[([^\]]+)\]/g, 'new Array($1).fill(0)')
      .replace(/\bnew\s+(?:int|double|float|long|String|boolean)\s*\[\]\s*\{([^}]*)\}/g, '[$1]')
      .replace(/\b(int|long|double|float|boolean|char|String)(?:\[\])?\s+([A-Za-z_]\w*)\s*=\s*\{([^}]*)\}/g, 'let $2 = [$3]')
      .replace(/\b(int|long|double|float|boolean|char|String)(?:\[\])?\s+([A-Za-z_]\w*)/g, 'let $2')
      .replace(/\bnew\s+Scanner\s*\(\s*System\.in\s*\)/g, '__scanner__')
      .replace(/System\.out\.println\s*\(/g, '__println__(')
      .replace(/System\.out\.print\s*\(/g, '__print__(')
      .replace(/System\.out\.printf\s*\(/g, '__printf__(')
      .replace(/\.equals\s*\(/g, ' === (')
      .replace(/([A-Za-z_]\w*)\.length\(\)/g, '$1.length');

    // Simple infinite-loop guard via step counter check in loop headers
    const guarded = inner.replace(/\b(for|while)\s*\(([^;]*;[^;]*;[^)]*|[^)]*)\)\s*\{/g, '$1 ($2) { __tick__();');

    if (!guarded.includes('function __java_main__()')) {
      return {
        ok: false,
        output: '',
        errors: ['Main.java:1: error: missing public static void main(String[] args)'],
        exitCode: 1,
        elapsedMs: performance.now() - t0,
      };
    }

    let steps = 0;
    const __tick__ = () => {
      if (++steps > 150000) throw new Error('Runtime limit exceeded (possible infinite loop)');
    };

    const __print__ = (...xs: unknown[]) => {
      output.push(xs.map((v) => String(v ?? '')).join(''));
    };
    const __println__ = (...xs: unknown[]) => {
      output.push(xs.map((v) => String(v ?? '')).join('') + '\n');
    };
    const __printf__ = (fmt: string, ...args: unknown[]) => {
      let idx = 0;
      const str = String(fmt).replace(/%(\.\d+)?([sdif])/g, (_, prec: string | undefined, spec: string) => {
        const val = args[idx++];
        if (spec === 'f' && prec) return Number(val ?? 0).toFixed(Number(prec.slice(1)));
        if (spec === 'd' || spec === 'i') return String(Math.trunc(Number(val ?? 0)));
        return String(val ?? '');
      });
      output.push(str);
    };

    const __scanner__ = {
      nextInt: () => {
        if (tokPos >= tokens.length) throw new Error('Scanner needs input (use the Stdin tab below)');
        return parseInt(tokens[tokPos++], 10) || 0;
      },
      nextDouble: () => {
        if (tokPos >= tokens.length) throw new Error('Scanner needs input (use the Stdin tab below)');
        return parseFloat(tokens[tokPos++]) || 0;
      },
      nextFloat: () => {
        if (tokPos >= tokens.length) throw new Error('Scanner needs input (use the Stdin tab below)');
        return parseFloat(tokens[tokPos++]) || 0;
      },
      next: () => {
        if (tokPos >= tokens.length) throw new Error('Scanner needs input (use the Stdin tab below)');
        return tokens[tokPos++];
      },
      nextLine: () => {
        if (tokPos >= tokens.length) throw new Error('Scanner needs input (use the Stdin tab below)');
        return tokens.slice(tokPos).join(' ');
      },
      hasNext: () => tokPos < tokens.length,
      hasNextInt: () => tokPos < tokens.length && !Number.isNaN(parseInt(tokens[tokPos], 10)),
      close: () => {},
    };

    const fn = new Function(
      '__println__',
      '__print__',
      '__printf__',
      '__scanner__',
      '__tick__',
      'Math',
      `"use strict";\n${guarded}\n__java_main__();`,
    );
    fn(__println__, __print__, __printf__, __scanner__, __tick__, Math);

    return {
      ok: true,
      output: output.join(''),
      errors: [],
      exitCode: 0,
      elapsedMs: performance.now() - t0,
    };
  } catch (err) {
    return {
      ok: false,
      output: output.join(''),
      errors: [err instanceof Error ? err.message : 'Java execution error'],
      exitCode: 1,
      elapsedMs: performance.now() - t0,
    };
  }
}

// ---------- Basic Python Runner ----------

function transpileBasicPythonToJS(source: string): { js: string; error?: string } {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const jsLines: string[] = [];
  const indents: number[] = [0];

  const convertExpr = (raw: string): string => {
    let e = raw.trim();
    // f-strings f"hello {x}" -> `hello ${x}`
    e = e.replace(/\bf"([^"]*)"/g, (_, inner: string) => `\`${inner.replace(/\{([^}]+)\}/g, '${$1}')}\``);
    e = e.replace(/\bf'([^']*)'/g, (_, inner: string) => `\`${inner.replace(/\{([^}]+)\}/g, '${$1}')}\``);
    // List comprehension: [expr for x in range(n)]
    e = e.replace(
      /\[([^\]]+)\s+for\s+([A-Za-z_]\w*)\s+in\s+range\(([^)]+)\)\]/g,
      (_, body: string, v: string, rng: string) => `__range__(${rng}).map((${v}) => (${body}))`,
    );
    // Floor division a // b
    e = e.replace(/([^/\s]+)\s*\/\/\s*([^/\s]+)/g, 'Math.trunc(($1) / ($2))');
    // Keywords
    e = e
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\s+/g, '!')
      .replace(/\bprint\s*\(/g, '__py_print__(')
      .replace(/\binput\s*\(/g, '__py_input__(')
      .replace(/\brange\s*\(/g, '__range__(')
      .replace(/\blen\s*\(/g, '__len__(')
      .replace(/\bsum\s*\(/g, '__sum__(')
      .replace(/\bmin\s*\(/g, 'Math.min(')
      .replace(/\bmax\s*\(/g, 'Math.max(')
      .replace(/\babs\s*\(/g, 'Math.abs(')
      .replace(/\bround\s*\(/g, 'Math.round(')
      .replace(/\bint\s*\(/g, 'parseInt(')
      .replace(/\bfloat\s*\(/g, 'parseFloat(')
      .replace(/\bstr\s*\(/g, 'String(')
      .replace(/\bsorted\s*\(/g, '__sorted__(')
      .replace(/\bmath\.sqrt\b/g, 'Math.sqrt')
      .replace(/\bmath\.pow\b/g, 'Math.pow')
      .replace(/\bmath\.pi\b/g, 'Math.PI')
      .replace(/\bmath\.floor\b/g, 'Math.floor')
      .replace(/\bmath\.ceil\b/g, 'Math.ceil');
    return e;
  };

  const declared = new Set<string>();

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    // Strip trailing comment (naive outside quotes)
    const stripped = line.trim();
    if (!stripped || stripped.startsWith('#') || stripped.startsWith('import ') || stripped.startsWith('from ')) {
      continue;
    }

    const indent = line.search(/\S/);
    while (indents.length > 1 && indent < indents[indents.length - 1]) {
      indents.pop();
      jsLines.push('}');
    }

    if (stripped.endsWith(':')) {
      const head = stripped.slice(0, -1).trim();
      const defM = head.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)$/);
      if (defM) {
        jsLines.push(`function ${defM[1]}(${defM[2]}) { __tick__();`);
        indents.push(indent + 1);
        continue;
      }
      const forRangeM = head.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/);
      if (forRangeM) {
        jsLines.push(`for (const ${forRangeM[1]} of ${convertExpr(forRangeM[2])}) { __tick__();`);
        indents.push(indent + 1);
        continue;
      }
      if (head.startsWith('if ')) {
        jsLines.push(`if (${convertExpr(head.slice(3))}) {`);
        indents.push(indent + 1);
        continue;
      }
      if (head.startsWith('elif ')) {
        jsLines.push(`else if (${convertExpr(head.slice(5))}) {`);
        indents.push(indent + 1);
        continue;
      }
      if (head === 'else') {
        jsLines.push('else {');
        indents.push(indent + 1);
        continue;
      }
      if (head.startsWith('while ')) {
        jsLines.push(`while (${convertExpr(head.slice(6))}) { __tick__();`);
        indents.push(indent + 1);
        continue;
      }
    }

    if (stripped.startsWith('return ')) {
      jsLines.push(`return ${convertExpr(stripped.slice(7))};`);
      continue;
    }
    if (stripped === 'return' || stripped === 'break' || stripped === 'continue') {
      jsLines.push(`${stripped};`);
      continue;
    }
    if (stripped === 'pass') continue;

    // Simple assignment `x = expr` (avoid ==, !=, <=, >=)
    const assignM = stripped.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (assignM && !stripped.includes('==')) {
      const name = assignM[1];
      const val = convertExpr(assignM[2]);
      if (!declared.has(name)) {
        declared.add(name);
        jsLines.push(`var ${name} = ${val};`);
      } else {
        jsLines.push(`${name} = ${val};`);
      }
      continue;
    }

    jsLines.push(`${convertExpr(stripped)};`);
  }

  while (indents.length > 1) {
    indents.pop();
    jsLines.push('}');
  }

  return { js: jsLines.join('\n') };
}

function runBasicPython(source: string, stdin: string): RunOutput {
  const t0 = performance.now();
  const output: string[] = [];
  const stdinLines = stdin ? stdin.split('\n') : [];
  let inPos = 0;
  let steps = 0;

  try {
    const transpiled = transpileBasicPythonToJS(source);
    if (transpiled.error) {
      return { ok: false, output: '', errors: [transpiled.error], exitCode: 1, elapsedMs: performance.now() - t0 };
    }

    const fmtPyVal = (v: unknown): string => {
      if (Array.isArray(v)) return `[${v.map(fmtPyVal).join(', ')}]`;
      if (v === true) return 'True';
      if (v === false) return 'False';
      if (v === null) return 'None';
      return String(v);
    };

    const __py_print__ = (...xs: unknown[]) => {
      output.push(xs.map(fmtPyVal).join(' ') + '\n');
    };
    const __py_input__ = (prompt = '') => {
      if (prompt) output.push(prompt);
      if (inPos >= stdinLines.length) throw new Error('input() needs data (enter lines in the Stdin tab below)');
      return stdinLines[inPos++];
    };
    const __range__ = (a: number, b?: number, step = 1) => {
      const start = b === undefined ? 0 : a;
      const stop = b === undefined ? a : b;
      const arr: number[] = [];
      if (step > 0) for (let i = start; i < stop; i += step) arr.push(i);
      else for (let i = start; i > stop; i += step) arr.push(i);
      return arr;
    };
    const __len__ = (x: unknown) => (typeof x === 'string' || Array.isArray(x) ? x.length : 0);
    const __sum__ = (x: number[]) => x.reduce((acc, v) => acc + Number(v), 0);
    const __sorted__ = (x: number[]) => [...x].sort((a, b) => Number(a) - Number(b));
    const __tick__ = () => {
      if (++steps > 150000) throw new Error('Runtime limit exceeded (possible infinite loop)');
    };

    new Function(
      '__py_print__',
      '__py_input__',
      '__range__',
      '__len__',
      '__sum__',
      '__sorted__',
      '__tick__',
      'Math',
      '__name__',
      transpiled.js,
    )(__py_print__, __py_input__, __range__, __len__, __sum__, __sorted__, __tick__, Math, '__main__');

    return {
      ok: true,
      output: output.join(''),
      errors: [],
      exitCode: 0,
      elapsedMs: performance.now() - t0,
    };
  } catch (err) {
    return {
      ok: false,
      output: output.join(''),
      errors: [err instanceof Error ? err.message : 'Python execution error'],
      exitCode: 1,
      elapsedMs: performance.now() - t0,
    };
  }
}

export function runCode(lang: CodeLang, source: string, stdin = '', filename?: string): RunOutput {
  const t0 = performance.now();
  if (lang === 'c') {
    const res = runCSource(source, { filename: filename ?? 'main.c', stdin: stdin || undefined });
    const errors = res.errors.map((e) => `${filename ?? 'main.c'}:${e.line}:${e.col}: error: ${e.message}`);
    if (res.needsInput) {
      errors.push('Program requested stdin input via scanf(). Add values in the Stdin tab and click Run.');
    }
    return {
      ok: res.ok && !res.needsInput,
      output: res.output,
      errors,
      exitCode: res.exitCode,
      elapsedMs: performance.now() - t0,
    };
  }
  if (lang === 'cpp') {
    const cCode = transpileBasicCppToC(source);
    const res = runCSource(cCode, { filename: filename ?? 'main.cpp', stdin: stdin || undefined });
    const errors = res.errors.map((e) => `${filename ?? 'main.cpp'}:${e.line}:${e.col}: error: ${e.message}`);
    if (res.needsInput) {
      errors.push('Program requested stdin input via cin. Add values in the Stdin tab and click Run.');
    }
    return {
      ok: res.ok && !res.needsInput,
      output: res.output,
      errors,
      exitCode: res.exitCode,
      elapsedMs: performance.now() - t0,
    };
  }
  if (lang === 'java') return runBasicJava(source, stdin);
  return runBasicPython(source, stdin);
}
