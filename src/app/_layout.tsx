import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { COLORS } from '@/constants/colors';
import { defineRecordingTask } from '@/lib/recording/recorder';

// The OS can wake the app just to deliver background locations, so the task
// must be registered at module load, before any screen renders.
defineRecordingTask();

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: COLORS.forest,
          headerTitleStyle: { color: COLORS.ink },
          contentStyle: { backgroundColor: COLORS.paper },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Map' }} />
        <Stack.Screen name="record/save" options={{ title: 'Save trail', presentation: 'modal' }} />
        <Stack.Screen name="trails/index" options={{ title: 'My trails' }} />
        <Stack.Screen name="trails/[id]" options={{ title: 'Trail' }} />
      </Stack>
    </>
  );
}
