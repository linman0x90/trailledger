import type { ImagePickerAsset } from 'expo-image-picker';

import { gpsFromExif, type PhotoGps } from './exif';

/** Web: the picker doesn't read EXIF, so parse the file itself. */
export async function readPhotoGps(asset: ImagePickerAsset): Promise<PhotoGps | null> {
  if (!asset.file) return null;
  try {
    const exifr = (await import('exifr')).default;
    const data = await exifr.parse(asset.file, { gps: true, exif: true, tiff: true });
    return gpsFromExif(data);
  } catch {
    return null;
  }
}
