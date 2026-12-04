import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { cleanCode, isCompleteCode, looksLikeEmail } from '@/lib/email-code';
import { sendEmailCode, verifyEmailCode } from '@/lib/email-sign-in';
import { errorMessage } from '@/lib/error-message';
import { useRegion } from '@/lib/region';

/** Sign in with Google or an emailed code, or (when signed in) change your display name and sign out. */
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

  // Signing in is a step on the way somewhere; land on the map (back to it, if it's underneath).
  const toMap = () => router.dismissTo('/');

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      // On the web this leaves for Google and comes back to the map; on phones it finishes here.
      if (await signInWithGoogle()) toMap();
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
        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.fine}>or</Text>
          <View style={styles.dividerLine} />
        </View>
        <EmailSignIn onSignedIn={toMap} />
        <Text style={styles.fine}>
          Only your name and profile picture are shown to other neighbors. Your email address is never shown.
        </Text>
      </View>
      <Pressable onPress={() => router.push('/offline')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
        <Text style={styles.label}>Offline maps</Text>
        <Text style={styles.linkText}>›</Text>
      </Pressable>
      <StartingCountyLink />
    </ScrollView>
  );
}

/** Email a 6-digit code, then type it in. Works the same on phones, in browsers and in the home-screen app. */
function EmailSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      await sendEmailCode(email);
      setSentTo(email.trim());
      setCode('');
    });

  const resend = () =>
    run(async () => {
      if (!sentTo) return;
      await sendEmailCode(sentTo);
      setCode('');
      setNotice('A new code is on its way. Use the newest email.');
    });

  // Returning neighbors go on to the map. A brand-new account stays here: the signed-in view
  // asks what neighbors should call them (until then they're named after their email address).
  const verify = () =>
    run(async () => {
      const user = await verifyEmailCode(sentTo!, code);
      if (user?.user_metadata?.name) onSignedIn();
    });

  if (!sentTo) {
    const canSend = looksLikeEmail(email) && !busy;
    return (
      <View style={styles.emailBlock}>
        <Text style={styles.label}>Sign in with email</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor="#9b968b"
          style={styles.input}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          inputMode="email"
          returnKeyType="send"
          onSubmitEditing={canSend ? send : undefined}
          maxLength={254}
        />
        <Pressable
          onPress={send}
          disabled={!canSend}
          style={[styles.primary, !canSend && styles.disabled]}
          accessibilityRole="button">
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Email me a sign-in code</Text>}
        </Pressable>
        <Text style={styles.fine}>New here? The same code creates your account.</Text>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  const canVerify = isCompleteCode(code) && !busy;
  return (
    <View style={styles.emailBlock}>
      <Text style={styles.label}>Enter the code we emailed you</Text>
      <Text style={styles.text}>
        Sent to <Text style={styles.strong}>{sentTo}</Text>. It can take a minute to arrive. Check spam if you don’t see
        it.
      </Text>
      <TextInput
        value={code}
        onChangeText={(t) => setCode(cleanCode(t))}
        placeholder="123456"
        placeholderTextColor="#9b968b"
        style={[styles.input, styles.codeInput]}
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={canVerify ? verify : undefined}
        accessibilityLabel="Sign-in code"
      />
      <Pressable
        onPress={verify}
        disabled={!canVerify}
        style={[styles.primary, !canVerify && styles.disabled]}
        accessibilityRole="button">
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Sign in</Text>}
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
      {notice && <Text style={styles.fine}>{notice}</Text>}
      <View style={styles.linkRow}>
        <Pressable onPress={resend} disabled={busy} hitSlop={8} accessibilityRole="button">
          <Text style={styles.link}>Send a new code</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setSentTo(null);
            setError(null);
            setNotice(null);
          }}
          disabled={busy}
          hitSlop={8}
          accessibilityRole="button">
          <Text style={styles.link}>Use a different email</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Which county the map opens on (per device). */
function StartingCountyLink() {
  const router = useRouter();
  const { county } = useRegion();
  return (
    <Pressable onPress={() => router.push('/county')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
      <View style={styles.flex}>
        <Text style={styles.label}>Map starts in</Text>
        <Text style={styles.fine}>{county.name}</Text>
      </View>
      <Text style={styles.linkText}>›</Text>
    </Pressable>
  );
}

function SignedIn() {
  const router = useRouter();
  const { profile, session, isAdmin, signOut, updateDisplayName } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Email sign-ups start out named after their address ("pat" from pat@…); ask them to pick a real name.
  const needsName = session?.user.app_metadata.provider === 'email' && !session.user.user_metadata?.name;

  const currentName = name ?? profile?.display_name ?? '';
  // A new email account may keep its suggested name; saving it still counts as choosing.
  const changed =
    currentName.trim().length > 0 && (needsName || (name != null && name.trim() !== profile?.display_name));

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

      <View style={[styles.card, needsName && styles.highlight]}>
        <Text style={styles.label}>{needsName ? 'What should neighbors call you?' : 'Name shown to neighbors'}</Text>
        {needsName && (
          <Text style={styles.fine}>
            We filled in the start of your email address. Change it to the name your neighbors know you by.
          </Text>
        )}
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

      {isAdmin && (
        <Pressable onPress={() => router.push('/admin')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
          <View style={styles.flex}>
            <Text style={styles.label}>Site admin</Text>
            <Text style={styles.fine}>People and roles, groups, trails and photos</Text>
          </View>
          <Text style={styles.linkText}>›</Text>
        </Pressable>
      )}

      <Pressable onPress={() => router.push('/groups')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
        <Text style={styles.label}>Your groups</Text>
        <Text style={styles.linkText}>›</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/offline')} style={[styles.card, styles.linkCard]} accessibilityRole="link">
        <Text style={styles.label}>Offline maps</Text>
        <Text style={styles.linkText}>›</Text>
      </Pressable>
      <StartingCountyLink />

      <Pressable onPress={signOut} style={styles.signOut} accessibilityRole="button">
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/delete-account')} style={styles.deleteLink} accessibilityRole="link">
        <Text style={styles.fine}>Delete account</Text>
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
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  emailBlock: { gap: 10 },
  strong: { fontWeight: '700' },
  codeInput: { fontSize: 22, letterSpacing: 6, textAlign: 'center' },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  link: { color: COLORS.forest, fontWeight: '700' },
  highlight: { borderColor: COLORS.forest, borderWidth: 2 },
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
  deleteLink: { alignItems: 'center', paddingBottom: 12 },
});
