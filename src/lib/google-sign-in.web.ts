import { supabase } from './supabase';

/**
 * Sends the browser to Google; it comes back to the same page, where the
 * Supabase client finishes sign-in from the address bar on load.
 */
export async function signInWithGoogle(): Promise<boolean> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.href },
  });
  if (error) throw error;
  return true;
}

/** On web the client handles the callback itself. */
export async function finishSignIn(_callbackUrl: string) {}
