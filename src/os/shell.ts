import { OS_INFO, WALLPAPERS } from './constants';
import {
  getUpdatablePackages,
  loadPackageState,
  savePackageState,
  UBUNTU_PACKAGES,
} from './packages';
import { compileC, runCSource } from './cRuntime';
import type { AppId, OsSettings, VfsMap, WindowState } from './types';
import {
  applyUsernameToVfs,
  baseName,
  copyNodeRecursive,
  deleteNodeRecursive,
  ensureDirPath,
  formatBytes,
  formatShortDate,
  getNodeSize,
  getVfsStats,
  HOME_DIR,
  isImageNode,
  listChildren,
  moveNodeRecursive,
  normalizePath,
  parentPath,
  upsertFile,
  validateUsername,
} from './vfs';

export interface TermLine {
  id: string;
  text: string;
  tone?: 'normal' | 'muted' | 'error' | 'accent' | 'success' | 'prompt';
}

export interface PendingInteractiveC {
  filename: string;
  source: string;
  args: string[];
  accumulatedInput: string;
  printedLen: number;
}

export interface ShellContext {
  vfs: VfsMap;
  cwd: string;
  env: Record<string, string>;
  history: string[];
  settings: OsSettings;
  windows: WindowState[];
  bootTime: number;
}

export interface ShellEffects {
  clear?: boolean;
  clearHistory?: boolean;
  exit?: boolean;
  openApp?: { appId: AppId; launchData?: Record<string, string> };
  power?: 'locked' | 'booting' | 'shutdown';
  updateSettings?: Partial<OsSettings>;
  closeWindowId?: string;
  pendingC?: PendingInteractiveC;
}

export interface ShellResult {
  lines: TermLine[];
  vfs: VfsMap;
  cwd: string;
  env: Record<string, string>;
  effects: ShellEffects;
}

let lineSeq = 1;
const mkLine = (text: string, tone: TermLine['tone'] = 'normal'): TermLine => ({
  id: `l-${lineSeq++}`,
  text,
  tone,
});

export const AVAILABLE_COMMANDS = [
  'alias', 'apt', 'apt-get', 'arch', 'awk', 'base64', 'basename', 'bash', 'bc', 'cal', 'calc',
  'cat', 'cc', 'cd', 'chmod', 'chown', 'clang', 'clear', 'cls', 'code', 'command',
  'cp', 'curl', 'cut', 'date', 'df', 'diff', 'dig', 'dirname', 'dmesg', 'dpkg', 'du',
  'echo', 'egrep', 'env', 'exit', 'export', 'expr', 'factor', 'false', 'fastfetch',
  'file', 'find', 'fold', 'free', 'gcc', 'gedit', 'grep', 'groups', 'head', 'help',
  'hexdump', 'history', 'hostname', 'htop', 'id', 'ifconfig', 'ip', 'journalctl',
  'kill', 'killall', 'la', 'last', 'll', 'ln', 'lock', 'ls', 'lsblk', 'lscpu', 'lsb_release',
  'lsmem', 'make', 'man', 'md5sum', 'mkdir', 'mv', 'nano', 'neofetch', 'netstat',
  'nl', 'node', 'nproc', 'nslookup', 'open', 'pacman', 'pgrep', 'ping', 'pkill',
  'printenv', 'printf', 'ps', 'pwd', 'python3', 'readlink', 'realpath', 'reboot',
  'rev', 'rm', 'rmdir', 'sed', 'seq', 'setuser', 'sh', 'sha256sum', 'shutdown', 'sleep', 'snap',
  'sort', 'source', 'ss', 'stat', 'strings', 'sudo', 'systemctl', 'tac', 'tail',
  'tar', 'tcc', 'tee', 'test', 'theme', 'time', 'top', 'touch', 'tr', 'tree',
  'true', 'type', 'ufw', 'uname', 'uniq', 'unset', 'uptime', 'usermod', 'users', 'vi', 'vim', 'w',
  'wallpaper', 'wc', 'wget', 'which', 'who', 'whoami', 'xargs', 'xxd', 'yes',
];

const MAN_PAGES: Record<string, string> = {
  gcc: 'gcc [flags] [-o output] <file.c> — Compile a C program into an executable binary in the VFS.',
  cc: 'cc [-o output] <file.c> — Alias for gcc C compiler.',
  make: 'make [target] — Read Makefile in current directory and execute target recipes.',
  ls: 'ls [-laShRr] [path] — List directory contents (-a hidden, -l long, -h human, -R recursive, -S size).',
  cd: 'cd [dir] — Change working directory (supports ~, .., -).',
  pwd: 'pwd — Print current working directory.',
  mkdir: 'mkdir [-p] <dir...> — Create directories.',
  rmdir: 'rmdir <dir...> — Remove empty directories.',
  touch: 'touch <file...> — Create empty files or update timestamps.',
  cat: 'cat [-n] <file...> — Print file contents (-n numbers lines).',
  tac: 'tac [file] — Print file lines in reverse order.',
  nl: 'nl [file] — Number lines of a file or stdin.',
  head: 'head [-n count] [file] — Output first lines (default 10).',
  tail: 'tail [-n count] [file] — Output last lines (default 10).',
  cp: 'cp [-r] <src> <dest> — Copy files or directories.',
  mv: 'mv <src> <dest> — Move or rename files and directories.',
  rm: 'rm [-rf] <path...> — Remove files or directories.',
  du: 'du [-sh] [path] — Estimate file/directory space usage.',
  diff: 'diff <file1> <file2> — Compare two files line by line.',
  grep: 'grep [-invcrE] <pattern> [file] — Search lines matching pattern.',
  sed: "sed 's/old/new/[g]' [file] — Stream editor for text substitution.",
  awk: "awk [-F sep] '{print $1}' [file] — Pattern scanning and field extraction.",
  cut: 'cut -d<delim> -f<fields> [file] — Extract selected columns from lines.',
  tr: 'tr [-d] <set1> [set2] — Translate or delete characters from stdin.',
  sort: 'sort [-rnu] [file] — Sort lines (-r reverse, -n numeric, -u unique).',
  uniq: 'uniq [-cd] [file] — Filter adjacent duplicate lines (-c count, -d duplicates).',
  wc: 'wc [-lwc] [file] — Count lines, words, and bytes.',
  tree: 'tree [dir] — Display directory contents as a tree.',
  tar: 'tar -cf archive.tar <files> | -tf archive.tar | -xf archive.tar — Create, list, or extract VFS archives.',
  systemctl: 'systemctl [status|list-units|start|stop|restart] [unit] — Inspect or manage services.',
  apt: 'apt [update|upgrade|list|search|install|remove] [pkg] — Manage Ubuntu packages synced with App Center.',
  snap: 'snap [list|find|install|remove|refresh] [pkg] — Manage snap packages synced with App Center.',
  dpkg: 'dpkg -l — List installed Debian packages.',
  lsb_release: 'lsb_release [-a|-d|-r|-c] — Print distribution release information.',
  ufw: 'ufw [status|enable|disable] — Manage Uncomplicated Firewall.',
  setuser: 'setuser <new_username> — Change active Linux username and update /etc/passwd.',
  usermod: 'usermod -l <new_username> — Rename the active user account.',
  open: 'open <file|app|store> — Open a file in Editor/Viewer/Browser or launch an app.',
  nano: 'nano <file> — Open a file in Text Editor.',
  vim: 'vim <file> — Open a file in Text Editor.',
  neofetch: 'neofetch — Display Open Source OS system summary.',
  sha256sum: 'sha256sum <file> — Compute SHA-256 checksum using Web Crypto/hash.',
  hexdump: 'hexdump [file] — Display hexadecimal + ASCII byte dump.',
  theme: 'theme <dark|light> — Switch desktop theme.',
  wallpaper: 'wallpaper [id] — List or set desktop wallpaper.',
  ps: 'ps [aux] — List running processes.',
  kill: 'kill <pid> — Terminate an application process by PID.',
  chmod: 'chmod <mode> <path> — Change file permissions (+x, 755, 644).',
  sh: 'sh <script.sh> — Execute shell script from VFS.',
  python3: 'python3 <script.py> — Execute basic Python script.',
};

function fastHashHex(input: string, len: number): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  let out = '';
  for (let k = 0; out.length < len; k++) {
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    out += ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
    h1 += k;
  }
  return out.slice(0, len);
}

function expandVars(input: string, env: Record<string, string>, ctx: ShellContext): string {
  return input
    .replace(/\$\(([^)]+)\)/g, (_, inner: string) => {
      const res = executeCommandLine(inner.trim(), ctx);
      return res.lines.map((l) => l.text).join(' ').trim();
    })
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, k: string) => env[k] ?? '')
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, k: string) => env[k] ?? '');
}

function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escape = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

function splitSegments(input: string, sep: string): string[] {
  const segments: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escape = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (input.startsWith(sep, i)) {
      segments.push(current);
      current = '';
      i += sep.length - 1;
      continue;
    }
    current += ch;
  }
  segments.push(current);
  return segments;
}

