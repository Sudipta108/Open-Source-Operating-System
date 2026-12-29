import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { WALLPAPERS } from '../os/constants';
import { useOs } from '../os/OsContext';
import { isImageNode, normalizePath } from '../os/vfs';

interface ViewerAppProps {
  windowId: string;
  launchData?: Record<string, string>;
}

export function ViewerApp({ windowId, launchData }: ViewerAppProps) {
  const { vfs, updateSettings, updateWindowTitle, notify } = useOs();

  const images = useMemo(
    () => Object.values(vfs).filter((n) => isImageNode(n) && n.mediaUrl).sort((a, b) => a.name.localeCompare(b.name)),
    [vfs],
  );

  const [activePath, setActivePath] = useState<string>(() => {
    if (launchData?.path) return normalizePath(launchData.path);
    return images[0]?.path ?? '';
  });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    if (launchData?.path) {
      setActivePath(normalizePath(launchData.path));
      setZoom(1);
      setRotation(0);
    }
  }, [launchData?._seq, launchData?.path]);

  const activeIdx = images.findIndex((img) => img.path === activePath);
  const activeNode = activeIdx >= 0 ? images[activeIdx] : images[0];

  useEffect(() => {
    updateWindowTitle(windowId, activeNode ? `${activeNode.name} — Image Viewer` : 'Image Viewer');
  }, [activeNode, updateWindowTitle, windowId]);

  const step = (delta: number) => {
    if (images.length === 0) return;
    const nextIdx = (Math.max(0, activeIdx) + delta + images.length) % images.length;
    setActivePath(images[nextIdx].path);
    setZoom(1);
    setRotation(0);
  };

  const handleSetWallpaper = () => {
    if (!activeNode) return;
    const matched = WALLPAPERS.find((w) => w.url === activeNode.mediaUrl);
    if (matched) {
      updateSettings({ wallpaperId: matched.id });
      notify('Wallpaper Updated', `Desktop wallpaper set to ${matched.name}.`);
    }
  };

  if (!activeNode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-2 p-8">
        <ImageIcon size={32} className="opacity-45" />
        <span className="text-sm">No images found in Pictures</span>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0d1116] text-slate-100">
      {/* Toolbar */}
      <div className="h-11 px-3 border-b border-white/10 bg-[#141921] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => step(-1)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white/10"
            title="Previous image"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-xs font-medium px-1.5 truncate max-w-[160px]">{activeNode.name}</span>
          <button
            type="button"
            onClick={() => step(1)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white/10"
            title="Next image"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white/10"
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <span className="text-[11px] font-mono tabular-nums w-10 text-center text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white/10"
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white/10"
            title="Rotate"
          >
            <RotateCw size={14} />
          </button>
          <button
            type="button"
            onClick={handleSetWallpaper}
            className="ml-1.5 h-7 px-2.5 rounded-md bg-[var(--os-accent)] text-white text-xs font-medium hover:opacity-90 whitespace-nowrap"
          >
            Set as Wallpaper
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden p-4">
        <img
          src={activeNode.mediaUrl}
          alt={activeNode.name}
          referrerPolicy="no-referrer"
          style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
          className="max-h-full max-w-full object-contain rounded-lg transition-transform duration-150 shadow-2xl"
        />
      </div>
    </div>
  );
}
