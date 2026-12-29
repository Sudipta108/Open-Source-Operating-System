import { STORAGE_KEYS, WALLPAPERS } from './constants';
import type { VfsMap, VfsNode } from './types';

export const HOME_DIR = '/home/user';
export const DEFAULT_USER = 'user';

export function normalizePath(input: string, cwd = '/'): string {
  let raw = input.trim();
  if (!raw) return cwd;
  if (raw === '~') raw = HOME_DIR;
  else if (raw.startsWith('~/')) raw = `${HOME_DIR}/${raw.slice(2)}`;
  const combined = raw.startsWith('/') ? raw : `${cwd}/${raw}`;
  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.length === 0 ? '/' : `/${resolved.join('/')}`;
}

export function parentPath(path: string): string {
  const norm = normalizePath(path);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return idx <= 0 ? '/' : norm.slice(0, idx);
}

export function baseName(path: string): string {
  const norm = normalizePath(path);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return norm.slice(idx + 1);
}

function makeDir(path: string, owner = DEFAULT_USER, now = Date.now(), permissions = 'drwxr-xr-x'): VfsNode {
  return {
    path,
    name: baseName(path),
    type: 'dir',
    permissions,
    owner,
    group: owner,
    createdAt: now,
    modifiedAt: now,
  };
}

function makeFile(
  path: string,
  content: string,
  options?: {
    owner?: string;
    permissions?: string;
    mediaUrl?: string;
    mime?: string;
    now?: number;
  },
): VfsNode {
  const now = options?.now ?? Date.now();
  const owner = options?.owner ?? DEFAULT_USER;
  return {
    path,
    name: baseName(path),
    type: 'file',
    content,
    mediaUrl: options?.mediaUrl,
    mime: options?.mime ?? inferMime(path),
    permissions: options?.permissions ?? '-rw-r--r--',
    owner,
    group: owner,
    createdAt: now,
    modifiedAt: now,
  };
}

export function inferMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'svg':
      return 'image/svg+xml';
    case 'webp':
      return 'image/webp';
    case 'html':
    case 'htm':
      return 'text/html';
    case 'css':
      return 'text/css';
    case 'js':
    case 'mjs':
      return 'text/javascript';
    case 'ts':
      return 'text/typescript';
    case 'json':
      return 'application/json';
    case 'md':
      return 'text/markdown';
    case 'sh':
      return 'text/x-shellscript';
    case 'py':
      return 'text/x-python';
    case 'c':
    case 'h':
      return 'text/x-c';
    case 'cpp':
    case 'cc':
      return 'text/x-c++';
    case 'java':
      return 'text/x-java';
    case 'log':
    case 'txt':
    case 'conf':
    case 'cfg':
      return 'text/plain';
    default:
      return 'text/plain';
  }
}

export function isImageNode(node: VfsNode | undefined): boolean {
  if (!node || node.type !== 'file') return false;
  return Boolean(node.mediaUrl) || Boolean(node.mime?.startsWith('image/'));
}

