import {
  Activity,
  Calculator,
  Code2,
  FileCode2,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Settings,
  ShoppingBag,
  TerminalSquare,
} from 'lucide-react';
import type { AppId } from '../os/types';

interface AppIconProps {
  appId: AppId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const ICON_STYLES: Record<AppId, { bg: string; fg: string; ring: string }> = {
  terminal: { bg: 'bg-[#18202c]', fg: 'text-slate-100', ring: 'ring-white/15' },
  files: { bg: 'bg-[#2563eb]', fg: 'text-white', ring: 'ring-white/20' },
  editor: { bg: 'bg-[#0f766e]', fg: 'text-teal-50', ring: 'ring-white/20' },
  ide: { bg: 'bg-[#1d4ed8]', fg: 'text-sky-100', ring: 'ring-white/20' },
  store: { bg: 'bg-[#e95420]', fg: 'text-white', ring: 'ring-white/25' },
  browser: { bg: 'bg-[#0284c7]', fg: 'text-sky-50', ring: 'ring-white/20' },
  monitor: { bg: 'bg-[#334155]', fg: 'text-emerald-300', ring: 'ring-white/15' },
  viewer: { bg: 'bg-[#475569]', fg: 'text-amber-200', ring: 'ring-white/15' },
  calculator: { bg: 'bg-[#1e293b]', fg: 'text-sky-300', ring: 'ring-white/15' },
  settings: { bg: 'bg-[#3f4a5a]', fg: 'text-slate-100', ring: 'ring-white/15' },
};

const SIZE_MAP = {
  xs: { box: 'h-4 w-4 rounded-[4px]', icon: 10 },
  sm: { box: 'h-7 w-7 rounded-lg', icon: 15 },
  md: { box: 'h-10 w-10 rounded-[11px]', icon: 20 },
  lg: { box: 'h-13 w-13 rounded-2xl', icon: 26 },
};

export function AppIcon({ appId, size = 'md', className = '' }: AppIconProps) {
  const style = ICON_STYLES[appId];
  const dims = SIZE_MAP[size];

  const renderGlyph = () => {
    const props = { size: dims.icon, strokeWidth: 1.85 };
    switch (appId) {
      case 'terminal':
        return <TerminalSquare {...props} />;
      case 'files':
        return <FolderOpen {...props} />;
      case 'editor':
        return <FileCode2 {...props} />;
      case 'ide':
        return <Code2 {...props} />;
      case 'store':
        return <ShoppingBag {...props} />;
      case 'browser':
        return <Globe {...props} />;
      case 'monitor':
        return <Activity {...props} />;
      case 'viewer':
        return <ImageIcon {...props} />;
      case 'calculator':
        return <Calculator {...props} />;
      case 'settings':
        return <Settings {...props} />;
    }
  };

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ring-1 ring-inset shadow-sm ${dims.box} ${style.bg} ${style.fg} ${style.ring} ${className}`}
      aria-hidden="true"
    >
      {renderGlyph()}
    </span>
  );
}
