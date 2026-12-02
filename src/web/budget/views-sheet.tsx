import { CheckIcon } from '../ui/icons';
import { BUDGET_FILTERS, type BudgetFilter } from './filters';

/** YNAB's Views, in its order; Overspent (where Home's "Cover" leads) comes last. */
const VIEWS: readonly BudgetFilter[] = ['all', 'underfunded', 'overfunded', 'available', 'snoozed', 'overspent'];

const label = (view: BudgetFilter) => BUDGET_FILTERS.find((filter) => filter.value === view)!.label;

/** The Plan's Views (in a sheet): All, Underfunded, Overfunded, Money Available, Snoozed, with a ✓ on the one shown. */
export function ViewsList({ value, onChange }: { value: BudgetFilter; onChange: (view: BudgetFilter) => void }) {
  return (
    <ul role="group" aria-label="Views" className="divide-y divide-line overflow-hidden rounded-[1.25rem] bg-raised">
      {VIEWS.map((view) => {
        const pressed = view === value;
        return (
          <li key={view} className="mx-4">
            <button
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(view)}
              className="flex min-h-14 w-full items-center justify-between gap-3 text-left text-[17px]"
            >
              {label(view)}
              {pressed && <CheckIcon className="size-6 text-link" strokeWidth={2.5} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
