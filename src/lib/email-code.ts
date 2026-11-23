/** Loose check before asking the server; the server has the final word. */
export const looksLikeEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

/** Codes are digits only; people sometimes paste them with spaces ("123 456"). */
export const cleanCode = (code: string) => code.replace(/\D/g, '');

/** The server sends 6-digit codes by default; allow up to 10 in case that's raised. */
export const isCompleteCode = (code: string) => /^\d{6,10}$/.test(cleanCode(code));

/** Plain-language versions of the auth server's sign-in errors; anything else passes through. */
export function friendlyAuthError(code: string | undefined, message: string): string {
  switch (code) {
    case 'otp_expired':
      return 'That code didn’t work. It may have a typo, or be from an older email (codes expire after an hour). Check it, or send a new code.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many codes requested. Wait a minute, then try again.';
    case 'email_address_invalid':
      return 'That email address doesn’t look right. Check it and try again.';
    case 'signup_disabled':
    case 'email_provider_disabled':
      return 'Email sign-in is turned off right now. Use Google instead.';
    default:
      return message;
  }
}
