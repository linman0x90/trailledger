import { useCallback } from 'react';

import { useAuth } from './auth';
import { fetchMyGroups, type Group } from './groups';
import { useLoader } from './use-loader';

/** Groups the viewer is an approved member of (empty when signed out), refreshed on focus. */
export function useMyGroups() {
  const { userId } = useAuth();
  const load = useCallback((): Promise<Group[]> => (userId ? fetchMyGroups() : Promise.resolve([])), [userId]);
  return useLoader(load);
}

/** Until the user picks, preselect their only group (if they have exactly one). */
export function defaultGroupSelection(picked: string[] | null, groups: Group[] | undefined): string[] {
  if (picked) return picked;
  return groups?.length === 1 ? [groups[0].id] : [];
}
