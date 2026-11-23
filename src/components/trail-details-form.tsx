import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { errorMessage } from '@/lib/error-message';
import type { Difficulty } from '@/lib/recording/types';

import { DifficultyPicker } from './difficulty-picker';

export type TrailDetails = { name: string; difficulty: Difficulty | null; description: string | null };

type Props = {
  initial: TrailDetails;
  onSave: (details: TrailDetails) => Promise<void>;
  onCancel: () => void;
  /** Shown under the buttons, e.g. who will see the change. */
  note?: string;
};

/** Edit a trail's name, difficulty and description. */
export function TrailDetailsForm({ initial, onSave, onCancel, note }: Props) {
  const [name, setName] = useState(initial.name);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [description, setDescription] = useState(initial.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = name.trim().length > 0 && !saving;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: name.trim(), difficulty, description: description.trim() || null });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.label}>Trail name</Text>
      <TextInput value={name} onChangeText={setName} style={styles.input} maxLength={120} autoFocus />
      <Text style={styles.label}>Difficulty</Text>
      <DifficultyPicker value={difficulty} onChange={setDifficulty} />
      <Text style={styles.label}>Description</Text>
      <TextInput
        value={description}
        onChangeText={setDescription}
        placeholder="Parking, trail conditions, highlights…"
        placeholderTextColor="#9b968b"
        style={[styles.input, styles.multiline]}
        multiline
        maxLength={4000}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.row}>
        <Pressable style={[styles.button, styles.secondary]} onPress={onCancel} accessibilityRole="button">
          <Text style={styles.secondaryText}>Cancel</Text>
        </Pressable>
        <Pressable
          style={[styles.button, styles.primary, !canSave && styles.disabled]}
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button">
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save</Text>}
        </Pressable>
      </View>
      {note && <Text style={styles.note}>{note}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  label: { fontWeight: '600', color: COLORS.ink, marginTop: 4 },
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
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 10, marginTop: 6 },
  button: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.45 },
  error: { color: COLORS.record },
  note: { color: COLORS.muted, fontSize: 12, textAlign: 'center' },
});
