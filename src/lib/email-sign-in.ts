import type { AuthError } from '@supabase/supabase-js';

import { cleanCode, friendlyAuthError } from './email-code';
import { supabase } from './supabase';

const fail = (error: AuthError) => {
  throw new Error(friendlyAuthError(error.code, error.message));
};

/**
 * Emails a one-time sign-in code. Creates the account on first use, so the same
 * screen serves new and returning neighbors.
 */
export async function sendEmailCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: true },
  });
  if (error) fail(error);
}

/** Signs in with the code from the email. Resolves with the signed-in user. */
export async function verifyEmailCode(email: string, code: string) {
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: cleanCode(code),
    type: 'email',
  });
  if (error) fail(error);
  return data.user;
}
