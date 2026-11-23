import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { kv } from './kv';
import { supabase } from './supabase';

/**
 * "Unread" = something in Recent activity, by someone else, newer than the
 * newest item the neighbor had when they last opened Recent. Kept per account
 * on this device, as the server's own timestamp (so phone clocks don't matter).
 */
const seenKey = (userId: string) => `trailledger.activitySeen.${userId}`;

// Lets Recent clear the map's dot straight away.
const seenListeners = new Set<() => void>();

export async function hasUnreadActivity(userId: string): Promise<boolean> {
  const seen = await kv.get<string>(seenKey(userId));
  let query = supabase
    .from('activity_feed')
    .select('id')
    // Your own posts never count. (A row with no author isn't yours either.)
    .or(`actor_id.is.null,actor_id.neq.${userId}`)
    .limit(1);
  if (seen) query = query.gt('created_at', seen);
  const { data, error } = await query;
  if (error) throw error;
  return data.length > 0;
}

/** Called when Recent is opened: everything up to the newest item counts as read. */
export async function markActivitySeen(userId: string) {
  const { data, error } = await supabase
    .from('activity_feed')
    .select('created_at')
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const newest = (data as { created_at: string }[])[0]?.created_at;
  if (newest) await kv.set(seenKey(userId), newest);
  seenListeners.forEach((l) => l());
}

const CHECK_EVERY_MS = 60_000;

/** True when Recent has something new. Checked on focus and every minute while the screen is open. */
export function useUnreadActivity(): boolean {
  const { userId } = useAuth();
  const [unread, setUnread] = useState<{ userId: string; value: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      const check = () =>
        hasUnreadActivity(userId)
          .then((value) => !cancelled && setUnread({ userId, value }))
          // No signal: keep showing what we last knew.
          .catch(() => undefined);
      check();
      const timer = setInterval(check, CHECK_EVERY_MS);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }, [userId]),
  );

  useEffect(() => {
    if (!userId) return;
    const clear = () => setUnread({ userId, value: false });
    seenListeners.add(clear);
    return () => {
      seenListeners.delete(clear);
    };
  }, [userId]);

  // Ignore a result for an account that has since signed out or switched.
  return unread != null && unread.userId === userId && unread.value;
}
