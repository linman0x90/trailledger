import { StyleSheet, Text, View } from 'react-native';

export type Stat = { label: string; value: string };

/** A row of big numbers with small labels underneath (distance, time, climb...). */
export function StatRow({ stats, compact = false }: { stats: Stat[]; compact?: boolean }) {
  return (
    <View style={styles.row}>
      {stats.map((stat) => (
        <View key={stat.label} style={styles.cell}>
          <Text style={[styles.value, compact && styles.valueCompact]} numberOfLines={1}>
            {stat.value}
          </Text>
          <Text style={styles.label}>{stat.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  cell: { flex: 1, alignItems: 'center' },
  value: { fontSize: 22, fontWeight: '700', color: '#1f2a1d', fontVariant: ['tabular-nums'] },
  valueCompact: { fontSize: 17 },
  label: { fontSize: 11, color: '#6b675e', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 },
});
