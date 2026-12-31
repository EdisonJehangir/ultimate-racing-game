import { useCallback, useEffect, useState } from 'react';

interface LockableOrientation {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
}

/**
 * Manages fullscreen display and Android Screen Orientation API landscape locking
 * with safe fallbacks for browsers that restrict programmatic orientation locks.
 */
export function useLandscapeLock() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    syncFullscreen();
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const isTouchDevice = useCallback(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(hover: none) and (pointer: coarse)').matches ||
      /android|mobile/i.test(navigator.userAgent)
    );
  }, []);

  const enterLandscapeFullscreen = useCallback(async (force = false) => {
    if (!force && !isTouchDevice()) return;

    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };

    try {
      if (!document.fullscreenElement) {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
      }
    } catch {
      // Ignore fullscreen rejections in restricted webviews/iframes
    }

    try {
      const orient = screen.orientation as unknown as LockableOrientation | undefined;
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // Screen orientation lock requires supported browser + active fullscreen on Android Chrome
    }
  }, [isTouchDevice]);

  const exitFullscreen = useCallback(async () => {
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> };
    try {
      if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreen();
    } else {
      await enterLandscapeFullscreen(true);
    }
  }, [enterLandscapeFullscreen, exitFullscreen, isFullscreen]);

  return {
    isFullscreen,
    isTouchDevice,
    enterLandscapeFullscreen,
    toggleFullscreen,
  };
}
