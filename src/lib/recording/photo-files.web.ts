/**
 * In the browser a picked photo is a blob: address that dies with the page,
 * so it's kept as a data: address in browser storage instead.
 */
export async function keepPhotoFile(uri: string, _id: string): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  const blob = await (await fetch(uri)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the photo.'));
    reader.readAsDataURL(blob);
  });
}

export function deletePhotoFile(_uri: string) {
  // Nothing to delete: the photo lives inside the saved trail.
}