export function createDefaultVfs(): VfsMap {
  const now = Date.now();
  const earlier = now - 1000 * 60 * 60 * 14;
  const vfs: VfsMap = {};

  const dirs: Array<[string, string, string?]> = [
    ['/', 'root'],
    ['/bin', 'root'],
    ['/etc', 'root'],
    ['/home', 'root'],
    ['/home/user', DEFAULT_USER],
    ['/home/user/Desktop', DEFAULT_USER],
    ['/home/user/Documents', DEFAULT_USER],
    ['/home/user/Downloads', DEFAULT_USER],
    ['/home/user/Pictures', DEFAULT_USER],
    ['/home/user/Projects', DEFAULT_USER],
    ['/home/user/.trash', DEFAULT_USER, 'drwx------'],
    ['/tmp', 'root', 'drwxrwxrwt'],
    ['/usr', 'root'],
    ['/usr/bin', 'root'],
    ['/var', 'root'],
    ['/var/log', 'root'],
  ];

  for (const [p, owner, perms] of dirs) {
    vfs[p] = makeDir(p, owner, earlier, perms ?? 'drwxr-xr-x');
  }

  const files: VfsNode[] = [
    makeFile(
      '/home/user/Documents/welcome.txt',
      `Welcome to Open Source OS 26.04 LTS (Glacier)
----------------------------------------
A calm, keyboard-friendly Linux workstation running right in your browser.

Quick Tips:
  - Press Ctrl+Alt+T to open a Terminal window.
  - Press Ctrl+K (or click Activities) to search apps and files.
  - Drag windows to the left or right edge to tile them side by side.
  - Switch between Workspaces 1-4 in the top bar.
  - Any file you create or edit in Terminal syncs live with Files and Editor.

Try these Terminal commands:
  neofetch            Show system info
  ls -la ~/Projects   Inspect starter scripts
  cat /etc/os-release View distribution release notes
  sh ~/Projects/hello.sh
  open ~/Projects/index.html
`,
      { now: earlier },
    ),
    makeFile(
      '/home/user/Documents/notes.md',
      `# Workstation Notes

## Keyboard Shortcuts
- **Ctrl + Alt + T** — Open Terminal
- **Ctrl + K** — Activities & App Search
- **Alt + F4** — Close active window
- **Ctrl + S** — Save file inside Text Editor
- **Tab** — Autocomplete commands & paths in Terminal

## Ideas to Try
- Build a custom HTML page in \`~/Projects/index.html\` and view it in the Browser app.
- Run \`tree ~\` or \`grep -n "Open Source" ~/Documents/welcome.txt\`.
- Open **Settings** to swap wallpapers or switch between Dark and Light mode.
- Inspect live processes in **System Monitor** and end a running app window.
`,
      { now: earlier + 300000 },
    ),
    makeFile(
      '/home/user/Desktop/README.txt',
      `Desktop Shortcuts & Notes
-------------------------
Double-click any icon on the desktop to open it.
Right-click the wallpaper to create new files, folders, or open Terminal here.
`,
      { now: earlier },
    ),
    makeFile(
      '/home/user/Projects/hello.sh',
      `#!/bin/bash
echo "Hello from Open Source OS!"
echo "Host: $(hostname) | Kernel: $(uname -r)"
echo "Current directory: $(pwd)"
echo "Date: $(date)"
`,
      { permissions: '-rwxr-xr-x', now: earlier + 600000 },
    ),
    makeFile(
      '/home/user/Projects/index.html',
      `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Local Project — Open Source OS</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 48px 32px;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      line-height: 1.6;
    }
    main { max-width: 640px; margin: 0 auto; }
    h1 { font-size: 2rem; margin: 0 0 8px; letter-spacing: -0.02em; }
    p { color: #94a3b8; margin: 0 0 24px; }
    .card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 20px;
    }
    code {
      font-family: ui-monospace, monospace;
      color: #38bdf8;
    }
    button {
      margin-top: 16px;
      padding: 8px 16px;
      background: #0284c7;
      color: #fff;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      font-weight: 500;
    }
    button:hover { background: #0369a1; }
  </style>
</head>
<body>
  <main>
    <h1>Hello from local HTML</h1>
    <p>Edit <code>~/Projects/index.html</code> in Text Editor and reload this tab to see changes live.</p>
    <div class="card">
      <strong>Sandbox Counter:</strong> <span id="count">0</span>
      <br />
      <button onclick="document.getElementById('count').textContent = ++window._c || (window._c = 1)">
        Increment counter
      </button>
    </div>
  </main>
</body>
</html>
`,
      { now: earlier + 1200000 },
    ),
    makeFile(
      '/home/user/Projects/config.json',
      `{
  "project": "open-source-os-workstation",
  "version": "1.4.0",
  "runtime": "linux-6.12",
  "features": {
    "filesystem": "persistent-local",
    "shell": "bash-compatible",
    "compositor": "wayland"
  }
}
`,
      { now: earlier + 1500000 },
    ),
    makeFile(
      '/home/user/Projects/main.c',
      `#include <stdio.h>

int main(void) {
    
    return 0;
}
`,
      { now: earlier + 1900000 },
    ),
    makeFile(
      '/home/user/Projects/main.cpp',
      `#include <iostream>
using namespace std;

int main() {
    
    return 0;
}
`,
      { now: earlier + 1950000 },
    ),
    makeFile(
      '/home/user/Projects/Main.java',
      `public class Main {
    public static void main(String[] args) {
        
    }
}
`,
      { now: earlier + 2000000 },
    ),
    makeFile(
      '/home/user/Projects/script.py',
      `def main():
    pass

if __name__ == "__main__":
    main()
`,
      { now: earlier + 2050000 },
    ),
    makeFile(
      '/home/user/Downloads/changelog.txt',
      `Open Source OS 26.04 LTS Release Notes
=================================
- Updated kernel build to 6.12.11-opensource
- Added built-in C compiler & runtime (gcc/cc/clang) with interactive scanf
- Expanded Linux command suite (awk, sed, diff, du, systemctl, apt, make, tar, hexdump, sha256sum)
- Optimized window drag rendering and debounced filesystem persistence
- Added Compile & Run action directly inside Text Editor for .c files
`,
      { now: earlier + 1800000 },
    ),
    makeFile(
      '/etc/os-release',
      `NAME="Open Source OS"
PRETTY_NAME="Open Source OS 26.04 LTS (Glacier)"
ID=opensource
VERSION_ID="26.04"
VERSION="26.04 LTS (Glacier)"
HOME_URL="file:///docs"
SUPPORT_URL="file:///docs"
`,
      { owner: 'root', now: earlier },
    ),
    makeFile('/etc/hostname', 'opensource\n', { owner: 'root', now: earlier }),
    makeFile(
      '/etc/passwd',
      `root:x:0:0:root:/root:/bin/bash
daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin
systemd-journal:x:101:101:systemd Journal:/:/usr/sbin/nologin
user:x:1000:1000:user:/home/user:/bin/bash
`,
      { owner: 'root', now: earlier },
    ),
    makeFile(
      '/var/log/boot.log',
      `[    0.000000] Linux version 6.12.11-opensource (gcc 14.2.0) #1 SMP PREEMPT_DYNAMIC
[    0.042110] Command line: BOOT_IMAGE=/vmlinuz-6.12-opensource root=/dev/nvme0n1p2 ro quiet
[    0.218400] ACPI: Core revision 20240827
[    0.612902] systemd[1]: Detected architecture x86-64.
[    0.785112] systemd[1]: Started Journal Service.
[    0.941023] systemd[1]: Mounted Virtual Filesystem (/home/user).
[    1.120400] systemd[1]: Reached target Graphical Interface.
[    1.284991] os-compositor[412]: Initialized desktop workspace (4 virtual desktops).
`,
      { owner: 'root', now: earlier },
    ),
  ];

  // Add generated wallpapers as real image files in /home/user/Pictures
  for (const wp of WALLPAPERS) {
    const fileName = `${wp.id}.jpg`;
    files.push(
      makeFile(`/home/user/Pictures/${fileName}`, '', {
        mediaUrl: wp.url,
        mime: 'image/jpeg',
        now: earlier,
      }),
    );
  }

  for (const f of files) {
    vfs[f.path] = f;
  }

  return vfs;
}