function safeEvalArithmetic(expr: string): string | null {
  const normalized = expr
    .replace(/\bsqrt\(/g, 'Math.sqrt(')
    .replace(/\bsin\(/g, 'Math.sin(')
    .replace(/\bcos\(/g, 'Math.cos(')
    .replace(/\btan\(/g, 'Math.tan(')
    .replace(/\blog\(/g, 'Math.log(')
    .replace(/\babs\(/g, 'Math.abs(')
    .replace(/\bpow\(/g, 'Math.pow(')
    .replace(/\bpi\b/gi, 'Math.PI')
    .replace(/\^/g, '**');
  const safeCheck = normalized.replace(/Math\.(sqrt|sin|cos|tan|log|abs|pow|PI)/g, '');
  if (/[^0-9+\-*/().%\s,]/.test(safeCheck)) return null;
  try {
    const fn = new Function(`"use strict"; return (${normalized});`);
    const result = fn();
    if (typeof result === 'number' && Number.isFinite(result)) {
      return Number.isInteger(result) ? String(result) : String(Number(result.toFixed(8)));
    }
    return null;
  } catch {
    return null;
  }
}

function buildProcessList(windows: WindowState[], username: string) {
  const base: Array<{
    pid: number;
    user: string;
    cpu: string;
    mem: string;
    stat: string;
    cmd: string;
    windowId?: string;
  }> = [
    { pid: 1, user: 'root', cpu: '0.1', mem: '0.3', stat: 'Ss', cmd: '/sbin/init systemd' },
    { pid: 118, user: 'root', cpu: '0.0', mem: '0.2', stat: 'Ss', cmd: '/usr/lib/systemd-journald' },
    { pid: 245, user: 'root', cpu: '0.2', mem: '0.4', stat: 'Ssl', cmd: '/usr/sbin/NetworkManager' },
    { pid: 412, user: username, cpu: '1.4', mem: '2.1', stat: 'Ssl', cmd: '/usr/bin/os-compositor' },
    { pid: 488, user: username, cpu: '0.3', mem: '0.8', stat: 'Ssl', cmd: '/usr/bin/pipewire' },
  ];
  const appProcs = windows.map((w, idx) => ({
    pid: 1000 + idx * 17 + (w.appId.charCodeAt(0) % 10),
    user: username,
    cpu: w.appId === 'monitor' ? '2.4' : w.appId === 'browser' ? '3.1' : '0.6',
    mem: w.appId === 'browser' ? '4.8' : w.appId === 'editor' ? '1.9' : '1.1',
    stat: w.minimized ? 'S' : 'Rl',
    cmd: `/usr/bin/osos-${w.appId}`,
    windowId: w.id,
  }));
  return [...base, ...appProcs];
}

function modeStringToPermissions(mode: string, isDir: boolean): string {
  if (/^[0-7]{3}$/.test(mode)) {
    const map = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'];
    return (isDir ? 'd' : '-') + mode.split('').map((d) => map[Number(d)]).join('');
  }
  if (mode === '+x') return isDir ? 'drwxr-xr-x' : '-rwxr-xr-x';
  if (mode === '-x') return isDir ? 'drwxr-xr-x' : '-rw-r--r--';
  return isDir ? 'drwxr-xr-x' : '-rw-r--r--';
}

function formatDateWithPattern(d: Date, fmt: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return fmt
    .replace(/%Y/g, String(d.getFullYear()))
    .replace(/%m/g, pad(d.getMonth() + 1))
    .replace(/%d/g, pad(d.getDate()))
    .replace(/%H/g, pad(d.getHours()))
    .replace(/%M/g, pad(d.getMinutes()))
    .replace(/%S/g, pad(d.getSeconds()))
    .replace(/%F/g, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)
    .replace(/%T/g, `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`)
    .replace(/%s/g, String(Math.floor(d.getTime() / 1000)));
}

function dirTotalBytes(vfs: VfsMap, dirPath: string): number {
  const prefix = dirPath === '/' ? '/' : `${dirPath}/`;
  let total = 0;
  for (const node of Object.values(vfs)) {
    if (node.path === dirPath || node.path.startsWith(prefix)) {
      if (node.type === 'file') total += getNodeSize(vfs, node);
    }
  }
  return total;
}

export function executeCommandLine(rawInput: string, initialCtx: ShellContext): ShellResult {
  let state: ShellContext = {
    ...initialCtx,
    vfs: initialCtx.vfs,
    env: { ...initialCtx.env },
  };
  const allLines: TermLine[] = [];
  const effects: ShellEffects = {};

  const statements = splitSegments(rawInput, ';')
    .flatMap((seg) => splitSegments(seg, '&&'))
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    let cmdPart = stmt;
    let redirectTarget: string | null = null;
    let redirectAppend = false;

    const appendParts = splitSegments(stmt, '>>');
    if (appendParts.length === 2) {
      cmdPart = appendParts[0].trim();
      redirectTarget = appendParts[1].trim();
      redirectAppend = true;
    } else {
      const writeParts = splitSegments(stmt, '>');
      if (writeParts.length === 2) {
        cmdPart = writeParts[0].trim();
        redirectTarget = writeParts[1].trim();
        redirectAppend = false;
      }
    }

    // Handle input redirection (< file)
    let initialStdin: string[] | null = null;
    const inParts = splitSegments(cmdPart, '<');
    if (inParts.length === 2) {
      cmdPart = inParts[0].trim();
      const inFile = normalizePath(inParts[1].trim().replace(/^["']|["']$/g, ''), state.cwd);
      const inNode = state.vfs[inFile];
      if (!inNode || inNode.type !== 'file') {
        allLines.push(mkLine(`bash: ${inParts[1].trim()}: No such file or directory`, 'error'));
        continue;
      }
      initialStdin = (inNode.content ?? '').replace(/\n$/, '').split('\n');
    }

    const stages = splitSegments(cmdPart, '|').map((s) => s.trim()).filter(Boolean);
    let pipedLines: string[] | null = initialStdin;
    let stageOutput: TermLine[] = [];
    let failed = false;

    for (const stage of stages) {
      const expanded = expandVars(stage, state.env, state);
      const tokens = tokenize(expanded);
      if (tokens.length === 0) continue;

      const res = runSingleCommand(tokens, state, pipedLines);
      state = {
        ...state,
        vfs: res.vfs,
        cwd: res.cwd,
        env: res.env,
      };
      Object.assign(effects, res.effects);
      stageOutput = res.lines;
      if (res.lines.some((l) => l.tone === 'error') && res.lines.length > 0) {
        failed = true;
      }
      pipedLines = res.lines.map((l) => l.text);
      if (res.effects.pendingC) break;
    }

    if (redirectTarget) {
      const destPath = normalizePath(redirectTarget.replace(/^["']|["']$/g, ''), state.cwd);
      const text = stageOutput.map((l) => l.text).join('\n') + (stageOutput.length ? '\n' : '');
      const existing = state.vfs[destPath];
      if (existing && existing.type === 'dir') {
        allLines.push(mkLine(`bash: ${redirectTarget}: Is a directory`, 'error'));
      } else {
        state.vfs = upsertFile(state.vfs, destPath, text, {
          append: redirectAppend,
          owner: state.settings.username,
        });
      }
    } else {
      allLines.push(...stageOutput);
    }

    if (effects.pendingC) break;
    if (failed && stmt !== statements[statements.length - 1] && rawInput.includes('&&')) {
      break;
    }
  }

  return {
    lines: allLines,
    vfs: state.vfs,
    cwd: state.cwd,
    env: state.env,
    effects,
  };
}

function formatCOutputLines(output: string): TermLine[] {
  if (!output) return [];
  const trimmed = output.endsWith('\n') ? output.slice(0, -1) : output;
  return trimmed.split('\n').map((l) => mkLine(l));
}

function executeCProgram(
  filename: string,
  source: string,
  args: string[],
  stdin: string[] | null,
): { lines: TermLine[]; pendingC?: PendingInteractiveC } {
  const hasStdin = stdin !== null;
  const res = runCSource(source, {
    filename,
    args,
    stdin: hasStdin ? stdin.join('\n') : undefined,
  });
  const lines = formatCOutputLines(res.output);

  if (res.needsInput) {
    return {
      lines,
      pendingC: {
        filename,
        source,
        args,
        accumulatedInput: hasStdin ? stdin.join('\n') : '',
        printedLen: res.output.length,
      },
    };
  }

  if (!res.ok) {
    for (const err of res.errors) {
      lines.push(mkLine(`${filename}:${err.line}:${err.col}: runtime error: ${err.message}`, 'error'));
    }
  }
  return { lines };
}

function runSingleCommand(
  tokens: string[],
  ctx: ShellContext,
  stdin: string[] | null,
): ShellResult {
  const cmd = tokens[0];
  const args = tokens.slice(1);
  let vfs = ctx.vfs;
  let cwd = ctx.cwd;
  const env = { ...ctx.env };
  const effects: ShellEffects = {};
  const lines: TermLine[] = [];

  const done = (out = lines): ShellResult => ({ lines: out, vfs, cwd, env, effects });

  // Execute compiled C binary or shell script directly via ./bin or /path/bin
  if (cmd.startsWith('./') || cmd.startsWith('/')) {
    const execPath = normalizePath(cmd, cwd);
    const node = vfs[execPath];
    if (!node) {
      lines.push(mkLine(`bash: ${cmd}: No such file or directory`, 'error'));
      return done();
    }
    if (node.type === 'dir') {
      lines.push(mkLine(`bash: ${cmd}: Is a directory`, 'error'));
      return done();
    }
    if (node.cSource) {
      const cExec = executeCProgram(node.name, node.cSource, args, stdin);
      if (cExec.pendingC) effects.pendingC = cExec.pendingC;
      return done(cExec.lines);
    }
    if (node.name.endsWith('.c')) {
      lines.push(mkLine(`bash: ${cmd}: compile first with 'gcc ${node.name} -o ${node.name.slice(0, -2)}'`, 'error'));
      return done();
    }
    return runScriptContent(node.content ?? '', ctx);
  }

  switch (cmd) {
    case 'help': {
      lines.push(mkLine('Open Source OS Shell — Available Categories', 'accent'));
      lines.push(mkLine('  C / Dev:    gcc, cc, clang, make, python3, node, sh, nano, vim, code'));
      lines.push(mkLine('  Ubuntu:     apt, snap, dpkg, lsb_release, ufw, systemctl, sudo'));
      lines.push(mkLine('  Files:      ls, cd, pwd, mkdir, rmdir, touch, cp, mv, rm, ln, chmod, chown, du, df, tree, find'));
      lines.push(mkLine('  Text:       cat, tac, nl, head, tail, grep, sed, awk, cut, tr, diff, sort, uniq, wc, tee, xargs, rev, fold'));
      lines.push(mkLine('  Checksum:   sha256sum, md5sum, base64, hexdump/xxd, strings, tar'));
      lines.push(mkLine('  System:     neofetch, uname, arch, nproc, lscpu, lsblk, lsmem, free, uptime, ps, pgrep, pkill, kill, dmesg, journalctl'));
      lines.push(mkLine('  Network:    ip, ifconfig, ping, curl, wget, ss, netstat, nslookup, dig'));
      lines.push(mkLine('  Desktop:    open <file|app|store>, theme <dark|light>, wallpaper [id], top/htop, lock, reboot, shutdown'));
      lines.push(mkLine("Try: cd ~/Projects && gcc main.c -o main && ./main", 'muted'));
      return done();
    }

    case 'gcc':
    case 'cc':
    case 'clang':
    case 'tcc': {
      if (args.includes('--version') || args.includes('-v')) {
        lines.push(mkLine(`${cmd} (Open Source OS 14.2.0) 14.2.0`));
        lines.push(mkLine('Target: x86_64-linux-opensource (in-browser C engine)', 'muted'));
        return done();
      }
      let outName = 'a.out';
      const sources: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-o' && args[i + 1]) {
          outName = args[++i];
        } else if (a.startsWith('-o') && a.length > 2) {
          outName = a.slice(2);
        } else if (!a.startsWith('-')) {
          sources.push(a);
        }
      }
      if (sources.length === 0) {
        lines.push(mkLine(`${cmd}: fatal error: no input files`, 'error'));
        return done();
      }
      const srcPath = normalizePath(sources[0], cwd);
      const srcNode = vfs[srcPath];
      if (!srcNode || srcNode.type !== 'file') {
        lines.push(mkLine(`${cmd}: error: ${sources[0]}: No such file or directory`, 'error'));
        return done();
      }
      const srcCode = srcNode.content ?? '';
      const compiled = compileC(srcCode, srcNode.name);
      if (!compiled.ok) {
        for (const err of compiled.errors) {
          lines.push(mkLine(`${srcNode.name}:${err.line}:${err.col}: error: ${err.message}`, 'error'));
        }
        return done();
      }
      const outPath = normalizePath(outName, cwd);
      const now = Date.now();
      const parent = parentPath(outPath);
      vfs = ensureDirPath(vfs, parent, ctx.settings.username);
      vfs = {
        ...vfs,
        [outPath]: {
          path: outPath,
          name: baseName(outPath),
          type: 'file',
          content: `[ELF 64-bit LSB executable — compiled from ${srcNode.name}]\nRun with: ./${baseName(outPath)}\n`,
          cSource: srcCode,
          mime: 'application/x-executable',
          permissions: '-rwxr-xr-x',
          owner: ctx.settings.username,
          group: ctx.settings.username,
          createdAt: now,
          modifiedAt: now,
        },
      };
      return done();
    }

    case 'make': {
      const mkPath = normalizePath('Makefile', cwd);
      const mkNode = vfs[mkPath];
      if (!mkNode || mkNode.type !== 'file') {
        lines.push(mkLine('make: *** No targets specified and no makefile found.  Stop.', 'error'));
        return done();
      }
      const rawLines = (mkNode.content ?? '').split('\n');
      const vars: Record<string, string> = {};
      const targets: Record<string, { deps: string[]; cmds: string[] }> = {};
      let currentTarget: string | null = null;
      let firstTarget: string | null = null;

      for (const rl of rawLines) {
        if (!rl.trim() || rl.trim().startsWith('#')) continue;
        if (/^\s/.test(rl) && currentTarget) {
          targets[currentTarget].cmds.push(rl.trim());
          continue;
        }
        const varMatch = rl.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
        if (varMatch) {
          vars[varMatch[1]] = varMatch[2].trim();
          continue;
        }
        const tgtMatch = rl.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
        if (tgtMatch) {
          currentTarget = tgtMatch[1];
          if (!firstTarget) firstTarget = currentTarget;
          targets[currentTarget] = { deps: tgtMatch[2].trim().split(/\s+/).filter(Boolean), cmds: [] };
        }
      }

      const requested = args[0] ?? firstTarget;
      if (!requested || !targets[requested]) {
        lines.push(mkLine(`make: *** No rule to make target '${requested ?? ''}'.  Stop.`, 'error'));
        return done();
      }

      const runTarget = (name: string, visited = new Set<string>()) => {
        if (visited.has(name) || !targets[name]) return;
        visited.add(name);
        for (const dep of targets[name].deps) {
          if (targets[dep]) runTarget(dep, visited);
        }
        for (const rawCmd of targets[name].cmds) {
          const expanded = rawCmd.replace(/\$\(([A-Za-z_][A-Za-z0-9_]*)\)/g, (_, k: string) => vars[k] ?? env[k] ?? '');
          lines.push(mkLine(expanded, 'muted'));
          const sub = executeCommandLine(expanded, { ...ctx, vfs, cwd, env });
          vfs = sub.vfs;
          cwd = sub.cwd;
          lines.push(...sub.lines);
        }
      };
      runTarget(requested);
      return done();
    }

    case 'code': {
      const target = args[0];
      if (!target) {
        effects.openApp = { appId: 'ide' };
        lines.push(mkLine('Opening Code Studio...', 'accent'));
        return done();
      }
      const resolved = normalizePath(target, cwd);
      if (!vfs[resolved]) {
        vfs = upsertFile(vfs, resolved, '', { owner: ctx.settings.username });
      }
      effects.openApp = { appId: 'ide', launchData: { path: resolved } };
      lines.push(mkLine(`Opening ${resolved} in Code Studio...`, 'accent'));
      return done();
    }

    case 'nano':
    case 'vim':
    case 'vi':
    case 'gedit': {
      const target = args[0];
      if (!target) {
        effects.openApp = { appId: 'editor' };
        lines.push(mkLine('Opening Text Editor...', 'accent'));
        return done();
      }
      const resolved = normalizePath(target, cwd);
      if (!vfs[resolved]) {
        vfs = upsertFile(vfs, resolved, '', { owner: ctx.settings.username });
      }
      effects.openApp = { appId: 'editor', launchData: { path: resolved } };
      lines.push(mkLine(`Opening ${resolved} in Text Editor...`, 'accent'));
      return done();
    }

    case 'man': {
      const topic = args[0];
      if (!topic) lines.push(mkLine('What manual page do you want? Try: man gcc', 'muted'));
      else if (MAN_PAGES[topic]) lines.push(mkLine(MAN_PAGES[topic]));
      else lines.push(mkLine(`No manual entry for ${topic}`, 'error'));
      return done();
    }

    case 'clear':
    case 'cls':
      effects.clear = true;
      return done();

    case 'exit':
      effects.exit = true;
      return done();

    case 'lock':
      effects.power = 'locked';
      return done();

    case 'reboot':
      effects.power = 'booting';
      return done();

    case 'shutdown':
      effects.power = 'shutdown';
      return done();

    case 'true':
      return done();

    case 'false':
      lines.push(mkLine('', 'normal'));
      return done();

    case 'sleep':
      return done();

    case 'pwd':
      lines.push(mkLine(cwd));
      return done();

    case 'whoami':
      lines.push(mkLine(ctx.settings.username));
      return done();

    case 'setuser':
    case 'usermod': {
      const targetName =
        cmd === 'usermod'
          ? (() => {
              const lIdx = args.indexOf('-l');
              return lIdx >= 0 ? args[lIdx + 1] : undefined;
            })()
          : args[0];
      if (!targetName) {
        lines.push(
          mkLine(
            cmd === 'usermod'
              ? 'Usage: usermod -l <new_username>'
              : 'Usage: setuser <new_username>',
            'muted',
          ),
        );
        return done();
      }
      const check = validateUsername(targetName);
      if (!check.ok) {
        lines.push(mkLine(`${cmd}: ${check.error}`, 'error'));
        return done();
      }
      vfs = applyUsernameToVfs(vfs, ctx.settings.username, check.value);
      effects.updateSettings = { username: check.value };
      lines.push(mkLine(`Username updated to ${check.value}`, 'success'));
      return done();
    }

    case 'users':
      lines.push(mkLine(ctx.settings.username));
      return done();

    case 'groups':
      lines.push(mkLine(`${ctx.settings.username} sudo users video audio docker`));
      return done();

    case 'id': {
      const u = ctx.settings.username;
      lines.push(mkLine(`uid=1000(${u}) gid=1000(${u}) groups=1000(${u}),27(sudo),100(users)`));
      return done();
    }

    case 'who':
    case 'w': {
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      lines.push(mkLine(`${ctx.settings.username}  tty1         ${now} (local)`));
      return done();
    }

    case 'last': {
      lines.push(mkLine(`${ctx.settings.username}  pts/0        local            ${new Date().toDateString()} - still logged in`));
      return done();
    }

    case 'hostname': {
      if (args[0]) {
        const cleaned = args[0].replace(/[^a-zA-Z0-9-]/g, '') || 'opensource';
        effects.updateSettings = { hostname: cleaned };
        vfs = upsertFile(vfs, '/etc/hostname', `${cleaned}\n`, { owner: 'root' });
        lines.push(mkLine(`Hostname updated to ${cleaned}`, 'success'));
      } else {
        lines.push(mkLine(ctx.settings.hostname));
      }
      return done();
    }

    case 'arch':
      lines.push(mkLine(OS_INFO.arch));
      return done();

    case 'nproc':
      lines.push(mkLine('8'));
      return done();

    case 'uname': {
      const flag = args[0] ?? '-s';
      if (flag.includes('a')) {
        lines.push(mkLine(`Linux ${ctx.settings.hostname} ${OS_INFO.kernel} #1 SMP PREEMPT_DYNAMIC ${OS_INFO.arch} GNU/Linux`));
      } else if (flag.includes('r')) lines.push(mkLine(OS_INFO.kernel));
      else if (flag.includes('n')) lines.push(mkLine(ctx.settings.hostname));
      else if (flag.includes('m')) lines.push(mkLine(OS_INFO.arch));
      else lines.push(mkLine('Linux'));
      return done();
    }

    case 'date': {
      const fmtArg = args.find((a) => a.startsWith('+'));
      lines.push(mkLine(fmtArg ? formatDateWithPattern(new Date(), fmtArg.slice(1)) : new Date().toString()));
      return done();
    }

    case 'cal': {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth();
      const monthLabel = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      const firstDay = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      lines.push(mkLine(`   ${monthLabel}`, 'accent'));
      lines.push(mkLine('Su Mo Tu We Th Fr Sa', 'muted'));
      let row = '   '.repeat(firstDay);
      for (let d = 1; d <= daysInMonth; d++) {
        row += String(d).padStart(2, ' ') + ' ';
        if ((firstDay + d) % 7 === 0 || d === daysInMonth) {
          lines.push(mkLine(row.trimEnd()));
          row = '';
        }
      }
      return done();
    }

    case 'uptime': {
      const secs = Math.max(1, Math.floor((Date.now() - ctx.bootTime) / 1000));
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = secs % 60;
      const clock = new Date().toLocaleTimeString(undefined, { hour12: false });
      lines.push(mkLine(` ${clock} up ${h > 0 ? `${h}h ` : ''}${m}m ${s}s,  1 user,  load average: 0.24, 0.31, 0.27`));
      return done();
    }

    case 'free': {
      const appMB = ctx.windows.length * 145;
      const used = 1840 + appMB;
      const total = OS_INFO.memoryTotalMB;
      const avail = total - used;
      lines.push(mkLine('               total        used        free      shared  buff/cache   available', 'muted'));
      if (args.includes('-h')) {
        lines.push(mkLine(`Mem:            16Gi       ${(used / 1024).toFixed(1)}Gi       ${((avail - 2400) / 1024).toFixed(1)}Gi       180Mi       2.4Gi       ${(avail / 1024).toFixed(1)}Gi`));
        lines.push(mkLine('Swap:          4.0Gi          0B       4.0Gi'));
      } else {
        lines.push(mkLine(`Mem:        ${String(total).padStart(8)}    ${String(used).padStart(8)}    ${String(avail - 2400).padStart(8)}         180        2400    ${String(avail).padStart(8)}`));
      }
      return done();
    }

    case 'df': {
      const stats = getVfsStats(vfs);
      const usedMB = Math.max(4.2, stats.usedBytes / (1024 * 1024) + 12.4);
      lines.push(mkLine('Filesystem      Size  Used Avail Use% Mounted on', 'muted'));
      lines.push(mkLine(`/dev/nvme0n1p2   64G   14G   50G  22% /`));
      lines.push(mkLine(`/dev/vfs-home   512M  ${usedMB.toFixed(1)}M  ${(512 - usedMB).toFixed(1)}M   ${Math.max(1, Math.round((usedMB / 512) * 100))}% ${HOME_DIR}`));
      lines.push(mkLine('tmpfs           8.0G   12M  8.0G   1% /tmp'));
      return done();
    }

    case 'du': {
      const human = args.includes('-h') || args.includes('-sh');
      const summarize = args.includes('-s') || args.includes('-sh');
      const target = normalizePath(args.find((a) => !a.startsWith('-')) ?? cwd, cwd);
      const node = vfs[target];
      if (!node) {
        lines.push(mkLine(`du: cannot access '${target}': No such file or directory`, 'error'));
        return done();
      }
      const fmt = (b: number) => (human ? formatBytes(b) : `${Math.ceil(b / 1024)}K`);
      if (summarize || node.type === 'file') {
        const bytes = node.type === 'file' ? getNodeSize(vfs, node) : dirTotalBytes(vfs, target);
        lines.push(mkLine(`${fmt(bytes).padEnd(8)} ${target}`));
      } else {
        for (const child of listChildren(vfs, target, false)) {
          const bytes = child.type === 'file' ? getNodeSize(vfs, child) : dirTotalBytes(vfs, child.path);
          lines.push(mkLine(`${fmt(bytes).padEnd(8)} ${child.path}`));
        }
        lines.push(mkLine(`${fmt(dirTotalBytes(vfs, target)).padEnd(8)} ${target}`));
      }
      return done();
    }

    case 'lscpu':
      lines.push(mkLine(`Architecture:             ${OS_INFO.arch}`));
      lines.push(mkLine('CPU(s):                   8'));
      lines.push(mkLine('Model name:               Virtual Processor'));
      lines.push(mkLine('Thread(s) per core:       2'));
      lines.push(mkLine('Core(s) per socket:       4'));
      lines.push(mkLine('CPU max MHz:              3600.0000'));
      return done();

    case 'lsblk':
      lines.push(mkLine('NAME        MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS', 'muted'));
      lines.push(mkLine('nvme0n1     259:0    0   64G  0 disk'));
      lines.push(mkLine('├─nvme0n1p1 259:1    0  512M  0 part /boot/efi'));
      lines.push(mkLine('└─nvme0n1p2 259:2    0 63.5G  0 part /'));
      return done();

    case 'lsmem':
      lines.push(mkLine('RANGE                                 SIZE  STATE REMOVABLE BLOCK', 'muted'));
      lines.push(mkLine('0x0000000000000000-0x00000003ffffffff  16G online       yes   0-127'));
      return done();

    case 'dmesg':
    case 'journalctl': {
      const log = vfs['/var/log/boot.log']?.content ?? '';
      log.trimEnd().split('\n').forEach((l) => lines.push(mkLine(l, 'muted')));
      return done();
    }

    case 'systemctl': {
      const action = args[0] ?? 'list-units';
      const unit = args[1] ?? '';
      const services = [
        ['systemd-journald.service', 'active (running)', 'Journal Service'],
        ['NetworkManager.service', 'active (running)', 'Network Manager'],
        ['pipewire.service', 'active (running)', 'PipeWire Multimedia'],
        ['os-compositor.service', 'active (running)', 'Open Source OS Wayland Compositor'],
        ['sshd.service', 'active (running)', 'OpenSSH Daemon'],
      ];
      if (action === 'status' && unit) {
        const match = services.find(([s]) => s.startsWith(unit));
        if (!match) lines.push(mkLine(`Unit ${unit}.service could not be found.`, 'error'));
        else {
          lines.push(mkLine(`● ${match[0]} - ${match[2]}`, 'accent'));
          lines.push(mkLine(`   Active: ${match[1]}`, match[1].includes('active (running)') ? 'success' : 'muted'));
        }
      } else if (action === 'restart' || action === 'start' || action === 'stop') {
        lines.push(mkLine(`${action}ed ${unit || 'service'}.`, 'success'));
      } else {
        lines.push(mkLine('UNIT                         ACTIVE            DESCRIPTION', 'muted'));
        services.forEach(([n, st, d]) => lines.push(mkLine(`${n.padEnd(28)} ${st.padEnd(17)} ${d}`)));
      }
      return done();
    }

    case 'apt':
    case 'apt-get':
    case 'pacman': {
      const state = loadPackageState();
      const sub = args[0] ?? 'list';
      if (sub === 'update') {
        const updates = getUpdatablePackages(state);
        lines.push(mkLine('Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease', 'muted'));
        lines.push(mkLine('Hit:2 http://security.ubuntu.com/ubuntu noble-security InRelease', 'muted'));
        lines.push(mkLine('Reading package lists... Done', 'success'));
        if (updates.length > 0) {
          lines.push(mkLine(`${updates.length} packages can be upgraded. Run 'apt list --upgradable' or 'apt upgrade'.`, 'accent'));
        } else {
          lines.push(mkLine('All packages are up to date.', 'success'));
        }
      } else if (sub === 'upgrade') {
        const updates = getUpdatablePackages(state);
        if (updates.length === 0) {
          lines.push(mkLine('0 upgraded, 0 newly installed, 0 to remove.', 'success'));
        } else {
          const nextVersions = { ...state.versions };
          for (const p of updates) {
            nextVersions[p.id] = p.latestVersion;
            lines.push(mkLine(`Unpacking ${p.id} (${p.latestVersion}) over (${state.versions[p.id] ?? p.version})...`));
            lines.push(mkLine(`Setting up ${p.id} (${p.latestVersion}) ...`, 'success'));
          }
          savePackageState({ ...state, versions: nextVersions });
          lines.push(mkLine(`${updates.length} upgraded, 0 newly installed, 0 to remove.`, 'success'));
        }
      } else if (sub === 'list' || sub === '-Q') {
        const onlyUpgradable = args.includes('--upgradable');
        const list = onlyUpgradable
          ? getUpdatablePackages(state)
          : UBUNTU_PACKAGES.filter((p) => state.installed.includes(p.id));
        if (list.length === 0) lines.push(mkLine('Listing... Done (no packages)', 'muted'));
        else {
          lines.push(mkLine('Listing... Done', 'muted'));
          for (const p of list) {
            const ver = state.versions[p.id] ?? p.version;
            lines.push(
              mkLine(
                onlyUpgradable
                  ? `${p.id}/noble ${p.latestVersion} amd64 [upgradable from: ${ver}]`
                  : `${p.id}/noble,now ${ver} amd64 [installed]`,
              ),
            );
          }
        }
      } else if (sub === 'search' || sub === '-Ss') {
        const q = (args[1] ?? '').toLowerCase();
        const hits = UBUNTU_PACKAGES.filter(
          (p) => p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q),
        );
        if (!hits.length) lines.push(mkLine(`No packages found matching '${q}'`, 'muted'));
        else hits.forEach((p) => lines.push(mkLine(`${p.id}/noble ${p.latestVersion} — ${p.summary}`)));
      } else if (sub === 'install' || sub === '-S') {
        const pkgId = args.slice(1).find((a) => !a.startsWith('-'));
        if (!pkgId) lines.push(mkLine(`${cmd}: missing package name`, 'error'));
        else {
          const found = UBUNTU_PACKAGES.find((p) => p.id === pkgId);
          if (!found) {
            lines.push(mkLine(`E: Unable to locate package ${pkgId}`, 'error'));
          } else if (state.installed.includes(found.id)) {
            lines.push(mkLine(`${found.id} is already the newest version (${state.versions[found.id] ?? found.version}).`, 'success'));
          } else {
            savePackageState({
              ...state,
              installed: [...state.installed, found.id],
              versions: { ...state.versions, [found.id]: found.latestVersion },
            });
            lines.push(mkLine(`Reading package lists... Done`));
            lines.push(mkLine(`Unpacking ${found.id} (${found.latestVersion})...`));
            lines.push(mkLine(`Setting up ${found.id} (${found.latestVersion}) ...`, 'success'));
          }
        }
      } else if (sub === 'remove' || sub === 'purge' || sub === 'uninstall') {
        const pkgId = args.slice(1).find((a) => !a.startsWith('-'));
        if (!pkgId) lines.push(mkLine(`${cmd}: missing package name`, 'error'));
        else if (!state.installed.includes(pkgId)) {
          lines.push(mkLine(`Package '${pkgId}' is not installed, so not removed`, 'muted'));
        } else {
          savePackageState({ ...state, installed: state.installed.filter((id) => id !== pkgId) });
          lines.push(mkLine(`Removing ${pkgId} ...`, 'success'));
        }
      } else {
        lines.push(mkLine(`Usage: ${cmd} <update|upgrade|list|search|install|remove>`, 'muted'));
      }
      return done();
    }

    case 'snap': {
      const state = loadPackageState();
      const sub = args[0] ?? 'list';
      const snaps = UBUNTU_PACKAGES.filter((p) => p.source === 'snap');
      if (sub === 'list') {
        lines.push(mkLine('Name          Version    Publisher          Notes', 'muted'));
        for (const p of snaps.filter((s) => state.installed.includes(s.id))) {
          lines.push(mkLine(`${p.id.padEnd(13)} ${(state.versions[p.id] ?? p.version).padEnd(10)} ${p.publisher.padEnd(18)} classic`));
        }
      } else if (sub === 'find') {
        const q = (args[1] ?? '').toLowerCase();
        const hits = snaps.filter((s) => !q || s.id.includes(q) || s.name.toLowerCase().includes(q));
        hits.forEach((p) => lines.push(mkLine(`${p.id.padEnd(14)} ${p.latestVersion.padEnd(10)} ${p.summary}`)));
      } else if (sub === 'install') {
        const id = args[1];
        const found = snaps.find((s) => s.id === id);
        if (!found) lines.push(mkLine(`error: snap "${id ?? ''}" not found`, 'error'));
        else if (state.installed.includes(found.id)) lines.push(mkLine(`snap "${found.id}" is already installed`, 'muted'));
        else {
          savePackageState({ ...state, installed: [...state.installed, found.id], versions: { ...state.versions, [found.id]: found.latestVersion } });
          lines.push(mkLine(`${found.id} ${found.latestVersion} from ${found.publisher} installed`, 'success'));
        }
      } else if (sub === 'remove') {
        const id = args[1];
        if (!id || !state.installed.includes(id)) lines.push(mkLine(`error: snap "${id ?? ''}" is not installed`, 'error'));
        else {
          savePackageState({ ...state, installed: state.installed.filter((x) => x !== id) });
          lines.push(mkLine(`${id} removed`, 'success'));
        }
      } else if (sub === 'refresh') {
        const updates = getUpdatablePackages(state).filter((p) => p.source === 'snap');
        if (updates.length === 0) lines.push(mkLine('All snaps up to date.', 'success'));
        else {
          const nextVersions = { ...state.versions };
          updates.forEach((u) => {
            nextVersions[u.id] = u.latestVersion;
            lines.push(mkLine(`${u.id} ${u.latestVersion} refreshed`, 'success'));
          });
          savePackageState({ ...state, versions: nextVersions });
        }
      } else {
        lines.push(mkLine('Usage: snap <list|find|install|remove|refresh>', 'muted'));
      }
      return done();
    }

    case 'dpkg': {
      const state = loadPackageState();
      if (args[0] === '-l' || args[0] === '--list' || !args[0]) {
        lines.push(mkLine('Desired=Unknown/Install/Remove/Purge/Hold', 'muted'));
        lines.push(mkLine('||/ Name           Version        Architecture Description', 'muted'));
        for (const p of UBUNTU_PACKAGES.filter((x) => state.installed.includes(x.id))) {
          lines.push(mkLine(`ii  ${p.id.padEnd(14)} ${(state.versions[p.id] ?? p.version).padEnd(14)} amd64        ${p.name}`));
        }
      } else {
        lines.push(mkLine('Usage: dpkg -l', 'muted'));
      }
      return done();
    }

    case 'lsb_release': {
      const flag = args[0] ?? '-a';
      if (flag === '-d') lines.push(mkLine(`Description:\t${OS_INFO.name} ${OS_INFO.version} (${OS_INFO.codename})`));
      else if (flag === '-r') lines.push(mkLine(`Release:\t26.04`));
      else if (flag === '-c') lines.push(mkLine(`Codename:\t${OS_INFO.codename.toLowerCase()}`));
      else {
        lines.push(mkLine('Distributor ID:\tOpenSourceOS'));
        lines.push(mkLine(`Description:\t${OS_INFO.name} ${OS_INFO.version} (${OS_INFO.codename})`));
        lines.push(mkLine('Release:\t26.04'));
        lines.push(mkLine(`Codename:\t${OS_INFO.codename.toLowerCase()}`));
      }
      return done();
    }

    case 'ufw': {
      const state = loadPackageState();
      const sub = args[0] ?? 'status';
      if (sub === 'enable') {
        savePackageState({ ...state, ufwEnabled: true });
        lines.push(mkLine('Firewall is active and enabled on system startup', 'success'));
      } else if (sub === 'disable') {
        savePackageState({ ...state, ufwEnabled: false });
        lines.push(mkLine('Firewall stopped and disabled on system startup', 'muted'));
      } else {
        lines.push(mkLine(`Status: ${state.ufwEnabled ? 'active' : 'inactive'}`, state.ufwEnabled ? 'success' : 'muted'));
        if (state.ufwEnabled) {
          lines.push(mkLine('Default: deny (incoming), allow (outgoing), disabled (routed)'));
        }
      }
      return done();
    }

    case 'ps': {
      const procs = buildProcessList(ctx.windows, ctx.settings.username);
      lines.push(mkLine('USER       PID %CPU %MEM STAT COMMAND', 'muted'));
      for (const p of procs) {
        lines.push(mkLine(`${p.user.padEnd(8)} ${String(p.pid).padStart(5)}  ${p.cpu.padStart(4)}  ${p.mem.padStart(4)} ${p.stat.padEnd(4)} ${p.cmd}`));
      }
      return done();
    }

    case 'pgrep': {
      const q = (args[0] ?? '').toLowerCase();
      buildProcessList(ctx.windows, ctx.settings.username)
        .filter((p) => p.cmd.toLowerCase().includes(q))
        .forEach((p) => lines.push(mkLine(String(p.pid))));
      return done();
    }

    case 'kill': {
      const pid = Number(args[args.length - 1]);
      if (!pid || Number.isNaN(pid)) {
        lines.push(mkLine('kill: usage: kill <pid>', 'error'));
        return done();
      }
      const match = buildProcessList(ctx.windows, ctx.settings.username).find((p) => p.pid === pid);
      if (!match) lines.push(mkLine(`bash: kill: (${pid}) - No such process`, 'error'));
      else if (match.windowId) {
        effects.closeWindowId = match.windowId;
        lines.push(mkLine(`Sent SIGTERM to PID ${pid} (${match.cmd})`, 'success'));
      } else {
        lines.push(mkLine(`bash: kill: (${pid}) - Operation not permitted`, 'error'));
      }
      return done();
    }

    case 'pkill':
    case 'killall': {
      const name = (args[0] ?? '').toLowerCase();
      const target = buildProcessList(ctx.windows, ctx.settings.username).find((p) => p.windowId && p.cmd.toLowerCase().includes(name));
      if (target?.windowId) {
        effects.closeWindowId = target.windowId;
        lines.push(mkLine(`Terminated ${target.cmd}`, 'success'));
      } else {
        lines.push(mkLine(`${cmd}: no matching app process found for '${name}'`, 'error'));
      }
      return done();
    }

    case 'top':
    case 'htop':
      effects.openApp = { appId: 'monitor' };
      lines.push(mkLine('Opening System Monitor...', 'accent'));
      return done();

    case 'ip':
    case 'ifconfig':
      lines.push(mkLine('lo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536'));
      lines.push(mkLine('    inet 127.0.0.1  netmask 255.0.0.0', 'muted'));
      lines.push(mkLine('eth0: flags=4163<UP,BROADCAST,RUNNING>  mtu 1500'));
      lines.push(mkLine('    inet 192.168.1.42  netmask 255.255.255.0  broadcast 192.168.1.255', 'muted'));
      return done();

    case 'ss':
    case 'netstat':
      lines.push(mkLine('Netid  State   Local Address:Port   Peer Address:Port', 'muted'));
      lines.push(mkLine('tcp    LISTEN  127.0.0.1:22         0.0.0.0:*'));
      lines.push(mkLine('tcp    LISTEN  127.0.0.1:3000       0.0.0.0:*'));
      return done();

    case 'nslookup':
    case 'dig': {
      const domain = args.find((a) => !a.startsWith('-')) ?? 'opensource.local';
      lines.push(mkLine(`Server:  127.0.0.53\nAddress: ${domain} -> 127.0.0.1`));
      return done();
    }

    case 'ping': {
      const host = args.find((a) => !a.startsWith('-')) ?? 'opensource.local';
      lines.push(mkLine(`PING ${host} (127.0.0.1) 56(84) bytes of data.`));
      for (let i = 1; i <= 4; i++) {
        lines.push(mkLine(`64 bytes from ${host}: icmp_seq=${i} ttl=64 time=${(11.1 + Math.random() * 4.2).toFixed(1)} ms`));
      }
      lines.push(mkLine('4 packets transmitted, 4 received, 0% packet loss', 'success'));
      return done();
    }

    case 'curl':
    case 'wget': {
      const url = args.find((a) => !a.startsWith('-'));
      if (!url) {
        lines.push(mkLine(`${cmd}: try "${cmd} file:///etc/os-release"`, 'muted'));
        return done();
      }
      if (url.startsWith('file://')) {
        const node = vfs[normalizePath(url.slice(7), cwd)];
        if (node?.type === 'file') (node.content ?? '').split('\n').forEach((l) => lines.push(mkLine(l)));
        else lines.push(mkLine(`${cmd}: cannot read '${url}'`, 'error'));
        return done();
      }
      lines.push(mkLine(`External network requests are sandboxed in Open Source OS. Use file:// or Browser.`, 'muted'));
      return done();
    }

    case 'neofetch':
    case 'fastfetch': {
      const secs = Math.max(1, Math.floor((Date.now() - ctx.bootTime) / 1000));
      const m = Math.floor(secs / 60);
      const stats = getVfsStats(vfs);
      const art = [
        '        /\\        ',
        '       /  \\       ',
        '      / /\\ \\      ',
        '     / /  \\ \\     ',
        '    / /    \\ \\    ',
        '   /_/______\\_\\   ',
        '  /____________\\  ',
        '                  ',
      ];
      const info = [
        `${ctx.settings.username}@${ctx.settings.hostname}`,
        '----------------------',
        `OS:       ${OS_INFO.name} ${OS_INFO.version}`,
        `Kernel:   ${OS_INFO.kernel}`,
        `Uptime:   ${m} mins, ${secs % 60} secs`,
        `Shell:    ${OS_INFO.shell}`,
        `Compiler: gcc 14.2.0 (built-in C runtime)`,
        `DE:       ${OS_INFO.desktop}`,
        `Theme:    ${ctx.settings.theme === 'dark' ? 'Open Source Dark' : 'Open Source Light'}`,
        `Files:    ${stats.fileCount} files, ${stats.dirCount} dirs`,
      ];
      for (let i = 0; i < Math.max(art.length, info.length); i++) {
        lines.push(mkLine(`${art[i] ?? '                  '}  ${info[i] ?? ''}`, i === 0 ? 'accent' : 'normal'));
      }
      return done();
    }

    case 'cd': {
      let target = args[0] ?? '~';
      if (target === '-') target = env.OLDPWD || HOME_DIR;
      const resolved = normalizePath(target, cwd);
      const node = vfs[resolved];
      if (!node) lines.push(mkLine(`bash: cd: ${target}: No such file or directory`, 'error'));
      else if (node.type !== 'dir') lines.push(mkLine(`bash: cd: ${target}: Not a directory`, 'error'));
      else {
        env.OLDPWD = cwd;
        cwd = resolved;
        env.PWD = resolved;
      }
      return done();
    }

    case 'ls':
    case 'll':
    case 'la': {
      const flags = new Set<string>();
      if (cmd === 'll') { flags.add('l'); flags.add('a'); }
      if (cmd === 'la') flags.add('a');
      const paths: string[] = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) a.slice(1).split('').forEach((c) => flags.add(c));
        else paths.push(a);
      }
      const showAll = flags.has('a');
      const longFmt = flags.has('l');
      const human = flags.has('h');
      const sortSize = flags.has('S');
      const rev = flags.has('r');
      const targets = paths.length ? paths : [cwd];

      for (const t of targets) {
        const resolved = normalizePath(t, cwd);
        const node = vfs[resolved];
        if (!node) {
          lines.push(mkLine(`ls: cannot access '${t}': No such file or directory`, 'error'));
          continue;
        }
        if (targets.length > 1) lines.push(mkLine(`${t}:`, 'accent'));
        let children = node.type === 'file' ? [node] : listChildren(vfs, resolved, showAll);
        if (sortSize) children = [...children].sort((a, b) => getNodeSize(vfs, b) - getNodeSize(vfs, a));
        if (rev) children = [...children].reverse();

        if (longFmt) {
          if (node.type === 'dir') lines.push(mkLine(`total ${children.length}`, 'muted'));
          for (const child of children) {
            const sz = human ? formatBytes(getNodeSize(vfs, child)) : String(getNodeSize(vfs, child));
            const label = child.type === 'dir' ? `${child.name}/` : child.name;
            lines.push(
              mkLine(
                `${child.permissions}  1 ${child.owner.padEnd(10)} ${child.group.padEnd(10)} ${sz.padStart(7)} ${formatShortDate(child.modifiedAt)} ${label}`,
                child.type === 'dir' ? 'accent' : child.permissions.includes('x') ? 'success' : 'normal',
              ),
            );
          }
        } else if (children.length > 0) {
          lines.push(mkLine(children.map((c) => (c.type === 'dir' ? `${c.name}/` : c.name)).join('  ')));
        }
      }
      return done();
    }

    case 'tree': {
      const target = normalizePath(args[0] ?? cwd, cwd);
      const rootNode = vfs[target];
      if (!rootNode || rootNode.type !== 'dir') {
        lines.push(mkLine(`tree: '${args[0] ?? cwd}': Not a directory`, 'error'));
        return done();
      }
      lines.push(mkLine(target === '/' ? '/' : baseName(target), 'accent'));
      let dirs = 0;
      let files = 0;
      const walk = (dir: string, prefix: string, depth: number) => {
        if (depth > 4) return;
        const kids = listChildren(vfs, dir, false);
        kids.forEach((child, idx) => {
          const isLast = idx === kids.length - 1;
          lines.push(mkLine(`${prefix}${isLast ? '└── ' : '├── '}${child.type === 'dir' ? `${child.name}/` : child.name}`, child.type === 'dir' ? 'accent' : 'normal'));
          if (child.type === 'dir') {
            dirs++;
            walk(child.path, prefix + (isLast ? '    ' : '│   '), depth + 1);
          } else files++;
        });
      };
      walk(target, '', 0);
      lines.push(mkLine(`${dirs} directories, ${files} files`, 'muted'));
      return done();
    }

    case 'mkdir': {
      const dirs = args.filter((a) => !a.startsWith('-'));
      if (!dirs.length) lines.push(mkLine('mkdir: missing operand', 'error'));
      else dirs.forEach((d) => { vfs = ensureDirPath(vfs, normalizePath(d, cwd), ctx.settings.username); });
      return done();
    }

    case 'rmdir': {
      for (const d of args.filter((a) => !a.startsWith('-'))) {
        const p = normalizePath(d, cwd);
        const node = vfs[p];
        if (!node || node.type !== 'dir') lines.push(mkLine(`rmdir: failed to remove '${d}': Not a directory`, 'error'));
        else if (listChildren(vfs, p, true).length > 0) lines.push(mkLine(`rmdir: failed to remove '${d}': Directory not empty`, 'error'));
        else vfs = deleteNodeRecursive(vfs, p);
      }
      return done();
    }

    case 'touch': {
      const targets = args.filter((a) => !a.startsWith('-'));
      if (!targets.length) lines.push(mkLine('touch: missing file operand', 'error'));
      for (const t of targets) {
        const resolved = normalizePath(t, cwd);
        const existing = vfs[resolved];
        if (existing) vfs = { ...vfs, [resolved]: { ...existing, modifiedAt: Date.now() } };
        else vfs = upsertFile(vfs, resolved, '', { owner: ctx.settings.username });
      }
      return done();
    }

    case 'cat':
    case 'tac':
    case 'nl': {
      const numLines = cmd === 'nl' || args.includes('-n');
      const files = args.filter((a) => !a.startsWith('-'));
      const emit = (rawLines: string[]) => {
        const arr = cmd === 'tac' ? [...rawLines].reverse() : rawLines;
        arr.forEach((l, i) => lines.push(mkLine(numLines ? `${String(i + 1).padStart(5)}  ${l}` : l)));
      };
      if (files.length === 0 && stdin) {
        emit(stdin);
        return done();
      }
      if (files.length === 0) {
        lines.push(mkLine(`${cmd}: missing file operand`, 'error'));
        return done();
      }
      for (const a of files) {
        const node = vfs[normalizePath(a, cwd)];
        if (!node) lines.push(mkLine(`${cmd}: ${a}: No such file or directory`, 'error'));
        else if (node.type === 'dir') lines.push(mkLine(`${cmd}: ${a}: Is a directory`, 'error'));
        else if (node.mediaUrl) lines.push(mkLine(`[binary image: ${node.mime}] Use "open ${a}" to view.`, 'muted'));
        else emit((node.content ?? '').replace(/\n$/, '').split('\n'));
      }
      return done();
    }

    case 'head':
    case 'tail': {
      let count = 10;
      const files: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-n' && args[i + 1]) count = Math.max(1, Number(args[++i]) || 10);
        else if (/^-\d+$/.test(args[i])) count = Math.max(1, Number(args[i].slice(1)) || 10);
        else files.push(args[i]);
      }
      let source: string[] = [];
      if (files.length === 0 && stdin) source = stdin;
      else if (files[0]) {
        const node = vfs[normalizePath(files[0], cwd)];
        if (!node || node.type !== 'file') {
          lines.push(mkLine(`${cmd}: cannot open '${files[0]}'`, 'error'));
          return done();
        }
        source = (node.content ?? '').replace(/\n$/, '').split('\n');
      }
      (cmd === 'head' ? source.slice(0, count) : source.slice(-count)).forEach((l) => lines.push(mkLine(l)));
      return done();
    }

    case 'echo': {
      const hasE = args.includes('-e');
      const filtered = args.filter((a) => a !== '-n' && a !== '-e');
      let content = filtered.join(' ');
      if (hasE) content = content.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      content.split('\n').forEach((l) => lines.push(mkLine(l)));
      return done();
    }

    case 'printf': {
      const fmt = (args[0] ?? '').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      let idx = 1;
      const out = fmt.replace(/%[sdif]/g, () => args[idx++] ?? '');
      out.replace(/\n$/, '').split('\n').forEach((l) => lines.push(mkLine(l)));
      return done();
    }

    case 'cp':
    case 'ln': {
      const paths = args.filter((a) => !a.startsWith('-'));
      if (paths.length < 2) {
        lines.push(mkLine(`${cmd}: missing destination operand`, 'error'));
        return done();
      }
      const src = normalizePath(paths[0], cwd);
      const srcNode = vfs[src];
      if (!srcNode) {
        lines.push(mkLine(`${cmd}: cannot stat '${paths[0]}': No such file or directory`, 'error'));
        return done();
      }
      let dest = normalizePath(paths[1], cwd);
      if (vfs[dest]?.type === 'dir') dest = normalizePath(`${dest}/${srcNode.name}`);
      vfs = copyNodeRecursive(vfs, src, dest);
      return done();
    }

    case 'mv': {
      const paths = args.filter((a) => !a.startsWith('-'));
      if (paths.length < 2) {
        lines.push(mkLine('mv: missing destination file operand', 'error'));
        return done();
      }
      const src = normalizePath(paths[0], cwd);
      const srcNode = vfs[src];
      if (!srcNode) {
        lines.push(mkLine(`mv: cannot stat '${paths[0]}': No such file or directory`, 'error'));
        return done();
      }
      let dest = normalizePath(paths[1], cwd);
      if (vfs[dest]?.type === 'dir') dest = normalizePath(`${dest}/${srcNode.name}`);
      vfs = moveNodeRecursive(vfs, src, dest);
      return done();
    }

    case 'rm': {
      const recursive = args.some((a) => a.startsWith('-') && (a.includes('r') || a.includes('R')));
      const force = args.some((a) => a.startsWith('-') && a.includes('f'));
      const targets = args.filter((a) => !a.startsWith('-'));
      if (!targets.length) {
        lines.push(mkLine('rm: missing operand', 'error'));
        return done();
      }
      for (const t of targets) {
        const resolved = normalizePath(t, cwd);
        const node = vfs[resolved];
        if (!node) {
          if (!force) lines.push(mkLine(`rm: cannot remove '${t}': No such file or directory`, 'error'));
          continue;
        }
        if (resolved === '/' || resolved === '/home' || resolved === HOME_DIR) {
          lines.push(mkLine(`rm: refusing to remove protected path '${resolved}'`, 'error'));
          continue;
        }
        if (node.type === 'dir' && !recursive) {
          lines.push(mkLine(`rm: cannot remove '${t}': Is a directory (use -r)`, 'error'));
          continue;
        }
        vfs = deleteNodeRecursive(vfs, resolved);
      }
      return done();
    }

    case 'chmod': {
      if (args.length < 2) {
        lines.push(mkLine('chmod: usage: chmod <mode> <file>', 'error'));
        return done();
      }
      const resolved = normalizePath(args[1], cwd);
      const node = vfs[resolved];
      if (!node) lines.push(mkLine(`chmod: cannot access '${args[1]}': No such file or directory`, 'error'));
      else vfs = { ...vfs, [resolved]: { ...node, permissions: modeStringToPermissions(args[0], node.type === 'dir'), modifiedAt: Date.now() } };
      return done();
    }

    case 'chown': {
      if (args.length < 2) return done();
      const [owner, target] = args;
      const resolved = normalizePath(target, cwd);
      const node = vfs[resolved];
      if (node) vfs = { ...vfs, [resolved]: { ...node, owner: owner.split(':')[0] } };
      return done();
    }

    case 'stat': {
      const target = args[0];
      const node = target ? vfs[normalizePath(target, cwd)] : undefined;
      if (!node) lines.push(mkLine(`stat: cannot stat '${target ?? ''}': No such file or directory`, 'error'));
      else {
        lines.push(mkLine(`  File: ${node.path}`));
        lines.push(mkLine(`  Size: ${getNodeSize(vfs, node)} bytes   Type: ${node.type === 'dir' ? 'directory' : node.cSource ? 'executable' : 'regular file'}`));
        lines.push(mkLine(`Access: (${node.permissions})   Uid: ${node.owner}   Gid: ${node.group}`));
        lines.push(mkLine(`Modify: ${new Date(node.modifiedAt).toISOString()}`));
      }
      return done();
    }

    case 'file': {
      const target = args[0];
      const node = target ? vfs[normalizePath(target, cwd)] : undefined;
      if (!node) lines.push(mkLine(`${target ?? ''}: cannot open`, 'error'));
      else if (node.cSource) lines.push(mkLine(`${target}: ELF 64-bit LSB executable, x86-64 (Open Source OS C binary)`));
      else lines.push(mkLine(`${target}: ${node.type === 'dir' ? 'directory' : node.mime ?? 'ASCII text'}`));
      return done();
    }

    case 'basename':
      lines.push(mkLine(args[0] ? baseName(args[0]) : ''));
      return done();

    case 'dirname':
      lines.push(mkLine(args[0] ? parentPath(args[0]) : '.'));
      return done();

    case 'readlink':
    case 'realpath':
      lines.push(mkLine(normalizePath(args[0] ?? '.', cwd)));
      return done();

    case 'find': {
      const start = args[0] && !args[0].startsWith('-') ? normalizePath(args[0], cwd) : cwd;
      const nameIdx = args.indexOf('-name');
      const pattern = nameIdx !== -1 ? args[nameIdx + 1]?.replace(/\*/g, '').toLowerCase() : null;
      const typeIdx = args.indexOf('-type');
      const tFilter = typeIdx !== -1 ? args[typeIdx + 1] : null;
      const prefix = start === '/' ? '/' : `${start}/`;
      Object.values(vfs)
        .filter((n) => n.path === start || n.path.startsWith(prefix))
        .filter((n) => !pattern || n.name.toLowerCase().includes(pattern))
        .filter((n) => !tFilter || (tFilter === 'd' ? n.type === 'dir' : n.type === 'file'))
        .sort((a, b) => a.path.localeCompare(b.path))
        .forEach((n) => lines.push(mkLine(n.path)));
      return done();
    }

    case 'grep':
    case 'egrep': {
      const flags = new Set<string>();
      const rest: string[] = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) a.slice(1).split('').forEach((c) => flags.add(c));
        else rest.push(a);
      }
      const pattern = rest[0];
      if (!pattern) {
        lines.push(mkLine('grep: missing pattern', 'error'));
        return done();
      }
      const ignoreCase = flags.has('i');
      const lineNums = flags.has('n');
      const invert = flags.has('v');
      const countOnly = flags.has('c');
      const regexMode = flags.has('E') || cmd === 'egrep';
      let regex: RegExp;
      try {
        regex = new RegExp(regexMode ? pattern : pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignoreCase ? 'i' : '');
      } catch {
        lines.push(mkLine(`grep: invalid regex '${pattern}'`, 'error'));
        return done();
      }
      let matchCount = 0;
      const checkLines = (srcLines: string[], prefix = '') => {
        srcLines.forEach((text, idx) => {
          const hit = regex.test(text);
          if (invert ? !hit : hit) {
            matchCount++;
            if (!countOnly) lines.push(mkLine(`${prefix}${lineNums ? `${idx + 1}:` : ''}${text}`));
          }
        });
      };
      if (rest.length === 1 && stdin) checkLines(stdin);
      else {
        for (const f of rest.slice(1)) {
          const node = vfs[normalizePath(f, cwd)];
          if (!node || node.type !== 'file') {
            lines.push(mkLine(`grep: ${f}: No such file`, 'error'));
            continue;
          }
          checkLines((node.content ?? '').split('\n'), rest.length > 2 ? `${f}:` : '');
        }
      }
      if (countOnly) lines.push(mkLine(String(matchCount)));
      return done();
    }

    case 'sed': {
      const expr = args[0] ?? '';
      const m = expr.match(/^s\/([^/]*)\/([^/]*)\/(g?)$/);
      if (!m) {
        lines.push(mkLine("sed: usage: sed 's/old/new/[g]' [file]", 'error'));
        return done();
      }
      const [, pat, rep, g] = m;
      const re = new RegExp(pat, g === 'g' ? 'g' : '');
      const src = args[1] ? (vfs[normalizePath(args[1], cwd)]?.content ?? '').replace(/\n$/, '').split('\n') : (stdin ?? []);
      src.forEach((l) => lines.push(mkLine(l.replace(re, rep))));
      return done();
    }

    case 'awk': {
      let sep = /\s+/;
      let progIdx = 0;
      if (args[0] === '-F' && args[1]) {
        sep = new RegExp(args[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        progIdx = 2;
      }
      const prog = args[progIdx] ?? '{print $0}';
      const fieldMatch = prog.match(/print\s+(.+)\}/);
      const fileArg = args[progIdx + 1];
      const src = fileArg ? (vfs[normalizePath(fileArg, cwd)]?.content ?? '').replace(/\n$/, '').split('\n') : (stdin ?? []);
      src.forEach((line) => {
        const fields = line.trim().split(sep);
        if (!fieldMatch) {
          lines.push(mkLine(line));
          return;
        }
        const exprs = fieldMatch[1].split(',').map((s) => s.trim());
        const out = exprs.map((e) => {
          if (e === '$0') return line;
          const idxM = e.match(/^\$(\d+)$/);
          if (idxM) return fields[Number(idxM[1]) - 1] ?? '';
          if (e === 'NF') return String(fields.length);
          return e.replace(/^["']|["']$/g, '');
        }).join(' ');
        lines.push(mkLine(out));
      });
      return done();
    }

    case 'cut': {
      const dArg = args.find((a) => a.startsWith('-d'));
      const fArg = args.find((a) => a.startsWith('-f'));
      const delim = dArg ? (dArg.length > 2 ? dArg.slice(2) : args[args.indexOf(dArg) + 1]) : '\t';
      const fieldRaw = fArg ? (fArg.length > 2 ? fArg.slice(2) : args[args.indexOf(fArg) + 1]) : '1';
      const indices = (fieldRaw ?? '1').split(',').map((n) => Number(n) - 1).filter((n) => n >= 0);
      const fileArg = args.find((a) => !a.startsWith('-') && a !== delim && a !== fieldRaw);
      const src = fileArg ? (vfs[normalizePath(fileArg, cwd)]?.content ?? '').replace(/\n$/, '').split('\n') : (stdin ?? []);
      src.forEach((l) => {
        const cols = l.split(delim);
        lines.push(mkLine(indices.map((i) => cols[i] ?? '').join(delim)));
      });
      return done();
    }

    case 'tr': {
      const del = args[0] === '-d';
      const s1 = del ? (args[1] ?? '') : (args[0] ?? '');
      const s2 = del ? '' : (args[1] ?? '');
      const src = stdin ?? [];
      src.forEach((l) => {
        let out = '';
        for (const ch of l) {
          const idx = s1.indexOf(ch);
          if (idx >= 0) {
            if (!del) out += s2[Math.min(idx, s2.length - 1)] ?? ch;
          } else out += ch;
        }
        lines.push(mkLine(out));
      });
      return done();
    }

    case 'diff': {
      if (args.length < 2) {
        lines.push(mkLine('diff: missing file operand', 'error'));
        return done();
      }
      const n1 = vfs[normalizePath(args[0], cwd)];
      const n2 = vfs[normalizePath(args[1], cwd)];
      if (!n1 || !n2) {
        lines.push(mkLine('diff: cannot open one or both files', 'error'));
        return done();
      }
      const l1 = (n1.content ?? '').replace(/\n$/, '').split('\n');
      const l2 = (n2.content ?? '').replace(/\n$/, '').split('\n');
      const max = Math.max(l1.length, l2.length);
      for (let i = 0; i < max; i++) {
        if (l1[i] !== l2[i]) {
          if (l1[i] !== undefined) lines.push(mkLine(`< ${i + 1}: ${l1[i]}`, 'error'));
          if (l2[i] !== undefined) lines.push(mkLine(`> ${i + 1}: ${l2[i]}`, 'success'));
        }
      }
      return done();
    }

    case 'wc': {
      const files = args.filter((a) => !a.startsWith('-'));
      let text = '';
      if (files.length === 0 && stdin) text = stdin.join('\n');
      else if (files[0]) {
        const node = vfs[normalizePath(files[0], cwd)];
        if (!node || node.type !== 'file') {
          lines.push(mkLine(`wc: ${files[0]}: No such file`, 'error'));
          return done();
        }
        text = node.content ?? '';
      }
      const lineCount = text ? text.replace(/\n$/, '').split('\n').length : 0;
      const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
      const byteCount = new Blob([text]).size;
      if (args.includes('-l')) lines.push(mkLine(String(lineCount)));
      else if (args.includes('-w')) lines.push(mkLine(String(wordCount)));
      else if (args.includes('-c')) lines.push(mkLine(String(byteCount)));
      else lines.push(mkLine(`  ${lineCount}   ${wordCount}   ${byteCount}${files[0] ? ` ${files[0]}` : ''}`));
      return done();
    }

    case 'sort': {
      const fileArg = args.find((a) => !a.startsWith('-'));
      const src = stdin ?? (fileArg ? (vfs[normalizePath(fileArg, cwd)]?.content ?? '').split('\n') : []);
      let sorted = [...src].filter((l) => l.length > 0);
      if (args.includes('-n')) sorted.sort((a, b) => Number(a) - Number(b));
      else sorted.sort((a, b) => a.localeCompare(b));
      if (args.includes('-r')) sorted.reverse();
      if (args.includes('-u')) sorted = [...new Set(sorted)];
      sorted.forEach((l) => lines.push(mkLine(l)));
      return done();
    }

    case 'uniq': {
      const src = stdin ?? (args.find((a) => !a.startsWith('-')) ? (vfs[normalizePath(args.find((a) => !a.startsWith('-'))!, cwd)]?.content ?? '').split('\n') : []);
      const showCount = args.includes('-c');
      const dupOnly = args.includes('-d');
      let i = 0;
      while (i < src.length) {
        let j = i + 1;
        while (j < src.length && src[j] === src[i]) j++;
        const count = j - i;
        if (!dupOnly || count > 1) {
          lines.push(mkLine(showCount ? `${String(count).padStart(4)} ${src[i]}` : src[i]));
        }
        i = j;
      }
      return done();
    }

    case 'tee': {
      const src = stdin ?? [];
      const dest = args.find((a) => !a.startsWith('-'));
      if (dest) vfs = upsertFile(vfs, normalizePath(dest, cwd), src.join('\n') + '\n', { append: args.includes('-a'), owner: ctx.settings.username });
      src.forEach((l) => lines.push(mkLine(l)));
      return done();
    }

    case 'xargs': {
      const subCmd = args.length ? args.join(' ') : 'echo';
      const joined = (stdin ?? []).join(' ').trim();
      if (joined) {
        const res = executeCommandLine(`${subCmd} ${joined}`, { ...ctx, vfs, cwd, env });
        vfs = res.vfs;
        lines.push(...res.lines);
      }
      return done();
    }

    case 'rev':
      (stdin ?? [args.join(' ')]).forEach((l) => lines.push(mkLine(l.split('').reverse().join(''))));
      return done();

    case 'fold': {
      const wIdx = args.indexOf('-w');
      const width = wIdx >= 0 ? Math.max(4, Number(args[wIdx + 1]) || 80) : 80;
      (stdin ?? []).forEach((l) => {
        for (let i = 0; i < l.length; i += width) lines.push(mkLine(l.slice(i, i + width)));
      });
      return done();
    }

    case 'yes': {
      const word = args[0] ?? 'y';
      for (let i = 0; i < 20; i++) lines.push(mkLine(word));
      return done();
    }

    case 'seq': {
      const nums = args.map(Number);
      const start = nums.length >= 2 ? nums[0] : 1;
      const end = nums.length >= 2 ? nums[1] : nums[0] || 5;
      const cap = Math.min(end, start + 200);
      for (let i = start; i <= cap; i++) lines.push(mkLine(String(i)));
      return done();
    }

    case 'factor': {
      let n = Math.floor(Number(args[0]));
      if (!n || n < 2) { lines.push(mkLine(`${args[0] ?? ''}:`)); return done(); }
      const orig = n;
      const factors: number[] = [];
      for (let d = 2; d * d <= n; d++) {
        while (n % d === 0) { factors.push(d); n /= d; }
      }
      if (n > 1) factors.push(n);
      lines.push(mkLine(`${orig}: ${factors.join(' ')}`));
      return done();
    }

    case 'base64': {
      const decode = args.includes('-d');
      const rest = args.filter((a) => a !== '-d').join(' ') || (stdin?.join('\n') ?? '');
      try { lines.push(mkLine(decode ? atob(rest.trim()) : btoa(rest))); }
      catch { lines.push(mkLine('base64: invalid input', 'error')); }
      return done();
    }

    case 'md5sum':
    case 'sha256sum': {
      const len = cmd === 'md5sum' ? 32 : 64;
      const fileArg = args[0];
      if (!fileArg && stdin) {
        lines.push(mkLine(`${fastHashHex(stdin.join('\n'), len)}  -`));
        return done();
      }
      const node = fileArg ? vfs[normalizePath(fileArg, cwd)] : undefined;
      if (!node || node.type !== 'file') lines.push(mkLine(`${cmd}: ${fileArg ?? ''}: No such file`, 'error'));
      else lines.push(mkLine(`${fastHashHex(node.content ?? '', len)}  ${fileArg}`));
      return done();
    }

    case 'hexdump':
    case 'xxd': {
      const node = args[0] ? vfs[normalizePath(args[0], cwd)] : undefined;
      const text = node?.content ?? (stdin?.join('\n') ?? '');
      const slice = text.slice(0, 128);
      for (let i = 0; i < slice.length; i += 16) {
        const chunk = slice.slice(i, i + 16);
        const hex = chunk.split('').map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(' ');
        const asc = chunk.replace(/[^\x20-\x7e]/g, '.');
        lines.push(mkLine(`${i.toString(16).padStart(8, '0')}  ${hex.padEnd(47)}  |${asc}|`, 'muted'));
      }
      return done();
    }

    case 'strings': {
      const node = args[0] ? vfs[normalizePath(args[0], cwd)] : undefined;
      const text = node?.content ?? (stdin?.join('\n') ?? '');
      const matches = text.match(/[\x20-\x7e]{4,}/g) ?? [];
      matches.slice(0, 40).forEach((m) => lines.push(mkLine(m)));
      return done();
    }

    case 'tar': {
      const flags = args[0] ?? '';
      const archive = args[1];
      if (flags.includes('c') && archive) {
        const bundle: Record<string, string> = {};
        for (const p of args.slice(2)) {
          const n = vfs[normalizePath(p, cwd)];
          if (n?.type === 'file') bundle[n.name] = n.content ?? '';
        }
        vfs = upsertFile(vfs, normalizePath(archive, cwd), JSON.stringify(bundle, null, 2), { owner: ctx.settings.username });
        lines.push(mkLine(`Created archive ${archive}`, 'success'));
      } else if (flags.includes('t') && archive) {
        const n = vfs[normalizePath(archive, cwd)];
        try { Object.keys(JSON.parse(n?.content ?? '{}')).forEach((k) => lines.push(mkLine(k))); }
        catch { lines.push(mkLine('tar: invalid archive', 'error')); }
      } else if (flags.includes('x') && archive) {
        const n = vfs[normalizePath(archive, cwd)];
        try {
          const parsed = JSON.parse(n?.content ?? '{}') as Record<string, string>;
          Object.entries(parsed).forEach(([k, v]) => {
            vfs = upsertFile(vfs, normalizePath(k, cwd), v, { owner: ctx.settings.username });
            lines.push(mkLine(`extracted ${k}`));
          });
        } catch { lines.push(mkLine('tar: invalid archive', 'error')); }
      } else {
        lines.push(mkLine('tar: usage: tar -cf out.tar <files> | -tf out.tar | -xf out.tar', 'muted'));
      }
      return done();
    }

    case 'bc':
    case 'calc':
    case 'expr': {
      const expr = args.join(' ') || (stdin?.join(' ') ?? '');
      const val = safeEvalArithmetic(expr);
      if (val === null) lines.push(mkLine(`${cmd}: invalid expression`, 'error'));
      else lines.push(mkLine(val));
      return done();
    }

    case 'test':
    case '[': {
      const filtered = args.filter((a) => a !== ']');
      if (filtered[0] === '-f') lines.push(mkLine(vfs[normalizePath(filtered[1] ?? '', cwd)]?.type === 'file' ? '0' : '1'));
      else if (filtered[0] === '-d') lines.push(mkLine(vfs[normalizePath(filtered[1] ?? '', cwd)]?.type === 'dir' ? '0' : '1'));
      else if (filtered[0] === '-e') lines.push(mkLine(vfs[normalizePath(filtered[1] ?? '', cwd)] ? '0' : '1'));
      return done();
    }

    case 'env':
    case 'printenv':
      if (args[0]) lines.push(mkLine(env[args[0]] ?? ''));
      else Object.entries(env).forEach(([k, v]) => lines.push(mkLine(`${k}=${v}`)));
      return done();

    case 'export':
      for (const a of args) {
        const idx = a.indexOf('=');
        if (idx > 0) env[a.slice(0, idx)] = a.slice(idx + 1);
      }
      return done();

    case 'unset':
      for (const a of args) delete env[a];
      return done();

    case 'which':
    case 'type':
    case 'command': {
      const target = args.find((a) => !a.startsWith('-'));
      if (!target) return done();
      if (AVAILABLE_COMMANDS.includes(target)) lines.push(mkLine(cmd === 'type' ? `${target} is /usr/bin/${target}` : `/usr/bin/${target}`));
      else lines.push(mkLine(`${cmd}: no ${target} found`, 'error'));
      return done();
    }

    case 'time': {
      if (args.length === 0) return done();
      const t0 = performance.now();
      const sub = executeCommandLine(args.join(' '), ctx);
      const elapsed = ((performance.now() - t0) / 1000).toFixed(3);
      vfs = sub.vfs;
      cwd = sub.cwd;
      Object.assign(effects, sub.effects);
      lines.push(...sub.lines);
      lines.push(mkLine(`real\t0m${elapsed}s`, 'muted'));
      return done();
    }

    case 'history':
      if (args.includes('-c')) {
        effects.clearHistory = true;
        lines.push(mkLine('History cleared.', 'muted'));
      } else {
        ctx.history.slice(-40).forEach((entry, i) => lines.push(mkLine(`${String(i + 1).padStart(4)}  ${entry}`)));
      }
      return done();

    case 'alias':
      lines.push(mkLine("alias ll='ls -la'"));
      lines.push(mkLine("alias la='ls -a'"));
      lines.push(mkLine("alias cls='clear'"));
      return done();

    case 'sudo':
      return args.length ? runSingleCommand(args, ctx, stdin) : done([mkLine('usage: sudo <command>', 'muted')]);

    case 'sh':
    case 'bash':
    case 'source':
    case '.': {
      const script = args[0];
      if (!script) return done([mkLine(`${OS_INFO.shell} — interactive session active`, 'muted')]);
      const node = vfs[normalizePath(script, cwd)];
      if (!node || node.type !== 'file') return done([mkLine(`bash: ${script}: No such file or directory`, 'error')]);
      return runScriptContent(node.content ?? '', ctx);
    }

    case 'node': {
      const script = args[0];
      if (!script) return done([mkLine('Node.js v22.11.0 — pass a .js file path', 'muted')]);
      const node = vfs[normalizePath(script, cwd)];
      if (!node || node.type !== 'file') return done([mkLine(`node: cannot open '${script}'`, 'error')]);
      const logged: string[] = [];
      try {
        const fakeConsole = { log: (...xs: unknown[]) => logged.push(xs.map(String).join(' ')) };
        new Function('console', `"use strict";\n${node.content ?? ''}`)(fakeConsole);
        logged.forEach((l) => lines.push(mkLine(l)));
      } catch (e) {
        lines.push(mkLine(`node error: ${e instanceof Error ? e.message : 'execution error'}`, 'error'));
      }
      return done();
    }

    case 'python3': {
      const script = args[0];
      if (!script) return done([mkLine('Python 3.12.7 — pass a script path, e.g. python3 ~/Projects/script.py', 'muted')]);
      const node = vfs[normalizePath(script, cwd)];
      if (!node || node.type !== 'file') return done([mkLine(`python3: can't open file '${script}'`, 'error')]);
      const vars: Record<string, string | number> = {};
      for (const rawLine of (node.content ?? '').split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const assign = line.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
        if (assign && !line.startsWith('print(')) {
          const valRaw = assign[2].trim();
          const num = safeEvalArithmetic(valRaw.replace(/\b([A-Za-z_]\w*)\b/g, (k) => String(vars[k] ?? k)));
          vars[assign[1]] = num !== null ? Number(num) : valRaw.replace(/^["']|["']$/g, '');
          continue;
        }
        const printM = line.match(/^print\((.*)\)$/);
        if (printM) {
          const parts = printM[1].split(',').map((p) => {
            const s = p.trim();
            if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
            if (s in vars) return String(vars[s]);
            const sub = s.replace(/\b([A-Za-z_]\w*)\b/g, (k) => String(vars[k] ?? k));
            return safeEvalArithmetic(sub) ?? s;
          });
          lines.push(mkLine(parts.join(' ')));
        }
      }
      return done();
    }

    case 'theme': {
      const mode = args[0];
      if (mode === 'dark' || mode === 'light') {
        effects.updateSettings = { theme: mode };
        lines.push(mkLine(`Switched desktop theme to ${mode}.`, 'success'));
      } else lines.push(mkLine(`Current theme: ${ctx.settings.theme}. Usage: theme <dark|light>`, 'muted'));
      return done();
    }

    case 'wallpaper': {
      const id = args[0];
      if (!id) {
        lines.push(mkLine('Available wallpapers:', 'accent'));
        WALLPAPERS.forEach((w) => lines.push(mkLine(`  ${w.id.padEnd(16)} ${w.name}${w.id === ctx.settings.wallpaperId ? ' (active)' : ''}`)));
      } else {
        const found = WALLPAPERS.find((w) => w.id === id);
        if (!found) lines.push(mkLine(`wallpaper: unknown '${id}'`, 'error'));
        else {
          effects.updateSettings = { wallpaperId: found.id };
          lines.push(mkLine(`Wallpaper set to ${found.name}.`, 'success'));
        }
      }
      return done();
    }

    case 'open': {
      const target = args[0];
      if (!target) return done([mkLine('Usage: open <file|app>', 'muted')]);
      const appIds: AppId[] = ['terminal', 'files', 'editor', 'ide', 'store', 'browser', 'monitor', 'viewer', 'calculator', 'settings'];
      if (appIds.includes(target as AppId)) {
        effects.openApp = { appId: target as AppId };
        return done([mkLine(`Launching ${target}...`, 'accent')]);
      }
      const resolved = normalizePath(target, cwd);
      const node = vfs[resolved];
      if (!node) lines.push(mkLine(`open: ${target}: No such file or directory`, 'error'));
      else if (node.type === 'dir') effects.openApp = { appId: 'files', launchData: { path: resolved } };
      else if (isImageNode(node)) effects.openApp = { appId: 'viewer', launchData: { path: resolved } };
      else if (node.name.endsWith('.html')) effects.openApp = { appId: 'browser', launchData: { url: `file://${resolved}` } };
      else effects.openApp = { appId: 'editor', launchData: { path: resolved } };
      return done();
    }

    default:
      lines.push(mkLine(`bash: ${cmd}: command not found. Type 'help' for commands.`, 'error'));
      return done();
  }
}

function runScriptContent(content: string, ctx: ShellContext): ShellResult {
  let state = ctx;
  const allLines: TermLine[] = [];
  const effects: ShellEffects = {};
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const res = executeCommandLine(line, state);
    state = { ...state, vfs: res.vfs, cwd: res.cwd, env: res.env };
    allLines.push(...res.lines);
    Object.assign(effects, res.effects);
  }
  return { lines: allLines, vfs: state.vfs, cwd: state.cwd, env: state.env, effects };
}

export function continueInteractiveC(pending: PendingInteractiveC, userLine: string): {
  lines: TermLine[];
  nextPending?: PendingInteractiveC;
} {
  const nextInput = pending.accumulatedInput ? `${pending.accumulatedInput}\n${userLine}` : userLine;
  const res = runCSource(pending.source, {
    filename: pending.filename,
    args: pending.args,
    stdin: nextInput,
  });
  const delta = res.output.slice(pending.printedLen);
  const lines = formatCOutputLines(delta);
  if (res.needsInput) {
    return {
      lines,
      nextPending: {
        ...pending,
        accumulatedInput: nextInput,
        printedLen: res.output.length,
      },
    };
  }
  if (!res.ok) {
    res.errors.forEach((err) => {
      lines.push(mkLine(`${pending.filename}:${err.line}:${err.col}: runtime error: ${err.message}`, 'error'));
    });
  }
  return { lines };
}

export function autocompleteInput(input: string, vfs: VfsMap, cwd: string): { next: string; suggestions: string[] } {
  if (!input) return { next: input, suggestions: [] };
  const parts = input.split(/\s+/);
  const trailingSpace = /\s$/.test(input);

  if (parts.length === 1 && !trailingSpace) {
    const prefix = parts[0];
    const matches = AVAILABLE_COMMANDS.filter((c) => c.startsWith(prefix));
    if (matches.length === 1) return { next: matches[0] + ' ', suggestions: [] };
    return { next: input, suggestions: matches.slice(0, 18) };
  }

  const partial = trailingSpace ? '' : parts[parts.length - 1];
  const lastSlash = partial.lastIndexOf('/');
  const dirPart = lastSlash >= 0 ? partial.slice(0, lastSlash + 1) : '';
  const namePrefix = lastSlash >= 0 ? partial.slice(lastSlash + 1) : partial;
  const targetDir = dirPart ? normalizePath(dirPart, cwd) : cwd;
  const children = listChildren(vfs, targetDir, namePrefix.startsWith('.'));
  const matches = children
    .filter((c) => c.name.startsWith(namePrefix))
    .map((c) => `${dirPart}${c.name}${c.type === 'dir' ? '/' : ''}`);

  if (matches.length === 1) {
    const before = trailingSpace ? input : input.slice(0, input.length - partial.length);
    return { next: before + matches[0], suggestions: [] };
  }
  return { next: input, suggestions: matches.slice(0, 18) };
}
