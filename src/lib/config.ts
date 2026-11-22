/**
 * Server settings. The publishable key is meant to be public: it only lets the
 * app talk to the API, and the database's row-level security decides what each
 * person may read or change. Override both with EXPO_PUBLIC_* env vars to point
 * a dev build at another server.
 */
export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://trailledger.deathgrab.com';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? SITE_URL;

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_LVTdeSSdyez3OD9lay72Wt_T5Ys00BU';

export const PHOTO_BUCKET = 'trail-photos';
