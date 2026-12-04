import { randomUUID } from 'expo-crypto';

import { getDevicePosition, pickPhotos } from '../pick-photos';

import { deletePhotoFile, keepPhotoFile } from './photo-files';
import type { TrailPhoto } from './types';

/** How many photos can be picked from the library at once. */
const PICK_LIMIT = 10;

export type Spot = { lat: number; lon: number; ele: number | null };

/**
 * Takes a photo or picks some from the library for a trail, and keeps them on
 * the device. Photos without GPS of their own are placed at `fallback` (where
 * the recording is now), or wherever the phone is if that's unknown.
 * Empty if cancelled.
 */
export async function pickTrailPhotos(source: 'camera' | 'library', fallback: Spot | null): Promise<TrailPhoto[]> {
  const picked = await pickPhotos(source, source === 'camera' ? 1 : PICK_LIMIT);
  if (!picked.length) return [];
  const here = picked.some((p) => !p.gps) ? (fallback ?? (await getDevicePosition())) : null;

  const photos: TrailPhoto[] = [];
  for (const photo of picked) {
    const spot = photo.gps ?? here;
    // A photo with no location at all can't go on the map.
    if (!spot) continue;
    const id = randomUUID();
    photos.push({
      id,
      uri: await keepPhotoFile(photo.uri, id),
      width: photo.width,
      height: photo.height,
      lat: spot.lat,
      lon: spot.lon,
      ele: spot.ele,
      takenAt: photo.gps?.takenAt ?? Date.now(),
      locationSource: photo.gps ? 'exif' : 'device',
    });
  }
  if (!photos.length) throw new Error('Couldn’t tell where the photo was taken. Turn on location and try again.');
  return photos;
}

export function deleteTrailPhotos(photos: TrailPhoto[] | undefined) {
  for (const photo of photos ?? []) deletePhotoFile(photo.uri);
}

/** The cover if it's still there, otherwise the first photo. */
export function coverOf(photos: TrailPhoto[] | undefined, coverPhotoId: string | null | undefined) {
  if (!photos?.length) return null;
  return photos.find((p) => p.id === coverPhotoId) ?? photos[0];
}