export function loadVfs(): VfsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.vfs);
    if (!raw) return createDefaultVfs();
    const parsed = JSON.parse(raw) as VfsMap;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultVfs();
    }
    let result = parsed;
    if (!parsed[HOME_DIR]) {
      const oldHome = parsed['/home/Sudipta_Halder']
        ? '/home/Sudipta_Halder'
        : parsed['/home/Sudipta_62']
          ? '/home/Sudipta_62'
          : null;
      if (oldHome) {
        const migrated: VfsMap = {};
        for (const [key, node] of Object.entries(parsed)) {
          const isOldHome = key === oldHome || key.startsWith(`${oldHome}/`);
          const nextPath = isOldHome ? key.replace(oldHome, HOME_DIR) : key;
          let nextContent = node.content;
          if (key === '/etc/passwd' && nextContent) {
            nextContent = nextContent
              .replace(/Sudipta_Halder:x:1000:1000:Sudipta_Halder:\/home\/Sudipta_Halder/g, 'user:x:1000:1000:user:/home/user')
              .replace(/Sudipta_62:x:1000:1000:Sudipta_62:\/home\/Sudipta_62/g, 'user:x:1000:1000:user:/home/user');
          } else if (key === '/var/log/boot.log' && nextContent) {
            nextContent = nextContent
              .replace(/\/home\/Sudipta_Halder/g, '/home/user')
              .replace(/\/home\/Sudipta_62/g, '/home/user');
          }
          migrated[nextPath] = {
            ...node,
            path: nextPath,
            name: key === oldHome ? DEFAULT_USER : node.name,
            content: nextContent,
            owner: node.owner === 'Sudipta_Halder' || node.owner === 'Sudipta_62' ? DEFAULT_USER : node.owner,
            group: node.group === 'Sudipta_Halder' || node.group === 'Sudipta_62' ? DEFAULT_USER : node.group,
          };
        }
        result = migrated;
        try {
          localStorage.setItem(STORAGE_KEYS.vfs, JSON.stringify(result));
        } catch {
          // Ignore storage quota issues
        }
      }
    }
    if (!result[HOME_DIR]) {
      return createDefaultVfs();
    }
    // Seed minimal boilerplate files and clean out legacy demo starter files once
    const defaults = createDefaultVfs();
    const seedPaths = [
      `${HOME_DIR}/Projects/main.c`,
      `${HOME_DIR}/Projects/main.cpp`,
      `${HOME_DIR}/Projects/Main.java`,
      `${HOME_DIR}/Projects/script.py`,
    ];
    let patched = result;
    const migratedFlag = 'tundra_os_boilerplate_v1';
    if (!localStorage.getItem(migratedFlag)) {
      const legacyRemove = [
        `${HOME_DIR}/Projects/hello.c`,
        `${HOME_DIR}/Projects/fibonacci.c`,
        `${HOME_DIR}/Projects/calculator.c`,
        `${HOME_DIR}/Projects/app.py`,
        `${HOME_DIR}/Projects/Makefile`,
      ];
      patched = { ...patched };
      for (const lp of legacyRemove) {
        delete patched[lp];
      }
      for (const sp of seedPaths) {
        if (defaults[sp]) {
          patched[sp] = defaults[sp];
        }
      }
      try {
        localStorage.setItem(STORAGE_KEYS.vfs, JSON.stringify(patched));
        localStorage.setItem(migratedFlag, '1');
      } catch {
        // Ignore storage quota issues
      }
    } else {
      for (const sp of seedPaths) {
        if (!patched[sp] && defaults[sp]) {
          patched = { ...patched, [sp]: defaults[sp] };
        }
      }
    }
    return patched;
  } catch {
    return createDefaultVfs();
  }
}

