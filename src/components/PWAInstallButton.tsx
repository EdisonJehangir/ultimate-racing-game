import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="game-btn flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-950/75 border border-amber-400/50 text-amber-200 hover:bg-slate-900/90 hover:border-amber-300 text-xs font-semibold tracking-wide cursor-pointer whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="game-btn flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-950/75 border border-white/20 text-slate-100 hover:bg-slate-900/90 text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-amber-300" />
          Add to Home
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 pointer-events-auto">
            <div className="w-full max-w-sm rounded-xl bg-slate-900 border border-white/15 p-5 text-left">
              <h3 className="font-display text-lg font-bold text-white">Install on iPhone / iPad</h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                1. Tap the <strong className="text-white">Share</strong> icon in Safari.<br />
                2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="game-btn mt-4 w-full rounded-lg bg-amber-500 hover:bg-amber-400 py-2 text-sm font-bold text-slate-950 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
