import type { SVGProps } from 'react';

/** Spending, review and transaction sheet icons (24 × 24, stroked like `ui/icons`); decorative. */
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

type IconProps = SVGProps<SVGSVGElement>;

/** Pending at the bank: a filled clock. */
export const ClockIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" />
    <path d="M12 6.5V12l3.5 2" className="stroke-page" strokeWidth="2.4" />
  </Icon>
);

/** Review's list view: bullets and lines. */
export const ListIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none" />
  </Icon>
);

/** Split Between Categories: one line forking into two. */
export const SplitIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3 12h7l5-6h5M10 12l5 6h5M17 3l3 3-3 3M17 15l3 3-3 3" />
  </Icon>
);

/** The payee row: two arrows in a circle. */
export const PayeeIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" />
    <path d="M7 10h9l-2.5-2.5M17 14H8l2.5 2.5" className="stroke-page" />
  </Icon>
);

/** The Spending type: a square with a minus. */
export const MinusSquareIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
    <path d="M8 12h8" />
  </Icon>
);

/** The Income type: a square with a plus. */
export const PlusSquareIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
    <path d="M8 12h8M12 8v8" />
  </Icon>
);

/** A menu that opens up or down: ⌃⌄. */
export const UpDownIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m8 9 4-4 4 4M8 15l4 4 4-4" />
  </Icon>
);

/** Approve: a tick in a filled circle. */
export const CheckCircleIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" />
    <path d="m7.5 12.5 3 3 6-6.5" className="stroke-brand" strokeWidth="2.4" />
  </Icon>
);

/** A credit card. */
export const CardIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="currentColor" stroke="none" />
    <path d="M6 14.5h3M11 14.5h2" className="stroke-page" />
  </Icon>
);

/** Cleared: a "c" in a circle, green when cleared and grey otherwise. */
export function ClearedIcon({ cleared, className }: { cleared: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 18 18" className={className ?? 'size-[18px]'} aria-hidden="true">
      <circle cx="9" cy="9" r="9" className={cleared ? 'fill-lime' : 'fill-zero'} />
      <path
        d="M11.6 6.6a3.4 3.4 0 1 0 0 4.8"
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
        className={cleared ? 'stroke-page' : 'stroke-muted'}
      />
    </svg>
  );
}

/** A bank-linked account: two chain links. */
export const LinkIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Icon>
);
