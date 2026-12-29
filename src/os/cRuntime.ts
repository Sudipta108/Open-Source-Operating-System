/**
 * Lightweight, real C lexer, AST parser, and tree-walk interpreter
 * supporting #include, #define, types, pointers, 1D/2D arrays, functions,
 * recursion, loops, switch/case, math/string/ctype/stdlib, printf, and scanf.
 */

export interface CCompileError {
  line: number;
  col: number;
  message: string;
}

export interface CRunOptions {
  filename?: string;
  args?: string[];
  stdin?: string;
  maxSteps?: number;
}

export interface CRunResult {
  ok: boolean;
  output: string;
  errors: CCompileError[];
  exitCode: number;
  needsInput?: boolean;
}

type TokenType =
  | 'ident'
  | 'number'
  | 'string'
  | 'char'
  | 'punct'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

const MULTI_PUNCT = [
  '<<=', '>>=', '...',
  '++', '--', '==', '!=', '<=', '>=', '&&', '||',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
  '<<', '>>', '->',
];

const C_TYPE_KEYWORDS = new Set([
  'int', 'long', 'short', 'float', 'double', 'char', 'void', 'bool', '_Bool',
  'signed', 'unsigned', 'const', 'static', 'extern', 'auto', 'register', 'size_t',
]);

function unescapeCharLiteral(raw: string): string {
  switch (raw) {
    case 'n': return '\n';
    case 't': return '\t';
    case 'r': return '\r';
    case '0': return '\0';
    case '\\': return '\\';
    case "'": return "'";
    case '"': return '"';
    case 'a': return '\x07';
    case 'b': return '\b';
    default: return raw;
  }
}

export function preprocessC(source: string): { code: string; macros: Record<string, string>; errors: CCompileError[] } {
  const macros: Record<string, string> = {
    NULL: '0',
    EOF: '-1',
    true: '1',
    false: '0',
    M_PI: String(Math.PI),
    M_E: String(Math.E),
    INT_MAX: '2147483647',
    INT_MIN: '-2147483648',
    RAND_MAX: '2147483647',
  };
  const errors: CCompileError[] = [];
  const outLines: string[] = [];

  for (const rawLine of source.split('\n')) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('#')) {
      const defMatch = trimmed.match(/^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/);
      if (defMatch) {
        macros[defMatch[1]] = defMatch[2].trim();
      }
      // Keep line numbers aligned
      outLines.push('');
      continue;
    }
    outLines.push(rawLine);
  }

  return { code: outLines.join('\n'), macros, errors };
}

function tokenizeC(code: string, macros: Record<string, string>): { tokens: Token[]; errors: CCompileError[] } {
  const tokens: Token[] = [];
  const errors: CCompileError[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = code.length;

  const adv = () => {
    const ch = code[i++];
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      adv();
      continue;
    }

    // Line comment
    if (ch === '/' && code[i + 1] === '/') {
      while (i < len && code[i] !== '\n') adv();
      continue;
    }

    // Block comment
    if (ch === '/' && code[i + 1] === '*') {
      const sLine = line;
      const sCol = col;
      adv(); adv();
      let closed = false;
      while (i < len) {
        if (code[i] === '*' && code[i + 1] === '/') {
          adv(); adv();
          closed = true;
          break;
        }
        adv();
      }
      if (!closed) {
        errors.push({ line: sLine, col: sCol, message: 'unterminated comment' });
      }
      continue;
    }

    const sLine = line;
    const sCol = col;

    // String literal
    if (ch === '"') {
      adv();
      let str = '';
      while (i < len && code[i] !== '"') {
        if (code[i] === '\\' && i + 1 < len) {
          adv();
          str += unescapeCharLiteral(adv());
        } else {
          str += adv();
        }
      }
      if (i >= len) {
        errors.push({ line: sLine, col: sCol, message: 'unterminated string literal' });
      } else {
        adv();
      }
      tokens.push({ type: 'string', value: str, line: sLine, col: sCol });
      continue;
    }

    // Char literal
    if (ch === "'") {
      adv();
      let val = '';
      if (code[i] === '\\' && i + 1 < len) {
        adv();
        val = unescapeCharLiteral(adv());
      } else if (i < len) {
        val = adv();
      }
      if (code[i] === "'") adv();
      else errors.push({ line: sLine, col: sCol, message: 'unterminated character literal' });
      tokens.push({ type: 'char', value: String(val.charCodeAt(0) || 0), line: sLine, col: sCol });
      continue;
    }

    // Number literal (hex, float, int)
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] ?? ''))) {
      let num = '';
      if (ch === '0' && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
        num += adv() + adv();
        while (i < len && /[0-9a-fA-F]/.test(code[i])) num += adv();
      } else {
        while (i < len && /[0-9.]/.test(code[i])) num += adv();
        if (i < len && (code[i] === 'e' || code[i] === 'E')) {
          num += adv();
          if (i < len && (code[i] === '+' || code[i] === '-')) num += adv();
          while (i < len && /[0-9]/.test(code[i])) num += adv();
        }
      }
      while (i < len && /[uUlLfF]/.test(code[i])) adv();
      tokens.push({ type: 'number', value: num, line: sLine, col: sCol });
      continue;
    }

    // Identifier / keyword
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < len && /[A-Za-z0-9_]/.test(code[i])) id += adv();
      if (id in macros && !['true', 'false'].includes(id)) {
        const sub = macros[id];
        const subToks = tokenizeC(sub, {}).tokens.filter((t) => t.type !== 'eof');
        for (const st of subToks) {
          tokens.push({ ...st, line: sLine, col: sCol });
        }
        continue;
      }
      tokens.push({ type: 'ident', value: id, line: sLine, col: sCol });
      continue;
    }

    // Multi-char punct
    let matched = false;
    for (const mp of MULTI_PUNCT) {
      if (code.startsWith(mp, i)) {
        for (let k = 0; k < mp.length; k++) adv();
        tokens.push({ type: 'punct', value: mp, line: sLine, col: sCol });
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // Single-char punct
    tokens.push({ type: 'punct', value: adv(), line: sLine, col: sCol });
  }

  tokens.push({ type: 'eof', value: '', line, col });
  return { tokens, errors };
}

