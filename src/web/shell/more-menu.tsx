import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useSignOut } from '../auth/auth-api';
import { undoStateQuery, useUndoRedo } from '../lib/commands';
import { MoreIcon, RedoIcon, SettingsIcon, UndoIcon } from '../ui/icons';
import { MENU_ITEM_CLASS, MenuItem, MenuSeparator, PopoverMenu } from '../ui/menu';

/**
 * The "…" button at the right end of every top bar. Its menu has Undo and Redo (with the command they would undo or
 * redo under them), a screen's own items (the Plan's Collapse/Expand, …), Settings and Sign out.
 */
export function MoreMenu({ children }: { children?: ReactNode }) {
  const { data } = useQuery(undoStateQuery);
  const { undo, redo, busy } = useUndoRedo();
  const signOut = useSignOut();
  return (
    <PopoverMenu label="More" icon={<MoreIcon />}>
      {(close) => (
        <>
          <MenuItem
            icon={<UndoIcon />}
            detail={data?.undo?.label}
            aria-label={data?.undo ? `Undo ${data.undo.label}` : 'Undo'}
            mutating
            disabled={!data?.undo || busy}
            onSelect={undo}
          >
            Undo
          </MenuItem>
          <MenuItem
            icon={<RedoIcon />}
            detail={data?.redo?.label}
            aria-label={data?.redo ? `Redo ${data.redo.label}` : 'Redo'}
            mutating
            disabled={!data?.redo || busy}
            onSelect={redo}
          >
            Redo
          </MenuItem>
          {children && (
            <>
              <MenuSeparator />
              {children}
            </>
          )}
          <MenuSeparator />
          <Link to="/settings" role="menuitem" className={MENU_ITEM_CLASS} onClick={close}>
            <SettingsIcon className="size-6 shrink-0" />
            Settings
          </Link>
          <MenuItem mutating disabled={signOut.isPending} onSelect={() => signOut.mutate()}>
            Sign out
          </MenuItem>
        </>
      )}
    </PopoverMenu>
  );
}
