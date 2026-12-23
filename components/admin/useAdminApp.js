'use client';

import useAdminShellState from './useAdminShellState';
import useAdminActions from './useAdminActions';

/** Вся логика и состояние админки: состояние оболочки + действия. */
export default function useAdminApp() {
  const shell = useAdminShellState();
  const actions = useAdminActions(shell);
  return { ...shell, ...actions };
}
