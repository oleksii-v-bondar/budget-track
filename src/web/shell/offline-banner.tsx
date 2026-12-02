import { useEffect, useRef } from 'react';
import { useOnline } from '../lib/online';
import { OfflineIcon } from '../ui/icons';

/**
 * Spec §11 "Offline": explains why every control that changes data is disabled. It sticks to the top; the sticky top
 * bars stick under it (--offline-banner-height).
 */
export function OfflineBanner() {
  const online = useOnline();
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (online || !banner.current) return;
    const root = document.documentElement.style;
    root.setProperty('--offline-banner-height', `${banner.current.offsetHeight}px`);
    return () => {
      root.removeProperty('--offline-banner-height');
    };
  }, [online]);
  if (online) return null;
  return (
    <div
      ref={banner}
      role="status"
      className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-[#2e2808]/95 px-4 py-2 text-sm font-medium text-yellow-200 backdrop-blur-xl"
    >
      <OfflineIcon className="size-4" />
      You're offline. Changes are paused until you're back online.
    </div>
  );
}
