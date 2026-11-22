import { Platform, Share } from 'react-native';

/**
 * Opens the system share sheet for a link (text, email, Facebook...). Browsers
 * without a share sheet get the link copied to the clipboard instead.
 */
export async function shareLink(title: string, url: string) {
  if (Platform.OS !== 'web') {
    // iOS shares `url` as a link; Android only uses `message`.
    await Share.share(Platform.OS === 'ios' ? { title, url } : { title, message: `${title}\n${url}` });
    return;
  }

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    window.alert('Link copied. Paste it into a message or post to share this trail.');
  } catch {
    window.prompt('Copy this link:', url);
  }
}