// ---------- AST Types ----------

type Expr =
  | { kind: 'num'; val: number; isFloat: boolean }
  | { kind: 'str'; val: string }
  | { kind: 'var'; name: string }
  | { kind: 'addr'; target: Expr }
  | { kind: 'deref'; target: Expr }
  | { kind: 'index'; arr: Expr; idx: Expr }
  | { kind: 'call'; name: string; args: Expr[]; line: number; col: number }
  | { kind: 'unary'; op: string; arg: Expr; prefix: boolean }
  | { kind: 'binary'; op: string; left: Expr; right: Expr }
  | { kind: 'assign'; op: string; left: Expr; right: Expr }
  | { kind: 'ternary'; cond: Expr; thenE: Expr; elseE: Expr }
  | { kind: 'cast'; targetType: string; arg: Expr }
  | { kind: 'initList'; items: Expr[] }
  | { kind: 'sizeof'; targetType: string };

type Stmt =
  | { kind: 'empty' }
  | { kind: 'block'; body: Stmt[] }
  | { kind: 'varDecl'; cType: string; decls: VarDecl[] }
  | { kind: 'expr'; expr: Expr }
  | { kind: 'return'; expr?: Expr }
  | { kind: 'if'; cond: Expr; thenS: Stmt; elseS?: Stmt }
  | { kind: 'while'; cond: Expr; body: Stmt }
  | { kind: 'doWhile'; body: Stmt; cond: Expr }
  | { kind: 'for'; init?: Stmt; cond?: Expr; step?: Expr; body: Stmt }
  | { kind: 'switch'; expr: Expr; cases: Array<{ test?: Expr; body: Stmt[] }> }
  | { kind: 'break' }
  | { kind: 'continue' };

interface VarDecl {
  name: string;
  isPointer: boolean;
  dims: Array<Expr | null>;
  init?: Expr;
}

interface FuncDef {
  name: string;
  returnType: string;
  params: Array<{ name: string; cType: string; isPointer: boolean; isArray: boolean }>;
  body: Stmt;
}

interface Program {
  globals: Array<{ cType: string; decls: VarDecl[] }>;
  funcs: Record<string, FuncDef>;
}

// ---------- Parser ----------

