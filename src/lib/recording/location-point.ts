import type { LocationObject } from 'expo-location';

import type { TrackPoint } from '@/lib/geo';

export function toTrackPoint(location: LocationObject): TrackPoint {
  return {
    lat: location.coords.latitude,
    lon: location.coords.longitude,
    ele: location.coords.altitude,
    acc: location.coords.accuracy,
    t: location.timestamp,
  };
}
