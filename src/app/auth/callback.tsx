import * as Linking from 'expo-linking';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { finishSignIn } from '@/lib/google-sign-in';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/error-message';

/**
 * Landing spot for trailledger://auth/callback. Usually the in-app browser
 * hands the URL straight back to signInWithGoogle(), but some Android browsers
 * open the app with it instead, so finish sign-in here too.
 */
export default function AuthCallbackScreen() {
  const url = Linking.useLinkingURL();
  const [state, setState] = useState<'working' | 'done' | string>('working');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session && url) await finishSignIn(url);
    })()
      .then(() => !cancelled && setState('done'))
      .catch((e) => !cancelled && setState(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (state === 'done') return <Redirect href="/" />;
  return (
    <View style={styles.center}>
      {state === 'working' ? <ActivityIndicator /> : <Text style={styles.error}>Sign-in failed: {state}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  error: { color: COLORS.record, textAlign: 'center' },
});
