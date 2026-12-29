import React, { useRef, useState } from 'react';
import { ArrowLeft, Copy, Minus, Square, X } from 'lucide-react';
import { DOCK_RESERVE_HEIGHT, TOP_BAR_HEIGHT } from '../os/constants';
import { useOs } from '../os/OsContext';
import type { SnapSide, WindowState } from '../os/types';
import { useIsMobile } from '../os/useIsMobile';
import { AppIcon } from './AppIcon';

interface WindowFrameProps {
  win: WindowState;
  isActive: boolean;
  onSnapPreview: (side: SnapSide | null) => void;
  children: React.ReactNode;
}

type ResizeDir = 'e' | 's' | 'w' | 'se' | 'sw';

export const WindowFrame = React.memo(function WindowFrame({
  win,
  isActive,
  onSnapPreview,
  children,
}: WindowFrameProps) {
  const {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    moveWindow,
    resizeWindow,
    snapWindow,
  } = useOs();

  const isMobile = useIsMobile();
  const [interacting, setInteracting] = useState(false);
  const dragState = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    wasMaximized: boolean;
    snapHint: SnapSide | null;
  } | null>(null);

  if (win.minimized) return null;

  // Android full-screen touch app shell on mobile viewports
  if (isMobile) {
    if (!isActive) return null;
    return (
      <div
        style={{
          top: `calc(${TOP_BAR_HEIGHT}px + env(safe-area-inset-top, 0px))`,
          bottom: `calc(56px + env(safe-area-inset-bottom, 0px))`,
          zIndex: win.zIndex,
        }}
        className="fixed inset-x-0 flex flex-col overflow-hidden bg-white dark:bg-[#11151a] text-slate-900 dark:text-slate-100 os-overlay-enter"
        role="dialog"
        aria-label={win.title}
      >
        {/* Android-style App Header */}
        <div className="h-12 px-1.5 flex items-center justify-between gap-2 shrink-0 select-none border-b border-slate-200 dark:border-white/10 bg-slate-50/95 dark:bg-[#171c23]/95 backdrop-blur-md">
          <button
            type="button"
            onClick={() => minimizeWindow(win.id)}
            className="h-11 w-11 inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-white/12 transition-colors shrink-0"
            aria-label="Back to home screen"
            title="Home"
          >
            <ArrowLeft size={20} strokeWidth={2} />
          </button>

          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AppIcon appId={win.appId} size="sm" />
            <span className="text-sm font-semibold truncate leading-none">
              {win.title}
            </span>
          </div>

          <button
            type="button"
            onClick={() => closeWindow(win.id)}
            className="h-11 w-11 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 active:bg-rose-500/20 active:text-rose-500 transition-colors shrink-0"
            aria-label="Close app"
            title="Close app"
          >
            <X size={20} strokeWidth={2} />
          </button>
        </div>

        {/* App Content */}
        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#11151a]">
          {children}
        </div>
      </div>
    );
  }

  const handleTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    focusWindow(win.id);

    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
      wasMaximized: win.maximized || win.snap !== 'none',
      snapHint: null,
    };
    setInteracting(true);
  };

  const handleTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragState.current;
    if (!ds) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;

    let baseX = ds.origX;
    let baseY = ds.origY;

    if (ds.wasMaximized && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      const restoredW = win.prevBounds?.width ?? 760;
      baseX = e.clientX - restoredW / 2;
      baseY = TOP_BAR_HEIGHT + 6;
      ds.origX = baseX;
      ds.origY = baseY;
      ds.startX = e.clientX;
      ds.startY = e.clientY;
      ds.wasMaximized = false;
      resizeWindow(win.id, baseX, baseY, restoredW, win.prevBounds?.height ?? 480);
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const nextX = Math.max(-win.width + 120, Math.min(vw - 120, baseX + dx));
    const nextY = Math.max(TOP_BAR_HEIGHT, Math.min(vh - DOCK_RESERVE_HEIGHT - 40, baseY + dy));
    moveWindow(win.id, nextX, nextY);

    let hint: SnapSide | null = null;
    if (e.clientX <= 14) hint = 'left';
    else if (e.clientX >= vw - 14) hint = 'right';
    else if (e.clientY <= TOP_BAR_HEIGHT + 8) hint = 'maximized';
    ds.snapHint = hint;
    onSnapPreview(hint);
  };

  const handleTitlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragState.current;
    if (!ds) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (ds.snapHint) {
      snapWindow(win.id, ds.snapHint);
    }
    dragState.current = null;
    onSnapPreview(null);
    setInteracting(false);
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (win.maximized) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    focusWindow(win.id);
    setInteracting(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = win.x;
    const origY = win.y;
    const origW = win.width;
    const origH = win.height;
    const target = e.currentTarget;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let nextX = origX;
      const nextY = origY;
      let nextW = origW;
      let nextH = origH;

      if (dir.includes('e')) {
        nextW = Math.max(win.minWidth, origW + dx);
      }
      if (dir.includes('w')) {
        const attemptedW = origW - dx;
        if (attemptedW >= win.minWidth) {
          nextW = attemptedW;
          nextX = origX + dx;
        }
      }
      if (dir.includes('s')) {
        nextH = Math.max(win.minHeight, origH + dy);
      }
      resizeWindow(win.id, nextX, nextY, nextW, nextH);
    };

    const onUp = (ev: PointerEvent) => {
      if (target.hasPointerCapture(ev.pointerId)) {
        target.releasePointerCapture(ev.pointerId);
      }
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      setInteracting(false);
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
  };

  const isMax = win.maximized;
  const style: React.CSSProperties = {
    left: isMax ? 0 : win.x,
    top: isMax ? TOP_BAR_HEIGHT : win.y,
    width: isMax ? '100%' : win.width,
    height: isMax ? `calc(100% - ${TOP_BAR_HEIGHT + DOCK_RESERVE_HEIGHT - 8}px)` : win.height,
    zIndex: win.zIndex,
  };

  return (
    <div
      style={style}
      onPointerDown={() => {
        if (!isActive) focusWindow(win.id);
      }}
      className={`fixed flex flex-col overflow-hidden os-window-enter ${
        isMax ? 'rounded-none' : 'rounded-xl'
      } ${isActive ? 'os-window-shadow' : 'os-window-inactive'} ${
        interacting ? 'transition-none' : ''
      } bg-[#f8fafc] dark:bg-[#14181e] text-slate-900 dark:text-slate-100 border border-slate-300/70 dark:border-white/10`}
      role="dialog"
      aria-label={win.title}
    >
      {/* Window Titlebar */}
      <div
        onPointerDown={handleTitlePointerDown}
        onPointerMove={handleTitlePointerMove}
        onPointerUp={handleTitlePointerUp}
        onDoubleClick={() => toggleMaximizeWindow(win.id)}
        className={`h-10 px-3 flex items-center justify-between gap-3 shrink-0 select-none border-b ${
          isActive
            ? 'bg-white/90 dark:bg-[#1a1f27] border-slate-200 dark:border-white/8'
            : 'bg-slate-100/90 dark:bg-[#151920] border-slate-200/70 dark:border-white/5 text-slate-500 dark:text-slate-400'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <AppIcon appId={win.appId} size="xs" />
          <span className="text-[13px] font-medium truncate leading-none">
            {win.title}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => minimizeWindow(win.id)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-200/80 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            title="Minimize"
            aria-label="Minimize window"
          >
            <Minus size={14} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => toggleMaximizeWindow(win.id)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-200/80 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            title={isMax ? 'Restore' : 'Maximize'}
            aria-label={isMax ? 'Restore window' : 'Maximize window'}
          >
            {isMax ? <Copy size={12} strokeWidth={2} /> : <Square size={12} strokeWidth={2} />}
          </button>
          <button
            type="button"
            onClick={() => closeWindow(win.id)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-rose-500 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            title="Close"
            aria-label="Close window"
          >
            <X size={14} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* App Content */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#11151a]">
        {children}
      </div>

      {/* Resize handles */}
      {!isMax && (
        <>
          <div
            onPointerDown={startResize('e')}
            className="absolute top-10 right-0 bottom-3 w-1.5 cursor-ew-resize"
            aria-hidden="true"
          />
          <div
            onPointerDown={startResize('w')}
            className="absolute top-10 left-0 bottom-3 w-1.5 cursor-ew-resize"
            aria-hidden="true"
          />
          <div
            onPointerDown={startResize('s')}
            className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize"
            aria-hidden="true"
          />
          <div
            onPointerDown={startResize('se')}
            className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize"
            aria-hidden="true"
          />
          <div
            onPointerDown={startResize('sw')}
            className="absolute left-0 bottom-0 w-3.5 h-3.5 cursor-nesw-resize"
            aria-hidden="true"
          />
        </>
      )}
    </div>
  );
});
