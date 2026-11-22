import * as Location from 'expo-location';

import { emitRecordedPoints } from './events';
import { toTrackPoint } from './location-point';
import { trackStore } from './store';

/**
 * Browser recorder. Browsers stop sending location when the page is hidden or
 * the phone is locked, so web recording only works with the page open; the
 * native apps are the way to record long hikes.
 */

export function defineRecordingTask() {
  // Background tasks don't exist in the browser.
}

let watch: Location.LocationSubscription | null = null;
let wakeLock: { release(): Promise<void> } | null = null;

export type StartResult = { background: boolean };

export async function startRecording(): Promise<StartResult> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Location permission is needed to record a trail. Allow it in your browser settings.');
  }
  if ((await trackStore.getActiveStartedAt()) == null) {
    await trackStore.setActiveStartedAt(Date.now());
  }

  watch?.remove();
  watch = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 3000 },
    async (location) => {
      const kept = await trackStore.appendActivePoints([toTrackPoint(location)]);
      if (kept.length) emitRecordedPoints(kept);
    },
  );

  // Keep the screen on while recording, where supported.
  try {
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
    wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
  } catch {
    wakeLock = null;
  }

  return { background: false };
}

export async function stopRecording() {
  watch?.remove();
  watch = null;
  await wakeLock?.release().catch(() => undefined);
  wakeLock = null;
}

export async function isRecordingRunning(): Promise<boolean> {
  return watch != null;
}
