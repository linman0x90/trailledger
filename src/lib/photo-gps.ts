import type { ImagePickerAsset } from 'expo-image-picker';

import { gpsFromExif, type PhotoGps } from './exif';

/** iOS and Android: the picker hands back the EXIF dictionary. */
export async function readPhotoGps(asset: ImagePickerAsset): Promise<PhotoGps | null> {
  return gpsFromExif(asset.exif);
}
