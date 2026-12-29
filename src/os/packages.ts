import type { AppId } from './types';

export interface PackageDef {
  id: string;
  name: string;
  version: string;
  latestVersion: string;
  category: 'Development' | 'Utilities' | 'System' | 'Internet' | 'Media';
  source: 'apt' | 'snap';
  sizeMB: number;
  summary: string;
  publisher: string;
  defaultInstalled: boolean;
  appId?: AppId;
}

export const UBUNTU_PACKAGES: PackageDef[] = [
  {
    id: 'gcc',
    name: 'GNU C Compiler (gcc)',
    version: '14.2.0-1',
    latestVersion: '14.2.0-2',
    category: 'Development',
    source: 'apt',
    sizeMB: 48.2,
    summary: 'GNU compiler collection for building and running C programs.',
    publisher: 'Canonical / GNU',
    defaultInstalled: true,
    appId: 'ide',
  },
  {
    id: 'python3',
    name: 'Python 3',
    version: '3.12.7-1',
    latestVersion: '3.12.8-1',
    category: 'Development',
    source: 'apt',
    sizeMB: 21.6,
    summary: 'Interactive high-level programming language runtime and standard library.',
    publisher: 'Canonical',
    defaultInstalled: true,
    appId: 'ide',
  },
  {
    id: 'git',
    name: 'Git',
    version: '2.45.2-1',
    latestVersion: '2.46.0-1',
    category: 'Development',
    source: 'apt',
    sizeMB: 14.8,
    summary: 'Fast, scalable distributed version control system.',
    publisher: 'Canonical',
    defaultInstalled: true,
  },
  {
    id: 'curl',
    name: 'cURL',
    version: '8.9.1-1',
    latestVersion: '8.9.1-1',
    category: 'Internet',
    source: 'apt',
    sizeMB: 2.1,
    summary: 'Command-line tool for transferring data with URLs.',
    publisher: 'Canonical',
    defaultInstalled: true,
  },
  {
    id: 'vim',
    name: 'Vim',
    version: '9.1.0-1',
    latestVersion: '9.1.0-1',
    category: 'Development',
    source: 'apt',
    sizeMB: 6.4,
    summary: 'Vi IMproved — ubiquitous modal terminal text editor.',
    publisher: 'Canonical',
    defaultInstalled: true,
  },
  {
    id: 'htop',
    name: 'htop',
    version: '3.3.0-1',
    latestVersion: '3.3.0-1',
    category: 'System',
    source: 'apt',
    sizeMB: 0.9,
    summary: 'Interactive process viewer and resource monitor for the terminal.',
    publisher: 'Canonical',
    defaultInstalled: true,
    appId: 'monitor',
  },
  {
    id: 'ufw',
    name: 'UFW Firewall',
    version: '0.36.2-6',
    latestVersion: '0.36.2-6',
    category: 'System',
    source: 'apt',
    sizeMB: 0.6,
    summary: 'Uncomplicated Firewall for managing Ubuntu netfilter rules.',
    publisher: 'Canonical',
    defaultInstalled: true,
  },
  {
    id: 'nodejs',
    name: 'Node.js LTS',
    version: '22.11.0-1',
    latestVersion: '22.12.0-1',
    category: 'Development',
    source: 'snap',
    sizeMB: 64.5,
    summary: 'JavaScript runtime built on Chrome V8 engine for CLI and web tooling.',
    publisher: 'OpenJS Foundation',
    defaultInstalled: true,
  },
  {
    id: 'code-snap',
    name: 'Code Studio',
    version: '1.96.0',
    latestVersion: '1.96.2',
    category: 'Development',
    source: 'snap',
    sizeMB: 98.4,
    summary: 'Lightweight source code editor supporting C, C++, Java, and Python.',
    publisher: 'Open Source OS',
    defaultInstalled: true,
    appId: 'ide',
  },
  {
    id: 'firefox',
    name: 'Firefox Web Browser',
    version: '134.0',
    latestVersion: '134.0.2',
    category: 'Internet',
    source: 'snap',
    sizeMB: 245.0,
    summary: 'Fast, privacy-focused web browser with tracking protection.',
    publisher: 'Mozilla',
    defaultInstalled: false,
    appId: 'browser',
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    version: '3.0.21',
    latestVersion: '3.0.21',
    category: 'Media',
    source: 'snap',
    sizeMB: 132.7,
    summary: 'Open-source multimedia player supporting local audio and video files.',
    publisher: 'VideoLAN',
    defaultInstalled: false,
    appId: 'viewer',
  },
  {
    id: 'gimp',
    name: 'GNU Image Editor',
    version: '2.10.38',
    latestVersion: '2.10.38',
    category: 'Media',
    source: 'snap',
    sizeMB: 184.2,
    summary: 'Raster graphics editor for photo retouching and image composition.',
    publisher: 'GIMP Team',
    defaultInstalled: false,
    appId: 'viewer',
  },
  {
    id: 'docker',
    name: 'Docker Engine',
    version: '27.3.1',
    latestVersion: '27.4.0',
    category: 'Development',
    source: 'apt',
    sizeMB: 112.0,
    summary: 'Container runtime for packaging and isolating software workloads.',
    publisher: 'Docker Inc.',
    defaultInstalled: false,
  },
  {
    id: 'tmux',
    name: 'tmux',
    version: '3.4-1',
    latestVersion: '3.4-1',
    category: 'Utilities',
    source: 'apt',
    sizeMB: 1.4,
    summary: 'Terminal multiplexer for running persistent split-pane sessions.',
    publisher: 'Canonical',
    defaultInstalled: false,
  },
  {
    id: 'neovim',
    name: 'Neovim',
    version: '0.10.2',
    latestVersion: '0.10.2',
    category: 'Development',
    source: 'apt',
    sizeMB: 19.3,
    summary: 'Hyperextensible Vim-based text editor with Lua configuration.',
    publisher: 'Neovim',
    defaultInstalled: false,
    appId: 'editor',
  },
  {
    id: 'gnome-tweaks',
    name: 'Desktop Tweaks',
    version: '46.1',
    latestVersion: '46.1',
    category: 'Utilities',
    source: 'apt',
    sizeMB: 3.8,
    summary: 'Customize fonts, dock placement, window actions, and desktop behaviors.',
    publisher: 'GNOME Project',
    defaultInstalled: false,
    appId: 'settings',
  },
  {
    id: 'libreoffice',
    name: 'LibreOffice Writer',
    version: '24.8.3',
    latestVersion: '24.8.4',
    category: 'Utilities',
    source: 'snap',
    sizeMB: 318.5,
    summary: 'Open-source office document suite compatible with ODT and DOCX.',
    publisher: 'The Document Foundation',
    defaultInstalled: false,
    appId: 'editor',
  },
  {
    id: 'wireshark',
    name: 'Wireshark',
    version: '4.4.2',
    latestVersion: '4.4.2',
    category: 'System',
    source: 'apt',
    sizeMB: 56.1,
    summary: 'Network protocol analyzer for inspecting traffic and diagnostics.',
    publisher: 'Wireshark Foundation',
    defaultInstalled: false,
    appId: 'monitor',
  },
];

