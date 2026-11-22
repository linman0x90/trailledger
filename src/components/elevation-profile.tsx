import { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import { elevationProfile, formatDistance, formatElevation, type TrackPoint } from '@/lib/geo';

type Props = { points: TrackPoint[]; height?: number };

const PAD = { top: 8, bottom: 4, left: 0, right: 0 };

/** Area chart of elevation (smoothed) against distance along the trail. */
export function ElevationProfile({ points, height = 140 }: Props) {
  const [width, setWidth] = useState(0);
  const profile = useMemo(() => elevationProfile(points), [points]);

  const chart = useMemo(() => {
    if (width === 0 || profile.length < 2) return null;
    const totalDistance = profile[profile.length - 1].distanceM || 1;
    const elevations = profile.map((p) => p.elevationM);
    const min = Math.min(...elevations);
    const max = Math.max(...elevations);
    // Keep at least ~30 m of vertical range so flat walks don't look like cliffs.
    const span = Math.max(max - min, 30);
    const floor = min - (span - (max - min)) / 2;

    const innerW = width - PAD.left - PAD.right;
    const innerH = height - PAD.top - PAD.bottom;
    const x = (d: number) => PAD.left + (d / totalDistance) * innerW;
    const y = (e: number) => PAD.top + innerH - ((e - floor) / span) * innerH;

    const line = profile.map((p, i) => `${i ? 'L' : 'M'}${x(p.distanceM).toFixed(1)},${y(p.elevationM).toFixed(1)}`).join(' ');
    const area = `${line} L${x(totalDistance).toFixed(1)},${height - PAD.bottom} L${PAD.left},${height - PAD.bottom} Z`;
    return { line, area, min, max, totalDistance };
  }, [profile, width, height]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  if (profile.length < 2) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={styles.emptyText}>
          {points.length < 2 ? 'Elevation profile appears after you start moving.' : 'This device did not report elevation.'}
        </Text>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.labels}>
        <Text style={styles.label}>High {formatElevation(chart?.max ?? null)}</Text>
        <Text style={styles.label}>Low {formatElevation(chart?.min ?? null)}</Text>
      </View>
      <View onLayout={onLayout} style={{ height }}>
        {chart && (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#4F7A43" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#4F7A43" stopOpacity={0.08} />
              </LinearGradient>
            </Defs>
            <Line x1={0} x2={width} y1={height - PAD.bottom} y2={height - PAD.bottom} stroke="#c9c4b8" strokeWidth={1} />
            <Path d={chart.area} fill="url(#fill)" />
            <Path d={chart.line} fill="none" stroke="#2F4A2C" strokeWidth={2} strokeLinejoin="round" />
          </Svg>
        )}
      </View>
      <View style={styles.labels}>
        <Text style={styles.label}>0</Text>
        <Text style={styles.label}>{formatDistance(chart?.totalDistance ?? 0)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 },
  label: { fontSize: 12, color: '#6b675e', fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#f3f1ec', borderRadius: 8 },
  emptyText: { color: '#6b675e', fontSize: 13, textAlign: 'center', paddingHorizontal: 16 },
});
