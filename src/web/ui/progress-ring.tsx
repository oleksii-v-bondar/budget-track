import { cx } from './cx';

/** A circular progress ring with the percentage in the middle (YNAB's Target card). */
export function ProgressRing({ value, tone = 'lime', size = 120 }: { value: number; tone?: 'lime' | 'yellow'; size?: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const r = 46;
  const circumference = 2 * Math.PI * r;
  // A sliver shows even at 0%, as in YNAB.
  const shown = Math.max(percent / 100, 0.012);
  return (
    <div
      role="progressbar"
      aria-label="Target progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 108 108" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="54" cy="54" r={r} fill="none" strokeWidth="10" className="stroke-zero" />
        <circle
          cx="54"
          cy="54"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeDasharray={`${shown * circumference} ${circumference}`}
          className={cx(percent === 0 ? 'stroke-muted' : tone === 'lime' ? 'stroke-lime' : 'stroke-warn')}
        />
      </svg>
      <span className="text-[26px] font-bold tabular-nums">{percent}%</span>
    </div>
  );
}
