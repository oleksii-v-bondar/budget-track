import { Link, type LinkProps } from '@tanstack/react-router';
import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { cx } from '../ui/cx';
import { ChevronLeftIcon } from '../ui/icons';
import { PILL_BUTTON, ROUND_BUTTON } from '../ui/menu';
import { MoreMenu } from './more-menu';

export { PILL_BUTTON, ROUND_BUTTON };

/** Whether the page has scrolled further down than `threshold` pixels. */
export function useScrolledPast(threshold: number): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const update = () => setPast(window.scrollY > threshold);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [threshold]);
  return past;
}

interface ScreenHeaderProps {
  /** The large title under the bar ("Spending"); it moves into the bar, small and centred, once scrolled away. */
  title?: string;
  /** The bar's left end: a back link, or the Plan's edit and views buttons. */
  left?: ReactNode;
  /** The bar's middle: the Plan's month. */
  center?: ReactNode;
  /** Buttons before "…". */
  actions?: ReactNode;
  /** Replaces the "…" menu (the Plan has its own); `null` leaves it out. */
  more?: ReactNode;
  /** Stays in the bar under its buttons while the page scrolls (the Plan's Ready to Assign). */
  below?: ReactNode;
  /** The sticky bar, e.g. to measure its height. */
  barRef?: Ref<HTMLElement>;
}

/**
 * A screen's top bar and its large title, as in YNAB's iOS app. The bar sticks to the top: transparent at first,
 * translucent and blurred once the page scrolls, when the large title also collapses into a small centred one.
 */
export function ScreenHeader({ title, left, center, actions, more, below, barRef }: ScreenHeaderProps) {
  const scrolled = useScrolledPast(4);
  const collapsed = useScrolledPast(title ? 44 : 4);
  return (
    <>
      <header
        ref={barRef}
        className={cx(
          'sticky top-(--offline-banner-height,0px) z-20 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 transition-colors duration-200',
          scrolled && 'bg-page/75 shadow-[0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-xl',
        )}
      >
        <div className="grid min-h-12 grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex min-w-0 items-center">{left}</div>
          <div className="flex min-w-0 justify-center">
            {center ??
              (title && (
                <span
                  aria-hidden="true"
                  data-testid="collapsed-title"
                  className={cx(
                    'truncate text-[17px] font-semibold transition-opacity duration-200',
                    collapsed ? 'opacity-100' : 'opacity-0',
                  )}
                >
                  {title}
                </span>
              ))}
          </div>
          <div className="flex items-center justify-end gap-2">
            {actions}
            {more === undefined ? <MoreMenu /> : more}
          </div>
        </div>
        {below}
      </header>
      {title && <h1 className="mt-1 mb-2 px-4 text-large-title font-bold tracking-tight">{title}</h1>}
    </>
  );
}

/** A round back button to a parent screen. */
export function BackLink({ to, params, label }: { to: LinkProps['to']; params?: LinkProps['params']; label: string }) {
  return (
    <Link to={to} params={params} aria-label={`Back to ${label}`} className={ROUND_BUTTON}>
      <ChevronLeftIcon />
    </Link>
  );
}