let saveTimer: number | null = null;
export function saveVfs(vfs: VfsMap): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.vfs, JSON.stringify(vfs));
    } catch {
      // Ignore storage quota issues
    }
    saveTimer = null;
  }, 250);
}

export function listChildren(vfs: VfsMap, dirPath: string, includeHidden = true): VfsNode[] {
  const norm = normalizePath(dirPath);
  const children: VfsNode[] = [];
  for (const key of Object.keys(vfs)) {
    if (key === norm) continue;
    if (parentPath(key) === norm) {
      const node = vfs[key];
      if (!includeHidden && node.name.startsWith('.')) continue;
      children.push(node);
    }
  }
  return children.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function ensureDirPath(vfs: VfsMap, dirPath: string, owner = 'user'): VfsMap {
  const norm = normalizePath(dirPath);
  if (vfs[norm]?.type === 'dir') return vfs;
  const next = { ...vfs };
  const parts = norm.split('/').filter(Boolean);
  let current = '';
  const now = Date.now();
  for (const part of parts) {
    current += `/${part}`;
    if (!next[current]) {
      next[current] = makeDir(current, owner, now);
    }
  }
  return next;
}

export function upsertFile(
  vfs: VfsMap,
  filePath: string,
  content: string,
  options?: { append?: boolean; permissions?: string; owner?: string },
): VfsMap {
  const norm = normalizePath(filePath);
  const pDir = parentPath(norm);
  let next = ensureDirPath(vfs, pDir, options?.owner ?? 'user');
  const existing = next[norm];
  const now = Date.now();
  if (existing && existing.type === 'file') {
    next = {
      ...next,
      [norm]: {
        ...existing,
        content: options?.append ? `${existing.content ?? ''}${content}` : content,
        modifiedAt: now,
        permissions: options?.permissions ?? existing.permissions,
      },
    };
  } else {
    next = {
      ...next,
      [norm]: makeFile(norm, content, {
        owner: options?.owner ?? 'user',
        permissions: options?.permissions,
        now,
      }),
    };
  }
  return next;
}

export function deleteNodeRecursive(vfs: VfsMap, targetPath: string): VfsMap {
  const norm = normalizePath(targetPath);
  if (norm === '/') return vfs;
  const next = { ...vfs };
  const prefix = `${norm}/`;
  for (const key of Object.keys(next)) {
    if (key === norm || key.startsWith(prefix)) {
      delete next[key];
    }
  }
  return next;
}

export function copyNodeRecursive(vfs: VfsMap, srcPath: string, destPath: string): VfsMap {
  const src = normalizePath(srcPath);
  const dest = normalizePath(destPath);
  const srcNode = vfs[src];
  if (!srcNode) return vfs;

  const next = { ...vfs };
  const now = Date.now();
  const srcPrefix = src === '/' ? '/' : `${src}/`;

  for (const key of Object.keys(vfs)) {
    if (key === src) {
      next[dest] = {
        ...vfs[key],
        path: dest,
        name: baseName(dest),
        createdAt: now,
        modifiedAt: now,
      };
    } else if (key.startsWith(srcPrefix)) {
      const rel = key.slice(src.length);
      const target = normalizePath(`${dest}${rel}`);
      next[target] = {
        ...vfs[key],
        path: target,
        name: baseName(target),
        createdAt: now,
        modifiedAt: now,
      };
    }
  }
  return next;
}

export function moveNodeRecursive(vfs: VfsMap, srcPath: string, destPath: string): VfsMap {
  const src = normalizePath(srcPath);
  const dest = normalizePath(destPath);
  if (src === '/' || src === dest) return vfs;
  if (dest.startsWith(`${src}/`)) return vfs;
  const copied = copyNodeRecursive(vfs, src, dest);
  return deleteNodeRecursive(copied, src);
}

export function getNodeSize(vfs: VfsMap, node: VfsNode): number {
  if (node.type === 'file') {
    if (node.mediaUrl) return 482000;
    return new Blob([node.content ?? '']).size;
  }
  return 4096;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatShortDate(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' }) +
    ' ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function getVfsStats(vfs: VfsMap): { fileCount: number; dirCount: number; usedBytes: number } {
  let fileCount = 0;
  let dirCount = 0;
  let usedBytes = 0;
  for (const node of Object.values(vfs)) {
    if (node.type === 'file') {
      fileCount++;
      usedBytes += getNodeSize(vfs, node);
    } else {
      dirCount++;
    }
  }
  return { fileCount, dirCount, usedBytes };
}

export function searchVfsNodes(vfs: VfsMap, query: string, limit = 18): VfsNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const results: VfsNode[] = [];
  for (const node of Object.values(vfs)) {
    if (node.path.includes('/.trash')) continue;
    if (node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) {
      results.push(node);
      if (results.length >= limit) break;
    }
  }
  return results;
}

export function displayPath(path: string): string {
  if (path === HOME_DIR) return '~';
  if (path.startsWith(`${HOME_DIR}/`)) return `~${path.slice(HOME_DIR.length)}`;
  return path;
}

export function validateUsername(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = raw.trim();
  if (!cleaned) return { ok: false, error: 'Username cannot be empty.' };
  if (cleaned.length > 32) return { ok: false, error: 'Username must be 32 characters or fewer.' };
  if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(cleaned)) {
    return { ok: false, error: 'Start with a letter or _; use letters, numbers, _, or -.' };
  }
  if (cleaned.toLowerCase() === 'root') {
    return { ok: false, error: 'The name "root" is reserved for the system administrator.' };
  }
  return { ok: true, value: cleaned };
}

export function applyUsernameToVfs(vfs: VfsMap, oldName: string, newName: string): VfsMap {
  if (!newName || oldName === newName) return vfs;
  const next: VfsMap = {};
  for (const [key, node] of Object.entries(vfs)) {
    let updated = node;
    if (key === '/etc/passwd' && node.content) {
      const nextPasswd = node.content.replace(
        /^[^:\n]+:x:1000:1000:[^:\n]*:/m,
        `${newName}:x:1000:1000:${newName}:`,
      );
      if (nextPasswd !== node.content) {
        updated = { ...updated, content: nextPasswd, modifiedAt: Date.now() };
      }
    }
    if (node.owner === oldName || node.group === oldName) {
      updated = {
        ...updated,
        owner: node.owner === oldName ? newName : node.owner,
        group: node.group === oldName ? newName : node.group,
      };
    }
    next[key] = updated;
  }
  return next;
}
