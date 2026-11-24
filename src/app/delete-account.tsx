import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { deleteMyAccount } from '@/lib/account-deletion';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/error-message';

const CONFIRM_WORD = 'DELETE';

/** Permanently delete your account (required by the app stores for apps with sign-up). */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const { ready, userId, session } = useAuth();
  const [keepShared, setKeepShared] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Your account has been deleted</Text>
        <Text style={styles.textCenter}>
          {keepShared
            ? 'Your shared trails and trail work stay with your groups, without your name. Everything else is gone.'
            : 'Your trails, reports, photos and trail work are gone.'}{' '}
          Trails recorded on this device are still here, on this device only.
        </Text>
        <Pressable style={[styles.button, styles.secondary]} onPress={() => router.dismissTo('/')}
          accessibilityRole="button">
          <Text style={styles.secondaryText}>Back to the map</Text>
        </Pressable>
      </View>
    );
  }

  if (ready && !userId) {
    return (
      <View style={styles.center}>
        <Text style={styles.textCenter}>Sign in to the account you want to delete first.</Text>
        <Pressable style={[styles.button, styles.secondary]} onPress={() => router.replace('/account')}
          accessibilityRole="button">
          <Text style={styles.secondaryText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  const confirmed = typed.trim().toUpperCase() === CONFIRM_WORD;

  const remove = async () => {
    if (!userId || !confirmed) return;
    setBusy(true);
    setError(null);
    try {
      await deleteMyAccount(userId, keepShared);
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.title}>Delete your account</Text>
        {session?.user.email && <Text style={styles.muted}>{session.user.email}</Text>}
        <Text style={styles.text}>This can’t be undone. Deleting your account removes:</Text>
        <Text style={styles.bullet}>• Your name, profile picture, email address and sign-in</Text>
        <Text style={styles.bullet}>• Every photo, condition report and note you posted</Text>
        <Text style={styles.bullet}>• Your group memberships and thanks</Text>
        <Text style={styles.bullet}>
          • Your trails and trail-work entries{keepShared ? ', except the ones you leave for your groups' : ''}
        </Text>
        <Text style={styles.muted}>
          Groups you own on your own pass to their longest-standing member; groups with no other members are
          deleted. Trails recorded on this device stay on this device.
        </Text>
      </View>

      <View style={[styles.card, styles.row]}>
        <View style={styles.flex}>
          <Text style={styles.label}>Leave my shared trails and trail work for my groups</Text>
          <Text style={styles.muted}>
            Trails you shared with a group, and the trail work you logged, stay for its members, shown as shared by “a
            neighbor”. Your name is removed from them.
          </Text>
        </View>
        <Switch
          value={keepShared}
          onValueChange={setKeepShared}
          trackColor={{ true: COLORS.forest }}
          accessibilityLabel="Leave my shared trails and trail work for my groups"
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Type {CONFIRM_WORD} to confirm</Text>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          style={styles.input}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={CONFIRM_WORD}
          placeholderTextColor="#c9c4b8"
          accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
        />
        <Pressable
          onPress={remove}
          disabled={!confirmed || busy}
          style={[styles.button, styles.danger, (!confirmed || busy) && styles.disabled]}
          accessibilityRole="button">
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.dangerText}>Delete my account</Text>}
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>

      <Pressable onPress={() => router.back()} style={styles.cancel} accessibilityRole="button">
        <Text style={styles.cancelText}>Keep my account</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  content: { padding: 16, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 18, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
  text: { color: COLORS.ink, lineHeight: 21 },
  textCenter: { color: COLORS.ink, lineHeight: 21, textAlign: 'center', maxWidth: 420 },
  bullet: { color: COLORS.ink, lineHeight: 21, paddingLeft: 4 },
  label: { fontWeight: '600', color: COLORS.ink },
  muted: { color: COLORS.muted, fontSize: 13, lineHeight: 18 },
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
  button: { paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center' },
  danger: { backgroundColor: COLORS.record, marginTop: 4 },
  dangerText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.45 },
  error: { color: COLORS.record },
  cancel: { alignItems: 'center', paddingVertical: 12 },
  cancelText: { color: COLORS.forest, fontWeight: '700' },
});
