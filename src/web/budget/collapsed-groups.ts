import { useState } from 'react';

const STORAGE_KEY = 'budget-track.collapsed-groups';
const BARS_KEY = 'budget-track.hide-progress-bars';

function readCollapsed(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage may be full or blocked (private browsing); the choice lasts until the page reloads.
  }
}

/**
 * Which category groups the user collapsed on the Budget screen (spec §11). Remembered in this browser's
 * localStorage, not on the server: it is a view preference of one device.
 */
export function useCollapsedGroups() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const save = (next: Set<string>) => {
    setCollapsed(next);
    store(STORAGE_KEY, JSON.stringify([...next]));
  };
  const toggle = (groupId: string) => {
    const next = new Set(collapsed);
    if (!next.delete(groupId)) next.add(groupId);
    save(next);
  };
  return {
    isCollapsed: (groupId: string) => collapsed.has(groupId),
    toggle,
    collapseAll: (groupIds: string[]) => save(new Set([...collapsed, ...groupIds])),
    expandAll: () => save(new Set()),
  };
}

export type CollapsedGroups = ReturnType<typeof useCollapsedGroups>;

/** The Plan's "Hide Progress Bars", remembered on this device like the collapsed groups. */
export function useHideProgressBars() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(BARS_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setHidden(!hidden);
    store(BARS_KEY, String(!hidden));
  };
  return { hidden, toggle };
}
