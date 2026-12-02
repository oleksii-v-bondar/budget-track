import { Link } from '@tanstack/react-router';
import type { ComponentType, SVGProps } from 'react';
import { useAttention } from '../home/attention';
import { AccountsIcon, HomeIcon, PlanIcon, ReflectIcon, SpendingIcon } from '../ui/icons';

const tab =
  'flex h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11.5px] font-semibold transition-colors';
// Exactly one colour class at a time: two text colours on one element would leave the winner to CSS order.
const active = { className: 'bg-page/70 text-link', 'aria-current': 'page' } as const;
const inactive = { className: 'text-white' } as const;

const TABS: {
  to: '/home' | '/budget' | '/transactions' | '/accounts' | '/reflect';
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { to: '/home', label: 'Home', icon: HomeIcon },
  { to: '/budget', label: 'Plan', icon: PlanIcon },
  { to: '/transactions', label: 'Spending', icon: SpendingIcon },
  { to: '/accounts', label: 'Accounts', icon: AccountsIcon },
  { to: '/reflect', label: 'Reflect', icon: ReflectIcon },
];

/**
 * The floating tab bar: Home · Plan · Spending · Accounts · Reflect. Home's red badge counts the transactions to
 * review and the overspent categories.
 */
export function BottomNav() {
  const { review, overspent } = useAttention();
  const badge = review + overspent;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex gap-0.5 rounded-full bg-glass p-1 shadow-[0_8px_32px_rgb(0_0_0/0.55)] ring-1 ring-white/12 backdrop-blur-xl">
        {TABS.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className={tab} activeProps={active} inactiveProps={inactive}>
            <span className="relative">
              <Icon className="size-[26px]" />
              {to === '/home' && badge > 0 && (
                <span
                  aria-hidden="true"
                  data-testid="home-badge"
                  className="absolute -top-2 -right-4 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[12px] font-semibold text-white"
                >
                  {badge}
                </span>
              )}
            </span>
            {label}
            {to === '/home' && badge > 0 && <span className="sr-only">, {badge} need attention</span>}
          </Link>
        ))}
      </div>
    </nav>
  );
}
