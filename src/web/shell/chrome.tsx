import { createContext, useContext, useEffect } from 'react';

/** Lets a screen hide the tab bar and "+ Transaction" (the Plan's assign keypad docks in their place). */
export const ChromeContext = createContext<(hidden: boolean) => void>(() => {});

/** Hides the tab bar and "+ Transaction" while `hidden` is true (and while the caller is mounted). */
export function useHideChrome(hidden: boolean): void {
  const setHidden = useContext(ChromeContext);
  useEffect(() => {
    if (!hidden) return;
    setHidden(true);
    return () => setHidden(false);
  }, [hidden, setHidden]);
}
