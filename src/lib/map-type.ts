import { useSyncExternalStore } from 'react';

import { kv } from './kv';
import type { MapType } from './map-style';

const MAP_TYPE_KEY = 'trailledger.mapType.v1';
const TYPES: MapType[] = ['standard', 'topo', 'lidar'];

// A tiny store (per device), so every map on screen shows the same type.
let current: MapType = 'standard';
let loaded = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    kv.get<MapType>(MAP_TYPE_KEY)
      .catch(() => null)
      .then((saved) => {
        if (saved && TYPES.includes(saved) && saved !== current) {
          current = saved;
          notify();
        }
      });
  }
  return () => listeners.delete(listener);
}

/** The map type picked on this device (standard until one is picked). */
export function useMapType(): MapType {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

export function setMapType(type: MapType) {
  current = type;
  loaded = true;
  notify();
  kv.set(MAP_TYPE_KEY, type).catch(() => undefined);
}
