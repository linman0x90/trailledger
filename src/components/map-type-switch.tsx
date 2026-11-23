import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { COLORS } from '@/constants/colors';
import { MAP_TYPE_LABEL, type MapType } from '@/lib/map-style';
import { setMapType, useMapType } from '@/lib/map-type';

const TYPES: MapType[] = ['standard', 'topo', 'lidar'];

type Props = {
  /** Where it sits over the map. */
  style?: StyleProp<ViewStyle>;
  /** False when topo and lidar can't load (no signal: the map is the saved offline copy). */
  available: boolean;
};

/** Map / Topo / Lidar, floating over a map. */
export function MapTypeSwitch({ style, available }: Props) {
  const type = useMapType();
  const shown = available ? type : 'standard';

  return (
    <View style={[styles.wrap, style]} accessibilityRole="radiogroup" accessibilityLabel="Map type">
      {TYPES.map((t) => {
        const selected = t === shown;
        const disabled = !available && t !== 'standard';
        return (
          <Pressable
            key={t}
            onPress={() => setMapType(t)}
            disabled={disabled}
            style={[styles.option, selected && styles.selected, disabled && styles.disabled]}
            accessibilityRole="radio"
            aria-checked={selected}
            aria-disabled={disabled}
            accessibilityHint={disabled ? 'Needs a signal' : undefined}>
            <Text style={[styles.text, selected && styles.selectedText]}>{MAP_TYPE_LABEL[t]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 10,
    padding: 3,
    gap: 2,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  option: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  selected: { backgroundColor: COLORS.forest },
  disabled: { opacity: 0.4 },
  text: { color: COLORS.ink, fontWeight: '600', fontSize: 13 },
  selectedText: { color: '#fff' },
});
