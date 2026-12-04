import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { signInWithGoogle } from './google-sign-in';
import { supabase } from './supabase';

export type Profile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  role: 'member' | 'moderator' | 'admin';
};

type AuthState = {
  /** False until the stored session has been read. */
  ready: boolean;
  session: Session | null;
  userId: string | null;
  profile: Profile | null;
  isModerator: boolean;
  /** Site admin: manages people, roles, groups, trails and photos. */
  isAdmin: boolean;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

async function loadProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url, role')
    .eq('id', userId)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = userId ? loadProfile(userId) : Promise.resolve(null);
    load.then((p) => {
      if (!cancelled) setProfile(p);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const updateDisplayName = useCallback(
    async (name: string) => {
      if (!userId) throw new Error('Sign in first.');
      const { data, error } = await supabase
        .from('profiles')
        .update({ display_name: name.trim() })
        .eq('id', userId)
        .select('id, display_name, avatar_url, role')
        .single();
      if (error) throw error;
      setProfile(data as Profile);
      // Remember that a name was chosen, so email sign-ups aren't asked again.
      // Best effort: the profile above is what neighbors see.
      await supabase.auth.updateUser({ data: { name: name.trim() } }).catch(() => {});
    },
    [userId],
  );

  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      userId,
      profile,
      isModerator: profile?.role === 'moderator' || profile?.role === 'admin',
      isAdmin: profile?.role === 'admin',
      signInWithGoogle,
      signOut,
      updateDisplayName,
    }),
    [ready, session, userId, profile, signOut, updateDisplayName],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
