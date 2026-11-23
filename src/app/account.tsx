import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/error-message';

/** Sign in with Google, or (when signed in) change your display name and sign out. */
export default function AccountScreen() {
  const auth = useAuth();

  if (!auth.ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  return auth.userId ? <SignedIn /> : <SignedOut />;
}

function SignedOut() {
  const router = useRouter();
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Join your neighbors on TrailLedger</Text>
        <Text style={styles.text}>
          Trails are shared within groups of neighbors. Sign in to start or join a group, share trails you record,
          report trail conditions and add photos.
        </Text>
        <Pressable
          onPress={signIn}
          disabled={busy}
          style={({ pressed }) => [styles.googleButton, (pressed || busy) && styles.pressed]}
          accessibilityRole="button">
          {busy ? <ActivityIndicator color={COLORS.ink} /> : <Text style={styles.googleText}>Continue with Google</Text>}
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
        <Text style={styles.fine}>
          Only your name and profile picture are shown to other neighbors. Your email address is never shown.
        </Text>
      </View>
      <Pressable onPress={() => router.push('/offline')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
        <Text style={styles.label}>Offline maps</Text>
        <Text style={styles.linkText}>›</Text>
      </Pressable>
    </ScrollView>
  );
}

function SignedIn() {
  const router = useRouter();
  const { profile, session, signOut, updateDisplayName } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const currentName = name ?? profile?.display_name ?? '';
  const changed = name != null && name.trim() !== profile?.display_name && name.trim().length > 0;

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await updateDisplayName(currentName);
      setName(null);
      setMessage('Saved.');
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={[styles.card, styles.profileCard]}>
        <Avatar name={profile?.display_name ?? null} url={profile?.avatar_url ?? null} size={64} />
        <View style={styles.flex}>
          <Text style={styles.title}>{profile?.display_name ?? '…'}</Text>
          <Text style={styles.fine}>{session?.user.email}</Text>
          {profile && profile.role !== 'member' && <Text style={styles.role}>{profile.role}</Text>}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Name shown to neighbors</Text>
        <TextInput
          value={currentName}
          onChangeText={setName}
          style={styles.input}
          maxLength={80}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={changed ? save : undefined}
        />
        <Pressable
          onPress={save}
          disabled={!changed || saving}
          style={[styles.primary, (!changed || saving) && styles.disabled]}
          accessibilityRole="button">
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save name</Text>}
        </Pressable>
        {message && <Text style={styles.fine}>{message}</Text>}
      </View>

      <Pressable onPress={() => router.push('/groups')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
        <Text style={styles.label}>Your groups</Text>
        <Text style={styles.linkText}>›</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/offline')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
        <Text style={styles.label}>Offline maps</Text>
        <Text style={styles.linkText}>›</Text>
      </Pressable>

      <Pressable onPress={signOut} style={styles.signOut} accessibilityRole="button">
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  content: { padding: 16, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 18, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
  text: { color: COLORS.ink, lineHeight: 21 },
  fine: { color: COLORS.muted, fontSize: 13 },
  role: { color: COLORS.moss, fontWeight: '700', fontSize: 12, textTransform: 'uppercase', marginTop: 2 },
  googleButton: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#c9c4b8',
    backgroundColor: '#fff',
  },
  googleText: { fontWeight: '700', fontSize: 16, color: COLORS.ink },
  pressed: { opacity: 0.7 },
  error: { color: COLORS.record },
  label: { fontWeight: '600', color: COLORS.ink },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: COLORS.ink,
    backgroundColor: '#fff',
  },
  primary: { backgroundColor: COLORS.forest, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.45 },
  linkCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { color: COLORS.muted, fontSize: 22 },
  signOut: { alignItems: 'center', paddingVertical: 12 },
  signOutText: { color: COLORS.record, fontWeight: '600' },
});
