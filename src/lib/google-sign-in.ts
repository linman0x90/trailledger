import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from './supabase';

/** Where Google (via the server) sends the user back: trailledger://auth/callback */
export const AUTH_CALLBACK_URL = Linking.createURL('auth/callback');

/**
 * Opens Google sign-in in an in-app browser and finishes it here.
 * Resolves false if the user closed the browser.
 */
export async function signInWithGoogle(): Promise<boolean> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: AUTH_CALLBACK_URL, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_CALLBACK_URL);
  if (result.type !== 'success') return false;

  await finishSignIn(result.url);
  return true;
}

/** Exchanges the one-time code in the callback URL for a session. */
export async function finishSignIn(callbackUrl: string) {
  const url = new URL(callbackUrl);
  const failure = url.searchParams.get('error_description') ?? url.searchParams.get('error');
  if (failure) throw new Error(failure);

  const code = url.searchParams.get('code');
  if (!code) throw new Error('Sign-in did not finish. Please try again.');

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw error;
}
