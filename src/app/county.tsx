import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { WA_COUNTIES } from '@/lib/counties';
import { errorMessage } from '@/lib/error-message';
import { setRegion, useRegion } from '@/lib/region';

/** Pick the county the map opens on. Saved on this device. */
export default function CountyScreen() {
  const router = useRouter();
  const { county } = useRegion();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? WA_COUNTIES.filter((c) => c.name.toLowerCase().includes(q)) : WA_COUNTIES;
  }, [query]);

  const pick = async (fips: string) => {
    setError(null);
    try {
      await setRegion(fips);
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <FlatList
      data={matches}
      keyExtractor={(c) => c.fips}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.intro}>
            The map opens on this county. You can still pan anywhere, and trails show wherever they are.
          </Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search Washington counties"
            placeholderTextColor="#9b968b"
            style={styles.input}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => matches.length === 1 && pick(matches[0].fips)}
          />
          {error && <Text style={styles.error}>{error}</Text>}
        </View>
      }
      ListEmptyComponent={<Text style={styles.muted}>No county matches “{query.trim()}”.</Text>}
      renderItem={({ item }) => {
        const selected = item.fips === county.fips;
        return (
          <Pressable
            onPress={() => pick(item.fips)}
            style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ selected }}>
            <Text style={[styles.name, selected && styles.selectedText]}>{item.name}</Text>
            {selected && <Text style={styles.selectedText}>✓</Text>}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 6, maxWidth: 560, width: '100%', alignSelf: 'center' },
  header: { gap: 12, marginBottom: 6 },
  intro: { color: COLORS.muted, lineHeight: 20 },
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
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  selected: { borderColor: COLORS.forest, borderWidth: 2 },
  pressed: { opacity: 0.7 },
  name: { color: COLORS.ink, fontSize: 16 },
  selectedText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  muted: { color: COLORS.muted, textAlign: 'center', marginTop: 12 },
  error: { color: COLORS.record },
});
