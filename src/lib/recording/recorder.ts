import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { emitRecordedPoints } from './events';
import { toTrackPoint } from './location-point';
import { trackStore } from './store';

/**
 * iOS / Android recorder. Uses a background location task so recording keeps
 * going with the screen locked (Android shows a notification while it runs).
 * If background permission is refused, falls back to recording only while
 * the app is open.
 */

export const RECORD_TASK = 'trailledger-record-track';

/** Must run at module load (imported from the root layout) so the OS can wake the task. */
export function defineRecordingTask() {
  if (TaskManager.isTaskDefined(RECORD_TASK)) return;
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(RECORD_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    const kept = await trackStore.appendActivePoints(data.locations.map(toTrackPoint));
    if (kept.length) emitRecordedPoints(kept);
  });
}

let foregroundWatch: Location.LocationSubscription | null = null;

export type StartResult = { background: boolean };

export async function startRecording(): Promise<StartResult> {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) {
    throw new Error('Location permission is needed to record a trail. You can turn it on in Settings.');
  }

  if ((await trackStore.getActiveStartedAt()) == null) {
    await trackStore.setActiveStartedAt(Date.now());
  }

  const background = await Location.requestBackgroundPermissionsAsync().catch(() => ({ granted: false }));
  if (background.granted) {
    await Location.startLocationUpdatesAsync(RECORD_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      distanceInterval: 5,
      timeInterval: 3000,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Recording trail',
        notificationBody: 'TrailLedger is recording your route. Tap to open.',
        notificationColor: '#2F4A2C',
        killServiceOnDestroy: false,
      },
    });
    return { background: true };
  }

  foregroundWatch?.remove();
  foregroundWatch = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 3000 },
    async (location) => {
      const kept = await trackStore.appendActivePoints([toTrackPoint(location)]);
      if (kept.length) emitRecordedPoints(kept);
    },
  );
  return { background: false };
}

export async function stopRecording() {
  foregroundWatch?.remove();
  foregroundWatch = null;
  if (await isRecordingRunning(true)) {
    await Location.stopLocationUpdatesAsync(RECORD_TASK);
  }
}

/** Whether location updates are currently being delivered. */
export async function isRecordingRunning(backgroundOnly = false): Promise<boolean> {
  if (!backgroundOnly && foregroundWatch) return true;
  return Location.hasStartedLocationUpdatesAsync(RECORD_TASK).catch(() => false);
}
