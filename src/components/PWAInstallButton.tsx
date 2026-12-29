import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../os/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'compact' | 'row';
  className?: string;
}

export function PWAInstallButton({ variant = 'default', className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const label = isInstallable
    ? 'Install App'
    : isIOS
      ? 'Install on iOS'
      : isAndroid
        ? 'Add to Home Screen'
        : 'Install App';

  return (
    <>
      {variant === 'row' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ${className}`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-lg bg-[var(--os-accent-soft)] text-[var(--os-accent)] inline-flex items-center justify-center shrink-0">
              <Smartphone size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                {label}
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Run fullscreen offline on Android &amp; desktop
              </span>
            </span>
          </span>
          <Download size={15} className="text-[var(--os-accent)] shrink-0" />
        </button>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium bg-[var(--os-accent)] text-white hover:opacity-90 active:scale-[0.98] transition whitespace-nowrap shrink-0 ${className}`}
        >
          <Download size={13} />
          <span>Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`min-h-[40px] px-4 rounded-xl inline-flex items-center gap-2 text-xs font-semibold bg-[var(--os-accent)] text-white shadow-sm hover:opacity-90 active:scale-[0.98] transition whitespace-nowrap shrink-0 ${className}`}
        >
          <Download size={14} />
          <span>{label}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[9998] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171c23] border border-slate-200 dark:border-white/12 p-5 pb-safe shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto -mt-1" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {isIOS ? 'Install on iPhone / iPad' : 'Install on Android'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Add Open Source OS to your home screen
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label="Close install guide"
              >
                <X size={16} />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 list-decimal list-inside">
                <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch OpenOS fullscreen.</li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 list-decimal list-inside">
                <li>Open Chrome&apos;s menu (<strong>⋮</strong>) in the top-right corner.</li>
                <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Confirm to launch OpenOS like a native Android app.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-white/10 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/15 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-3 z-[6500] px-3 py-1.5 rounded-lg bg-amber-600/95 text-white text-xs font-medium shadow-lg inline-flex items-center gap-2 backdrop-blur-sm"
    >
      <WifiOff size={13} />
      <span>Offline — local workspace active</span>
    </div>
  );
}