export const DEFAULT_INSTALLED_PACKAGES: string[] = UBUNTU_PACKAGES.filter((p) => p.defaultInstalled).map((p) => p.id);

export const PACKAGES_STORAGE_KEY = 'opensource_os_packages_v1';

export interface PackageStoreState {
  installed: string[];
  versions: Record<string, string>;
  ufwEnabled: boolean;
}

export function loadPackageState(): PackageStoreState {
  const defaultVersions: Record<string, string> = {};
  for (const p of UBUNTU_PACKAGES) defaultVersions[p.id] = p.version;
  try {
    const raw = localStorage.getItem(PACKAGES_STORAGE_KEY);
    if (!raw) return { installed: DEFAULT_INSTALLED_PACKAGES, versions: defaultVersions, ufwEnabled: true };
    const parsed = JSON.parse(raw) as Partial<PackageStoreState>;
    return {
      installed: Array.isArray(parsed.installed) ? parsed.installed : DEFAULT_INSTALLED_PACKAGES,
      versions: { ...defaultVersions, ...(parsed.versions ?? {}) },
      ufwEnabled: typeof parsed.ufwEnabled === 'boolean' ? parsed.ufwEnabled : true,
    };
  } catch {
    return { installed: DEFAULT_INSTALLED_PACKAGES, versions: defaultVersions, ufwEnabled: true };
  }
}

export function savePackageState(state: PackageStoreState): void {
  try {
    localStorage.setItem(PACKAGES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function getUpdatablePackages(state: PackageStoreState): PackageDef[] {
  return UBUNTU_PACKAGES.filter(
    (p) => state.installed.includes(p.id) && (state.versions[p.id] ?? p.version) !== p.latestVersion,
  );
}
