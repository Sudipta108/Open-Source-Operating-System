export type AppId =
  | 'terminal'
  | 'files'
  | 'editor'
  | 'ide'
  | 'store'
  | 'browser'
  | 'monitor'
  | 'viewer'
  | 'calculator'
  | 'settings';

export type ThemeMode = 'dark' | 'light';
export type AccentId = 'ubuntu' | 'blue' | 'sky' | 'emerald' | 'amber' | 'slate';
export type PowerMode = 'power-saver' | 'balanced' | 'performance';
export type PowerState = 'active' | 'locked' | 'booting' | 'shutdown';
export type SnapSide = 'none' | 'left' | 'right' | 'maximized';

export interface WindowState {
  id: string;
  appId: AppId;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  zIndex: number;
  minimized: boolean;
  maximized: boolean;
  snap: SnapSide;
  workspace: number;
  prevBounds?: { x: number; y: number; width: number; height: number };
  launchData?: Record<string, string>;
}

export type VfsNodeType = 'dir' | 'file';

export interface VfsNode {
  path: string;
  name: string;
  type: VfsNodeType;
  content?: string;
  cSource?: string;
  mediaUrl?: string;
  mime?: string;
  permissions: string;
  owner: string;
  group: string;
  modifiedAt: number;
  createdAt: number;
}

export type VfsMap = Record<string, VfsNode>;

export interface OsSettings {
  theme: ThemeMode;
  accent: AccentId;
  wallpaperId: string;
  hostname: string;
  username: string;
  showDesktopIcons: boolean;
  clock24h: boolean;
  nightLight: boolean;
  volume: number;
  muted: boolean;
  terminalFontSize: number;
  brightness: number;
  powerMode: PowerMode;
  doNotDisturb: boolean;
}

export interface WallpaperDef {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  tone: 'dark' | 'light';
  gradient: string;
}

export interface AppDef {
  id: AppId;
  name: string;
  description: string;
  category: 'System' | 'Utilities' | 'Development' | 'Internet' | 'Media';
  defaultWidth: number;
  defaultHeight: number;
  minWidth: number;
  minHeight: number;
  pinned: boolean;
  allowMultiple: boolean;
}

export interface OsNotification {
  id: string;
  title: string;
  body: string;
  timestamp: number;
}

export interface FileClipboard {
  mode: 'copy' | 'cut';
  paths: string[];
}

export interface OsContextValue {
  vfs: VfsMap;
  settings: OsSettings;
  windows: WindowState[];
  activeWindowId: string | null;
  workspace: number;
  powerState: PowerState;
  bootTime: number;
  notifications: OsNotification[];
  clipboard: FileClipboard | null;
  updateSettings: (patch: Partial<OsSettings>) => void;
  setVfs: (updater: VfsMap | ((prev: VfsMap) => VfsMap)) => void;
  openApp: (appId: AppId, launchData?: Record<string, string>) => string;
  closeWindow: (id: string) => void;
  focusWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  toggleMaximizeWindow: (id: string) => void;
  snapWindow: (id: string, side: SnapSide) => void;
  moveWindow: (id: string, x: number, y: number) => void;
  resizeWindow: (id: string, x: number, y: number, width: number, height: number) => void;
  updateWindowTitle: (id: string, title: string) => void;
  setWorkspace: (ws: number) => void;
  setPowerState: (state: PowerState) => void;
  notify: (title: string, body: string) => void;
  clearNotifications: () => void;
  setClipboard: (cb: FileClipboard | null) => void;
  resetSystem: () => void;
}
