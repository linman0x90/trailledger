import { useSyncExternalStore } from 'react';

import { WA_COUNTIES, type County } from './counties';
import { kv } from './kv';

export type { County };

/** Where the map starts until someone picks: Mason County (Shelton, Hood Canal, Lake Cushman). */
export const DEFAULT_COUNTY_FIPS = '53045';

const REGION_KEY = 'trailledger.region.v1';

const byFips = (fips: string | null | undefined) => WA_COUNTIES.find((c) => c.fips === fips);
const DEFAULT_COUNTY = byFips(DEFAULT_COUNTY_FIPS)!;

/** "Mason County, WA", for headings. */
export const regionLabel = (county: County) => `${county.name}, WA`;

/**
 * Offline-maps id for a county's overview. Mason County keeps the id it had
 * before other counties could be picked, so overviews saved then still count.
 */
export const regionAreaId = (county: County) =>
  county.fips === DEFAULT_COUNTY_FIPS ? 'region' : `region:${county.fips}`;

// --- A tiny store (per device), so the map, banner and settings agree. ---

type State = { county: County; ready: boolean };
let state: State = { county: DEFAULT_COUNTY, ready: false };
let loaded: Promise<County> | null = null;
const listeners = new Set<() => void>();

function setState(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

function load() {
  loaded ??= kv
    .get<{ fips: string }>(REGION_KEY)
    .catch(() => null)
    .then((saved) => {
      const county = byFips(saved?.fips) ?? DEFAULT_COUNTY;
      setState({ county, ready: true });
      return county;
    });
  return loaded;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

/** The county the map opens on. `ready` is false for a moment while the saved choice loads. */
export function useRegion(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** The county the map opens on, once the saved choice has loaded (the current one, if changed since). */
export async function getRegion(): Promise<County> {
  await load();
  return state.county;
}

/** Remembers the county the map should open on, on this device. */
export async function setRegion(fips: string) {
  const county = byFips(fips);
  if (!county) throw new Error('Unknown county');
  await load();
  setState({ county, ready: true });
  await kv.set(REGION_KEY, { fips });
}
