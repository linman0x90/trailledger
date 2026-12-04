import { Directory, File, Paths } from 'expo-file-system';

// Picked photos start out in the cache, which the phone may clear at any time.
// Photos taken on a hike are kept here until the trail is deleted.
const folder = () => new Directory(Paths.document, 'trail-photos');

/** Copies a picked photo somewhere it lasts; returns its new address. */
export async function keepPhotoFile(uri: string, id: string): Promise<string> {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, `${id}.jpg`);
  if (target.exists) target.delete();
  await new File(uri).copy(target);
  return target.uri;
}

export function deletePhotoFile(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}
