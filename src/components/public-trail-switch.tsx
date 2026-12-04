import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { fetchTrailIsPublic, setTrailPublic } from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/error-message';

export const PUBLIC_HINT =
  'Anyone with the link can see the trail and its status, even without signing in. Reports, photos and trail work stay with its groups.';

/** Asks before making a trail public. */
export function confirmMakePublic(name: string) {
  return confirm(
    `Make “${name}” public?`,
    'Anyone with the link can see the trail, its map, details and status, even without signing in. ' +
      'Notes, photos and trail work stay with its groups.',
    'Make public',
  );
}

/** The Public switch for a shared trail, read from and saved to the server. */
export function PublicTrailSwitch({ trailId, trailName }: { trailId: string; trailName: string }) {
  // undefined while loading, null when it can't be read (e.g. offline).
  const [value, setValue] = useState<boolean | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchTrailIsPublic(trailId).then((v) => {
      if (!cancelled) setValue(v);
    });
    return () => {
      cancelled = true;
    };
  }, [trailId]);

  const change = async (makePublic: boolean) => {
    if (makePublic && !(await confirmMakePublic(trailName))) return;
    setSaving(true);
    setError(null);
    try {
      await setTrailPublic(trailId, makePublic);
      setValue(makePublic);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.label}>Public</Text>
          <Text style={styles.hint}>
            {value === null ? 'Connect to the internet to see or change this.' : PUBLIC_HINT}
          </Text>
        </View>
        {value === undefined ? (
          <ActivityIndicator />
        ) : (
          <Switch
            value={value ?? false}
            onValueChange={change}
            disabled={saving || value === null}
            trackColor={{ true: COLORS.forest }}
            accessibilityLabel="Public"
          />
        )}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  label: { color: COLORS.ink, fontWeight: '600' },
  hint: { color: COLORS.muted, fontSize: 12 },
  error: { color: COLORS.record, fontSize: 13 },
});