class CParser {
  private pos = 0;
  public errors: CCompileError[] = [];

  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.peek();
    if (t.type !== 'eof') this.pos++;
    return t;
  }

  private matchPunct(p: string): boolean {
    if (this.peek().type === 'punct' && this.peek().value === p) {
      this.next();
      return true;
    }
    return false;
  }

  private expectPunct(p: string) {
    if (!this.matchPunct(p)) {
      const t = this.peek();
      this.errors.push({ line: t.line, col: t.col, message: `expected '${p}' before '${t.value || 'EOF'}'` });
    }
  }

  private isTypeStart(offset = 0): boolean {
    const t = this.peek(offset);
    return t.type === 'ident' && C_TYPE_KEYWORDS.has(t.value);
  }

  private parseTypeName(): string {
    const parts: string[] = [];
    while (this.isTypeStart()) {
      parts.push(this.next().value);
    }
    return parts.join(' ') || 'int';
  }

  public parseProgram(): Program {
    const globals: Program['globals'] = [];
    const funcs: Record<string, FuncDef> = {};

    while (this.peek().type !== 'eof' && this.errors.length < 10) {
      if (this.matchPunct(';')) continue;
      if (!this.isTypeStart()) {
        const t = this.peek();
        this.errors.push({ line: t.line, col: t.col, message: `expected type specifier before '${t.value}'` });
        this.next();
        continue;
      }
      const cType = this.parseTypeName();
      let isPtr = false;
      while (this.matchPunct('*')) isPtr = true;

      const nameTok = this.next();
      if (nameTok.type !== 'ident') {
        this.errors.push({ line: nameTok.line, col: nameTok.col, message: 'expected identifier name' });
        continue;
      }

      // Function declaration or definition
      if (this.matchPunct('(')) {
        const params: FuncDef['params'] = [];
        if (!this.matchPunct(')')) {
          do {
            if (this.peek().type === 'ident' && this.peek().value === 'void' && this.peek(1).value === ')') {
              this.next();
              break;
            }
            if (this.matchPunct('...')) break;
            const pType = this.parseTypeName();
            let pPtr = false;
            while (this.matchPunct('*')) pPtr = true;
            let pName = '';
            if (this.peek().type === 'ident') pName = this.next().value;
            let pArr = false;
            while (this.matchPunct('[')) {
              pArr = true;
              if (!this.matchPunct(']')) {
                this.parseExpr();
                this.expectPunct(']');
              }
            }
            if (pName) params.push({ name: pName, cType: pType, isPointer: pPtr, isArray: pArr });
          } while (this.matchPunct(','));
          this.expectPunct(')');
        }
        if (this.peek().value === '{') {
          const body = this.parseBlock();
          funcs[nameTok.value] = { name: nameTok.value, returnType: cType, params, body };
        } else {
          this.expectPunct(';');
        }
      } else {
        // Global variable decl(s)
        const decls: VarDecl[] = [];
        decls.push(this.parseSingleVarRest(nameTok.value, isPtr));
        while (this.matchPunct(',')) {
          let dp = false;
          while (this.matchPunct('*')) dp = true;
          const nt = this.next();
          decls.push(this.parseSingleVarRest(nt.value, dp));
        }
        this.expectPunct(';');
        globals.push({ cType, decls });
      }
    }

    return { globals, funcs };
  }

  private parseSingleVarRest(name: string, isPointer: boolean): VarDecl {
    const dims: Array<Expr | null> = [];
    while (this.matchPunct('[')) {
      if (this.matchPunct(']')) {
        dims.push(null);
      } else {
        dims.push(this.parseExpr());
        this.expectPunct(']');
      }
    }
    let init: Expr | undefined;
    if (this.matchPunct('=')) {
      init = this.peek().value === '{' ? this.parseInitList() : this.parseAssign();
    }
    return { name, isPointer, dims, init };
  }

  private parseInitList(): Expr {
    this.expectPunct('{');
    const items: Expr[] = [];
    while (!this.matchPunct('}') && this.peek().type !== 'eof') {
      items.push(this.peek().value === '{' ? this.parseInitList() : this.parseAssign());
      if (!this.matchPunct(',')) {
        this.expectPunct('}');
        break;
      }
    }
    return { kind: 'initList', items };
  }

  private parseBlock(): Stmt {
    this.expectPunct('{');
    const body: Stmt[] = [];
    while (!this.matchPunct('}') && this.peek().type !== 'eof' && this.errors.length < 15) {
      body.push(this.parseStmt());
    }
    return { kind: 'block', body };
  }

  private parseVarDeclStmt(): Stmt {
    const cType = this.parseTypeName();
    const decls: VarDecl[] = [];
    do {
      let isPtr = false;
      while (this.matchPunct('*')) isPtr = true;
      const nt = this.next();
      if (nt.type !== 'ident') {
        this.errors.push({ line: nt.line, col: nt.col, message: 'expected variable name' });
        break;
      }
      decls.push(this.parseSingleVarRest(nt.value, isPtr));
    } while (this.matchPunct(','));
    this.expectPunct(';');
    return { kind: 'varDecl', cType, decls };
  }

  private parseStmt(): Stmt {
    const t = this.peek();
    if (t.type === 'punct' && t.value === ';') {
      this.next();
      return { kind: 'empty' };
    }
    if (t.type === 'punct' && t.value === '{') {
      return this.parseBlock();
    }
    if (t.type === 'ident') {
      if (C_TYPE_KEYWORDS.has(t.value)) {
        return this.parseVarDeclStmt();
      }
      if (t.value === 'return') {
        this.next();
        if (this.matchPunct(';')) return { kind: 'return' };
        const expr = this.parseExpr();
        this.expectPunct(';');
        return { kind: 'return', expr };
      }
      if (t.value === 'break') {
        this.next();
        this.expectPunct(';');
        return { kind: 'break' };
      }
      if (t.value === 'continue') {
        this.next();
        this.expectPunct(';');
        return { kind: 'continue' };
      }
      if (t.value === 'if') {
        this.next();
        this.expectPunct('(');
        const cond = this.parseExpr();
        this.expectPunct(')');
        const thenS = this.parseStmt();
        let elseS: Stmt | undefined;
        if (this.peek().type === 'ident' && this.peek().value === 'else') {
          this.next();
          elseS = this.parseStmt();
        }
        return { kind: 'if', cond, thenS, elseS };
      }
      if (t.value === 'while') {
        this.next();
        this.expectPunct('(');
        const cond = this.parseExpr();
        this.expectPunct(')');
        const body = this.parseStmt();
        return { kind: 'while', cond, body };
      }
      if (t.value === 'do') {
        this.next();
        const body = this.parseStmt();
        if (this.peek().value === 'while') this.next();
        else this.errors.push({ line: this.peek().line, col: this.peek().col, message: "expected 'while'" });
        this.expectPunct('(');
        const cond = this.parseExpr();
        this.expectPunct(')');
        this.expectPunct(';');
        return { kind: 'doWhile', body, cond };
      }
      if (t.value === 'for') {
        this.next();
        this.expectPunct('(');
        let init: Stmt | undefined;
        if (this.matchPunct(';')) {
          init = undefined;
        } else if (this.isTypeStart()) {
          init = this.parseVarDeclStmt();
        } else {
          init = { kind: 'expr', expr: this.parseExpr() };
          this.expectPunct(';');
        }
        let cond: Expr | undefined;
        if (!this.matchPunct(';')) {
          cond = this.parseExpr();
          this.expectPunct(';');
        }
        let step: Expr | undefined;
        if (!this.matchPunct(')')) {
          step = this.parseExpr();
          this.expectPunct(')');
        }
        const body = this.parseStmt();
        return { kind: 'for', init, cond, step, body };
      }
      if (t.value === 'switch') {
        this.next();
        this.expectPunct('(');
        const expr = this.parseExpr();
        this.expectPunct(')');
        this.expectPunct('{');
        const cases: Array<{ test?: Expr; body: Stmt[] }> = [];
        while (!this.matchPunct('}') && this.peek().type !== 'eof') {
          if (this.peek().type === 'ident' && this.peek().value === 'case') {
            this.next();
            const test = this.parseExpr();
            this.expectPunct(':');
            cases.push({ test, body: [] });
          } else if (this.peek().type === 'ident' && this.peek().value === 'default') {
            this.next();
            this.expectPunct(':');
            cases.push({ test: undefined, body: [] });
          } else {
            const stmt = this.parseStmt();
            if (cases.length === 0) cases.push({ test: undefined, body: [] });
            cases[cases.length - 1].body.push(stmt);
          }
        }
        return { kind: 'switch', expr, cases };
      }
    }

    const expr = this.parseExpr();
    this.expectPunct(';');
    return { kind: 'expr', expr };
  }

  private parseExpr(): Expr {
    let e = this.parseAssign();
    while (this.matchPunct(',')) {
      const right = this.parseAssign();
      e = { kind: 'binary', op: ',', left: e, right };
    }
    return e;
  }

  private parseAssign(): Expr {
    const left = this.parseTernary();
    const ops = ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='];
    if (this.peek().type === 'punct' && ops.includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseAssign();
      return { kind: 'assign', op, left, right };
    }
    return left;
  }

  private parseTernary(): Expr {
    const cond = this.parseBinary(0);
    if (this.matchPunct('?')) {
      const thenE = this.parseExpr();
      this.expectPunct(':');
      const elseE = this.parseTernary();
      return { kind: 'ternary', cond, thenE, elseE };
    }
    return cond;
  }

  private static PREC: Array<string[]> = [
    ['||'],
    ['&&'],
    ['|'],
    ['^'],
    ['&'],
    ['==', '!='],
    ['<', '<=', '>', '>='],
    ['<<', '>>'],
    ['+', '-'],
    ['*', '/', '%'],
  ];

  private parseBinary(level: number): Expr {
    if (level >= CParser.PREC.length) return this.parseUnary();
    let left = this.parseBinary(level + 1);
    const ops = CParser.PREC[level];
    while (this.peek().type === 'punct' && ops.includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseBinary(level + 1);
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.type === 'ident' && t.value === 'sizeof') {
      this.next();
      if (this.matchPunct('(')) {
        const typeStr = this.isTypeStart() ? this.parseTypeName() : 'int';
        while (this.matchPunct('*')) { /* pointer */ }
        this.expectPunct(')');
        return { kind: 'sizeof', targetType: typeStr };
      }
      return { kind: 'sizeof', targetType: 'int' };
    }

    // Cast expression: (type) expr
    if (t.type === 'punct' && t.value === '(' && this.isTypeStart(1)) {
      const save = this.pos;
      this.next();
      const targetType = this.parseTypeName();
      while (this.matchPunct('*')) { /* pointer */ }
      if (this.matchPunct(')')) {
        return { kind: 'cast', targetType, arg: this.parseUnary() };
      }
      this.pos = save;
    }

    if (t.type === 'punct' && ['+', '-', '!', '~', '++', '--'].includes(t.value)) {
      const op = this.next().value;
      return { kind: 'unary', op, arg: this.parseUnary(), prefix: true };
    }
    if (t.type === 'punct' && t.value === '&') {
      this.next();
      return { kind: 'addr', target: this.parseUnary() };
    }
    if (t.type === 'punct' && t.value === '*') {
      this.next();
      return { kind: 'deref', target: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.matchPunct('[')) {
        const idx = this.parseExpr();
        this.expectPunct(']');
        expr = { kind: 'index', arr: expr, idx };
      } else if (this.matchPunct('++')) {
        expr = { kind: 'unary', op: '++', arg: expr, prefix: false };
      } else if (this.matchPunct('--')) {
        expr = { kind: 'unary', op: '--', arg: expr, prefix: false };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();
    if (t.type === 'number') {
      this.next();
      const isFloat = t.value.includes('.') || /[eE]/.test(t.value);
      return { kind: 'num', val: Number(t.value), isFloat };
    }
    if (t.type === 'char') {
      this.next();
      return { kind: 'num', val: Number(t.value), isFloat: false };
    }
    if (t.type === 'string') {
      let val = this.next().value;
      // Adjacent string literal concatenation
      while (this.peek().type === 'string') {
        val += this.next().value;
      }
      return { kind: 'str', val };
    }
    if (t.type === 'ident') {
      if (t.value === 'true') {
        this.next();
        return { kind: 'num', val: 1, isFloat: false };
      }
      if (t.value === 'false') {
        this.next();
        return { kind: 'num', val: 0, isFloat: false };
      }
      this.next();
      if (this.matchPunct('(')) {
        const args: Expr[] = [];
        if (!this.matchPunct(')')) {
          do {
            args.push(this.parseAssign());
          } while (this.matchPunct(','));
          this.expectPunct(')');
        }
        return { kind: 'call', name: t.value, args, line: t.line, col: t.col };
      }
      return { kind: 'var', name: t.value };
    }
    if (this.matchPunct('(')) {
      const e = this.parseExpr();
      this.expectPunct(')');
      return e;
    }
    this.errors.push({ line: t.line, col: t.col, message: `unexpected token '${t.value || 'EOF'}'` });
    this.next();
    return { kind: 'num', val: 0, isFloat: false };
  }
}

// ---------- Runtime ----------

type RuntimeVal = number | string | RuntimeVal[] | { __ref: true; get: () => RuntimeVal; set: (v: RuntimeVal) => void };

class SignalReturn {
  constructor(public val: RuntimeVal) {}
}
class SignalBreak {}
class SignalContinue {}
class SignalNeedsInput {}
class SignalExit {
  constructor(public code: number) {}
}

type Scope = Map<string, { val: RuntimeVal; cType: string }>;

function isRef(v: RuntimeVal): v is { __ref: true; get: () => RuntimeVal; set: (x: RuntimeVal) => void } {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && '__ref' in v;
}

function unref(v: RuntimeVal): RuntimeVal {
  return isRef(v) ? v.get() : v;
}

function asNum(v: RuntimeVal): number {
  const u = unref(v);
  if (typeof u === 'number') return u;
  if (typeof u === 'string') return u.length ? u.charCodeAt(0) : 0;
  return 0;
}

function asStr(v: RuntimeVal): string {
  const u = unref(v);
  if (typeof u === 'string') return u;
  if (Array.isArray(u)) {
    const chars: string[] = [];
    for (const item of u) {
      const c = asNum(item);
      if (c === 0) break;
      chars.push(String.fromCharCode(c));
    }
    return chars.join('');
  }
  return String(u);
}

function formatPrintf(fmt: string, args: RuntimeVal[]): string {
  let out = '';
  let argIdx = 0;
  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] !== '%') {
      out += fmt[i];
      continue;
    }
    i++;
    if (i >= fmt.length) break;
    if (fmt[i] === '%') {
      out += '%';
      continue;
    }
    // Parse flags/width/precision
    let leftAlign = false;
    let padChar = ' ';
    if (fmt[i] === '-') { leftAlign = true; i++; }
    if (fmt[i] === '0') { padChar = '0'; i++; }
    let widthStr = '';
    while (i < fmt.length && /[0-9]/.test(fmt[i])) widthStr += fmt[i++];
    let precision = -1;
    if (fmt[i] === '.') {
      i++;
      let pStr = '';
      while (i < fmt.length && /[0-9]/.test(fmt[i])) pStr += fmt[i++];
      precision = pStr ? Number(pStr) : 0;
    }
    // Skip length modifiers like l, ll, h
    while (i < fmt.length && (fmt[i] === 'l' || fmt[i] === 'h' || fmt[i] === 'z')) i++;
    const spec = fmt[i];
    const raw = args[argIdx++];
    let formatted = '';

    switch (spec) {
      case 'd':
      case 'i':
        formatted = String(Math.trunc(asNum(raw ?? 0)));
        break;
      case 'u':
        formatted = String(Math.trunc(asNum(raw ?? 0)) >>> 0);
        break;
      case 'f':
      case 'F':
        formatted = asNum(raw ?? 0).toFixed(precision >= 0 ? precision : 6);
        break;
      case 'g':
      case 'G': {
        const val = asNum(raw ?? 0);
        formatted = Number.isInteger(val) ? String(val) : String(Number(val.toPrecision(precision >= 0 ? precision : 6)));
        break;
      }
      case 'e':
      case 'E':
        formatted = asNum(raw ?? 0).toExponential(precision >= 0 ? precision : 6);
        break;
      case 'x':
        formatted = (Math.trunc(asNum(raw ?? 0)) >>> 0).toString(16);
        break;
      case 'X':
        formatted = (Math.trunc(asNum(raw ?? 0)) >>> 0).toString(16).toUpperCase();
        break;
      case 'o':
        formatted = (Math.trunc(asNum(raw ?? 0)) >>> 0).toString(8);
        break;
      case 'c': {
        const u = raw !== undefined ? unref(raw) : 0;
        formatted = typeof u === 'string' ? u[0] ?? '' : String.fromCharCode(asNum(u));
        break;
      }
      case 's': {
        formatted = raw !== undefined ? asStr(raw) : '(null)';
        if (precision >= 0) formatted = formatted.slice(0, precision);
        break;
      }
      case 'p':
        formatted = `0x${(0x7ffe0000 + argIdx * 64).toString(16)}`;
        break;
      default:
        formatted = `%${spec}`;
    }

    const width = widthStr ? Number(widthStr) : 0;
    if (width > formatted.length) {
      const pad = (leftAlign ? ' ' : padChar).repeat(width - formatted.length);
      formatted = leftAlign ? formatted + pad : pad + formatted;
    }
    out += formatted;
  }
  return out;
}

