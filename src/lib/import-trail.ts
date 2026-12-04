import { parseGpsFile, type ImportedTrail } from './gps-import';

let pending: ImportedTrail | null = null;

/**
 * Lets the person pick a GPS file and reads the trail in it. Null if they
 * cancel. Throws a readable error for files it can't use.
 */
export async function pickGpsFile(): Promise<ImportedTrail | null> {
  // Loaded on first use, so an app build without the file picker still opens My trails.
  let DocumentPicker: typeof import('expo-document-picker');
  try {
    DocumentPicker = await import('expo-document-picker');
  } catch {
    throw new Error('This version of the app can’t open files yet. Update the app to import GPS files.');
  }
  // Phones label GPX, FIT and friends inconsistently (often as plain binary), so allow any file.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const bytes = asset.file
    ? new Uint8Array(await asset.file.arrayBuffer())
    : new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
  return parseGpsFile(asset.name, bytes);
}

/** Hands an imported trail to the save screen. */
export function setPendingImport(trail: ImportedTrail | null) {
  pending = trail;
}

export function getPendingImport(): ImportedTrail | null {
  return pending;
}
