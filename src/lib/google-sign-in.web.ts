import { supabase } from './supabase';

/**
 * Sends the browser to Google; it comes back to the map, where the Supabase
 * client finishes sign-in from the address bar on load. Resolves false: the
 * page is leaving, so sign-in isn't finished yet.
 */
export async function signInWithGoogle(): Promise<boolean> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/` },
  });
  if (error) throw error;
  return false;
}

/** On web the client handles the callback itself. */
export async function finishSignIn(_callbackUrl: string) {}