export function compileC(source: string, filename = 'program.c'): { ok: boolean; program?: Program; errors: CCompileError[] } {
  const pre = preprocessC(source);
  if (pre.errors.length) return { ok: false, errors: pre.errors };
  const lex = tokenizeC(pre.code, pre.macros);
  if (lex.errors.length) return { ok: false, errors: lex.errors };
  const parser = new CParser(lex.tokens);
  const program = parser.parseProgram();
  if (parser.errors.length) return { ok: false, errors: parser.errors };
  if (!program.funcs['main']) {
    return {
      ok: false,
      errors: [{ line: 1, col: 1, message: `${filename}: undefined reference to 'main'` }],
    };
  }
  return { ok: true, program, errors: [] };
}

export function runCSource(source: string, opts: CRunOptions = {}): CRunResult {
  const filename = opts.filename ?? 'program.c';
  const compiled = compileC(source, filename);
  if (!compiled.ok || !compiled.program) {
    return {
      ok: false,
      output: '',
      errors: compiled.errors,
      exitCode: 1,
    };
  }

  const prog = compiled.program;
  const maxSteps = opts.maxSteps ?? 250000;
  let steps = 0;
  let output = '';
  let rngSeed = 42;
  const stdinTokens = (opts.stdin ?? '').trim() ? (opts.stdin ?? '').trim().split(/\s+/) : [];
  let stdinPos = 0;
  const stdinLines = opts.stdin !== undefined ? opts.stdin.split('\n') : [];
  let stdinLinePos = 0;
  const hasStdin = opts.stdin !== undefined;

  const globalScope: Scope = new Map();
  const scopes: Scope[] = [globalScope];

  const tick = () => {
    steps++;
    if (steps > maxSteps) {
      throw new Error('Runtime limit exceeded (possible infinite loop)');
    }
  };

  const findVar = (name: string) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const entry = scopes[i].get(name);
      if (entry) return entry;
    }
    return undefined;
  };

  const coerceType = (val: RuntimeVal, cType: string): RuntimeVal => {
    if (typeof val === 'number') {
      if (cType.includes('float') || cType.includes('double')) return val;
      if (cType.includes('char')) return (Math.trunc(val) << 24) >> 24;
      if (cType.includes('bool') || cType.includes('_Bool')) return val ? 1 : 0;
      return Math.trunc(val);
    }
    return val;
  };

  const evalLValueRef = (expr: Expr): { get: () => RuntimeVal; set: (v: RuntimeVal) => void } => {
    if (expr.kind === 'var') {
      const entry = findVar(expr.name);
      if (!entry) throw new Error(`undeclared identifier '${expr.name}'`);
      return {
        get: () => entry.val,
        set: (v) => {
          entry.val = coerceType(v, entry.cType);
        },
      };
    }
    if (expr.kind === 'deref') {
      const ptr = evalExpr(expr.target);
      if (isRef(ptr)) return { get: ptr.get, set: ptr.set };
      throw new Error('invalid pointer dereference');
    }
    if (expr.kind === 'index') {
      const arrRef = evalExpr(expr.arr);
      const idx = Math.trunc(asNum(evalExpr(expr.idx)));
      const arr = unref(arrRef);
      if (Array.isArray(arr)) {
        return {
          get: () => arr[idx] ?? 0,
          set: (v) => {
            arr[idx] = v;
          },
        };
      }
      if (typeof arr === 'string') {
        return {
          get: () => (idx < arr.length ? arr.charCodeAt(idx) : 0),
          set: () => {},
        };
      }
      throw new Error('subscripted value is not an array');
    }
    throw new Error('lvalue required as operand');
  };

  const buildZeroArray = (dims: number[]): RuntimeVal[] => {
    const size = Math.max(0, Math.min(2000, dims[0] || 0));
    if (dims.length === 1) return Array.from({ length: size }, () => 0);
    return Array.from({ length: size }, () => buildZeroArray(dims.slice(1)));
  };

  const evalDecl = (cType: string, d: VarDecl, targetScope: Scope) => {
    if (d.dims.length > 0) {
      if (d.init?.kind === 'str') {
        targetScope.set(d.name, { val: d.init.val, cType: 'char[]' });
      } else if (d.init?.kind === 'initList') {
        const items = d.init.items.map((it) =>
          it.kind === 'initList' ? it.items.map((sub) => unref(evalExpr(sub))) : unref(evalExpr(it)),
        );
        targetScope.set(d.name, { val: items, cType });
      } else {
        const dimSizes = d.dims.map((dm) => (dm ? Math.trunc(asNum(evalExpr(dm))) : 0));
        targetScope.set(d.name, { val: buildZeroArray(dimSizes), cType });
      }
      return;
    }
    const initVal = d.init ? evalExpr(d.init) : 0;
    targetScope.set(d.name, {
      val: d.isPointer ? initVal : coerceType(unref(initVal), cType),
      cType: d.isPointer ? `${cType}*` : cType,
    });
  };

  const callBuiltin = (name: string, args: Expr[]): { handled: boolean; val: RuntimeVal } => {
    switch (name) {
      case 'printf': {
        const fmt = asStr(evalExpr(args[0]));
        const vals = args.slice(1).map((a) => evalExpr(a));
        output += formatPrintf(fmt, vals);
        return { handled: true, val: output.length };
      }
      case 'puts': {
        output += `${asStr(evalExpr(args[0]))}\n`;
        return { handled: true, val: 1 };
      }
      case 'putchar': {
        const ch = String.fromCharCode(Math.trunc(asNum(evalExpr(args[0]))));
        output += ch;
        return { handled: true, val: ch.charCodeAt(0) };
      }
      case 'sprintf':
      case 'snprintf': {
        const destRef = evalLValueRef(args[0]);
        const fmtArg = name === 'snprintf' ? args[2] : args[1];
        const rest = name === 'snprintf' ? args.slice(3) : args.slice(2);
        const res = formatPrintf(asStr(evalExpr(fmtArg)), rest.map((a) => evalExpr(a)));
        destRef.set(res);
        return { handled: true, val: res.length };
      }
      case 'scanf': {
        const fmt = asStr(evalExpr(args[0]));
        const specs = [...fmt.matchAll(/%(lf|[diufglsc])/g)].map((m) => m[1]);
        let count = 0;
        for (let idx = 0; idx < args.length - 1; idx++) {
          if (!hasStdin || stdinPos >= stdinTokens.length) {
            throw new SignalNeedsInput();
          }
          const tok = stdinTokens[stdinPos++];
          const target = evalExpr(args[idx + 1]);
          const spec = specs[idx] ?? 'd';
          if (spec === 's') {
            const argExpr = args[idx + 1];
            if (isRef(target)) target.set(tok);
            else if (argExpr.kind === 'var') {
              const entry = findVar(argExpr.name);
              if (entry) entry.val = tok;
            }
          } else if (spec === 'c') {
            if (isRef(target)) target.set(tok.charCodeAt(0) || 0);
          } else {
            const num = Number(tok);
            if (isRef(target)) target.set(Number.isNaN(num) ? 0 : num);
          }
          count++;
        }
        return { handled: true, val: count };
      }
      case 'fgets': {
        if (!hasStdin || stdinLinePos >= stdinLines.length) throw new SignalNeedsInput();
        const line = stdinLines[stdinLinePos++] + '\n';
        const ref = evalLValueRef(args[0]);
        ref.set(line);
        return { handled: true, val: line };
      }
      case 'getchar': {
        if (!hasStdin || stdinPos >= stdinTokens.length) throw new SignalNeedsInput();
        return { handled: true, val: stdinTokens[stdinPos++].charCodeAt(0) || 0 };
      }
      case 'strlen':
        return { handled: true, val: asStr(evalExpr(args[0])).length };
      case 'strcpy':
      case 'strncpy': {
        const ref = evalLValueRef(args[0]);
        const src = asStr(evalExpr(args[1]));
        const out = name === 'strncpy' ? src.slice(0, Math.trunc(asNum(evalExpr(args[2])))) : src;
        ref.set(out);
        return { handled: true, val: out };
      }
      case 'strcat': {
        const ref = evalLValueRef(args[0]);
        const next = asStr(ref.get()) + asStr(evalExpr(args[1]));
        ref.set(next);
        return { handled: true, val: next };
      }
      case 'strcmp':
      case 'strncmp': {
        let a = asStr(evalExpr(args[0]));
        let b = asStr(evalExpr(args[1]));
        if (name === 'strncmp') {
          const n = Math.trunc(asNum(evalExpr(args[2])));
          a = a.slice(0, n);
          b = b.slice(0, n);
        }
        return { handled: true, val: a === b ? 0 : a < b ? -1 : 1 };
      }
      case 'atoi':
        return { handled: true, val: parseInt(asStr(evalExpr(args[0])), 10) || 0 };
      case 'atof':
        return { handled: true, val: parseFloat(asStr(evalExpr(args[0]))) || 0 };
      case 'abs':
      case 'fabs':
        return { handled: true, val: Math.abs(asNum(evalExpr(args[0]))) };
      case 'sqrt':
        return { handled: true, val: Math.sqrt(asNum(evalExpr(args[0]))) };
      case 'pow':
        return { handled: true, val: Math.pow(asNum(evalExpr(args[0])), asNum(evalExpr(args[1]))) };
      case 'sin':
        return { handled: true, val: Math.sin(asNum(evalExpr(args[0]))) };
      case 'cos':
        return { handled: true, val: Math.cos(asNum(evalExpr(args[0]))) };
      case 'tan':
        return { handled: true, val: Math.tan(asNum(evalExpr(args[0]))) };
      case 'asin':
        return { handled: true, val: Math.asin(asNum(evalExpr(args[0]))) };
      case 'acos':
        return { handled: true, val: Math.acos(asNum(evalExpr(args[0]))) };
      case 'atan':
        return { handled: true, val: Math.atan(asNum(evalExpr(args[0]))) };
      case 'log':
        return { handled: true, val: Math.log(asNum(evalExpr(args[0]))) };
      case 'log10':
        return { handled: true, val: Math.log10(asNum(evalExpr(args[0]))) };
      case 'exp':
        return { handled: true, val: Math.exp(asNum(evalExpr(args[0]))) };
      case 'floor':
        return { handled: true, val: Math.floor(asNum(evalExpr(args[0]))) };
      case 'ceil':
        return { handled: true, val: Math.ceil(asNum(evalExpr(args[0]))) };
      case 'round':
        return { handled: true, val: Math.round(asNum(evalExpr(args[0]))) };
      case 'fmod':
        return { handled: true, val: asNum(evalExpr(args[0])) % asNum(evalExpr(args[1])) };
      case 'srand':
        rngSeed = Math.trunc(asNum(evalExpr(args[0]))) || 1;
        return { handled: true, val: 0 };
      case 'rand':
        rngSeed = (rngSeed * 1103515245 + 12345) & 0x7fffffff;
        return { handled: true, val: rngSeed };
      case 'isalpha': {
        const c = String.fromCharCode(asNum(evalExpr(args[0])));
        return { handled: true, val: /[a-zA-Z]/.test(c) ? 1 : 0 };
      }
      case 'isdigit': {
        const c = String.fromCharCode(asNum(evalExpr(args[0])));
        return { handled: true, val: /[0-9]/.test(c) ? 1 : 0 };
      }
      case 'isspace': {
        const c = String.fromCharCode(asNum(evalExpr(args[0])));
        return { handled: true, val: /\s/.test(c) ? 1 : 0 };
      }
      case 'toupper': {
        const c = String.fromCharCode(asNum(evalExpr(args[0]))).toUpperCase();
        return { handled: true, val: c.charCodeAt(0) };
      }
      case 'tolower': {
        const c = String.fromCharCode(asNum(evalExpr(args[0]))).toLowerCase();
        return { handled: true, val: c.charCodeAt(0) };
      }
      case 'exit':
        throw new SignalExit(Math.trunc(asNum(evalExpr(args[0] ?? { kind: 'num', val: 0, isFloat: false }))));
      default:
        return { handled: false, val: 0 };
    }
  };

  const callFunc = (name: string, argVals: RuntimeVal[], depth = 0): RuntimeVal => {
    if (scopes.length > 180 || depth > 180) {
      throw new Error('stack overflow (maximum recursion depth exceeded)');
    }
    const fn = prog.funcs[name];
    if (!fn) throw new Error(`undefined reference to '${name}'`);
    const fnScope: Scope = new Map();
    fn.params.forEach((p, idx) => {
      const passed = argVals[idx] ?? 0;
      fnScope.set(p.name, {
        val: p.isPointer || p.isArray ? passed : coerceType(unref(passed), p.cType),
        cType: p.isPointer ? `${p.cType}*` : p.cType,
      });
    });
    scopes.push(fnScope);
    try {
      execStmt(fn.body);
    } catch (sig) {
      if (sig instanceof SignalReturn) {
        return coerceType(sig.val, fn.returnType);
      }
      throw sig;
    } finally {
      scopes.pop();
    }
    return 0;
  };

  const evalExpr = (expr: Expr): RuntimeVal => {
    tick();
    switch (expr.kind) {
      case 'num': return expr.val;
      case 'str': return expr.val;
      case 'initList': return expr.items.map((it) => unref(evalExpr(it)));
      case 'sizeof': {
        if (expr.targetType.includes('double') || expr.targetType.includes('long')) return 8;
        if (expr.targetType.includes('char') || expr.targetType.includes('bool')) return 1;
        if (expr.targetType.includes('short')) return 2;
        return 4;
      }
      case 'var': {
        const entry = findVar(expr.name);
        if (!entry) throw new Error(`undeclared identifier '${expr.name}'`);
        return entry.val;
      }
      case 'addr': {
        const ref = evalLValueRef(expr.target);
        return { __ref: true, get: ref.get, set: ref.set };
      }
      case 'deref': {
        const ptr = evalExpr(expr.target);
        if (isRef(ptr)) return ptr.get();
        return asNum(ptr);
      }
      case 'index': {
        const arr = unref(evalExpr(expr.arr));
        const idx = Math.trunc(asNum(evalExpr(expr.idx)));
        if (Array.isArray(arr)) return arr[idx] ?? 0;
        if (typeof arr === 'string') return idx < arr.length ? arr.charCodeAt(idx) : 0;
        return 0;
      }
      case 'cast': {
        const v = asNum(evalExpr(expr.arg));
        return coerceType(v, expr.targetType);
      }
      case 'unary': {
        if (expr.op === '++' || expr.op === '--') {
          const ref = evalLValueRef(expr.arg);
          const cur = asNum(ref.get());
          const next = expr.op === '++' ? cur + 1 : cur - 1;
          ref.set(next);
          return expr.prefix ? next : cur;
        }
        const v = asNum(evalExpr(expr.arg));
        if (expr.op === '-') return -v;
        if (expr.op === '+') return +v;
        if (expr.op === '!') return v === 0 ? 1 : 0;
        if (expr.op === '~') return ~Math.trunc(v);
        return v;
      }
      case 'assign': {
        const ref = evalLValueRef(expr.left);
        const r = evalExpr(expr.right);
        if (expr.op === '=') {
          const val = unref(r);
          ref.set(typeof val === 'string' || Array.isArray(val) || isRef(r) ? r : val);
          return unref(ref.get());
        }
        const l = asNum(ref.get());
        const rn = asNum(r);
        let next = rn;
        switch (expr.op) {
          case '+=': next = l + rn; break;
          case '-=': next = l - rn; break;
          case '*=': next = l * rn; break;
          case '/=': next = rn === 0 ? 0 : l / rn; break;
          case '%=': next = rn === 0 ? 0 : Math.trunc(l) % Math.trunc(rn); break;
          case '&=': next = Math.trunc(l) & Math.trunc(rn); break;
          case '|=': next = Math.trunc(l) | Math.trunc(rn); break;
          case '^=': next = Math.trunc(l) ^ Math.trunc(rn); break;
          case '<<=': next = Math.trunc(l) << Math.trunc(rn); break;
          case '>>=': next = Math.trunc(l) >> Math.trunc(rn); break;
        }
        ref.set(next);
        return unref(ref.get());
      }
      case 'ternary':
        return asNum(evalExpr(expr.cond)) !== 0 ? evalExpr(expr.thenE) : evalExpr(expr.elseE);
      case 'binary': {
        if (expr.op === ',') {
          evalExpr(expr.left);
          return evalExpr(expr.right);
        }
        if (expr.op === '&&') {
          return asNum(evalExpr(expr.left)) !== 0 && asNum(evalExpr(expr.right)) !== 0 ? 1 : 0;
        }
        if (expr.op === '||') {
          return asNum(evalExpr(expr.left)) !== 0 || asNum(evalExpr(expr.right)) !== 0 ? 1 : 0;
        }
        const l = asNum(evalExpr(expr.left));
        const r = asNum(evalExpr(expr.right));
        switch (expr.op) {
          case '+': return l + r;
          case '-': return l - r;
          case '*': return l * r;
          case '/': {
            if (r === 0) throw new Error('division by zero');
            return Number.isInteger(l) && Number.isInteger(r) ? Math.trunc(l / r) : l / r;
          }
          case '%': return r === 0 ? 0 : Math.trunc(l) % Math.trunc(r);
          case '==': return l === r ? 1 : 0;
          case '!=': return l !== r ? 1 : 0;
          case '<': return l < r ? 1 : 0;
          case '<=': return l <= r ? 1 : 0;
          case '>': return l > r ? 1 : 0;
          case '>=': return l >= r ? 1 : 0;
          case '&': return Math.trunc(l) & Math.trunc(r);
          case '|': return Math.trunc(l) | Math.trunc(r);
          case '^': return Math.trunc(l) ^ Math.trunc(r);
          case '<<': return Math.trunc(l) << Math.trunc(r);
          case '>>': return Math.trunc(l) >> Math.trunc(r);
          default: return 0;
        }
      }
      case 'call': {
        const builtin = callBuiltin(expr.name, expr.args);
        if (builtin.handled) return builtin.val;
        const vals = expr.args.map((a) => evalExpr(a));
        return callFunc(expr.name, vals, scopes.length);
      }
    }
  };

  const execStmt = (stmt: Stmt) => {
    tick();
    switch (stmt.kind) {
      case 'empty': return;
      case 'block': {
        const scope: Scope = new Map();
        scopes.push(scope);
        try {
          for (const s of stmt.body) execStmt(s);
        } finally {
          scopes.pop();
        }
        return;
      }
      case 'varDecl': {
        const cur = scopes[scopes.length - 1];
        for (const d of stmt.decls) evalDecl(stmt.cType, d, cur);
        return;
      }
      case 'expr':
        evalExpr(stmt.expr);
        return;
      case 'return':
        throw new SignalReturn(stmt.expr ? unref(evalExpr(stmt.expr)) : 0);
      case 'break':
        throw new SignalBreak();
      case 'continue':
        throw new SignalContinue();
      case 'if': {
        if (asNum(evalExpr(stmt.cond)) !== 0) execStmt(stmt.thenS);
        else if (stmt.elseS) execStmt(stmt.elseS);
        return;
      }
      case 'while': {
        while (asNum(evalExpr(stmt.cond)) !== 0) {
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof SignalBreak) break;
            if (sig instanceof SignalContinue) continue;
            throw sig;
          }
        }
        return;
      }
      case 'doWhile': {
        do {
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof SignalBreak) break;
            if (sig instanceof SignalContinue) continue;
            throw sig;
          }
        } while (asNum(evalExpr(stmt.cond)) !== 0);
        return;
      }
      case 'for': {
        const loopScope: Scope = new Map();
        scopes.push(loopScope);
        try {
          if (stmt.init) execStmt(stmt.init);
          while (!stmt.cond || asNum(evalExpr(stmt.cond)) !== 0) {
            try {
              execStmt(stmt.body);
            } catch (sig) {
              if (sig instanceof SignalBreak) break;
              if (sig instanceof SignalContinue) {
                if (stmt.step) evalExpr(stmt.step);
                continue;
              }
              throw sig;
            }
            if (stmt.step) evalExpr(stmt.step);
          }
        } finally {
          scopes.pop();
        }
        return;
      }
      case 'switch': {
        const target = asNum(evalExpr(stmt.expr));
        let matched = false;
        let defIdx = -1;
        for (let i = 0; i < stmt.cases.length; i++) {
          const c = stmt.cases[i];
          if (!c.test) {
            defIdx = i;
            continue;
          }
          if (matched || asNum(evalExpr(c.test)) === target) {
            matched = true;
            try {
              for (const s of c.body) execStmt(s);
            } catch (sig) {
              if (sig instanceof SignalBreak) return;
              throw sig;
            }
          }
        }
        if (!matched && defIdx >= 0) {
          try {
            for (const s of stmt.cases[defIdx].body) execStmt(s);
          } catch (sig) {
            if (sig instanceof SignalBreak) return;
            throw sig;
          }
        }
        return;
      }
    }
  };

  try {
    for (const g of prog.globals) {
      for (const d of g.decls) evalDecl(g.cType, d, globalScope);
    }
    const argv = [filename.replace(/\.c$/, ''), ...(opts.args ?? [])];
    const ret = callFunc('main', [argv.length, argv], 0);
    return {
      ok: true,
      output,
      errors: [],
      exitCode: Math.trunc(asNum(ret)),
    };
  } catch (err) {
    if (err instanceof SignalNeedsInput) {
      return {
        ok: true,
        output,
        errors: [],
        exitCode: 0,
        needsInput: true,
      };
    }
    if (err instanceof SignalExit) {
      return {
        ok: true,
        output,
        errors: [],
        exitCode: err.code,
      };
    }
    return {
      ok: false,
      output,
      errors: [{ line: 1, col: 1, message: err instanceof Error ? err.message : 'runtime error' }],
      exitCode: 1,
    };
  }
}
