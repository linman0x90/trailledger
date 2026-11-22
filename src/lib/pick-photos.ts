import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';

import type { PhotoGps } from './exif';
import { readPhotoGps } from './photo-gps';

export type PickedPhoto = {
  /** Local JPEG, already shrunk for upload. */
  uri: string;
  width: number;
  height: number;
  /** Where the photo was taken, from its EXIF data. */
  gps: PhotoGps | null;
};

/** Long edge of uploaded photos. Plenty for a phone screen; keeps uploads quick on weak signal. */
const MAX_EDGE = 1600;

async function shrink(uri: string, width: number, height: number) {
  const context =
    Math.max(width, height) > MAX_EDGE
      ? ImageManipulator.manipulate(uri).resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE })
      : ImageManipulator.manipulate(uri);
  const image = await context.renderAsync();
  // Re-encoding also drops the EXIF block, so the uploaded file carries no hidden metadata.
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Takes a photo or picks up to `limit` from the library. Empty if cancelled. */
export async function pickPhotos(source: 'camera' | 'library', limit: number): Promise<PickedPhoto[]> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Camera access is off. Turn it on in Settings to take photos.');
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    exif: true,
    quality: 1,
    allowsMultipleSelection: source === 'library' && limit > 1,
    selectionLimit: limit,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return [];

  const photos: PickedPhoto[] = [];
  for (const asset of result.assets.slice(0, limit)) {
    const gps = await readPhotoGps(asset);
    photos.push({ ...(await shrink(asset.uri, asset.width, asset.height)), gps });
  }
  return photos;
}

export type DevicePosition = { lat: number; lon: number; ele: number | null };

/** The phone's current position, or null if location is off or it takes too long. */
export async function getDevicePosition(timeoutMs = 10_000): Promise<DevicePosition | null> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return null;
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!position) return null;
    return { lat: position.coords.latitude, lon: position.coords.longitude, ele: position.coords.altitude ?? null };
  } catch {
    return null;
  }
}
