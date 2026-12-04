import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { COLORS } from '@/constants/colors';
import { AuthProvider } from '@/lib/auth';
import { defineRecordingTask } from '@/lib/recording/recorder';
import { registerServiceWorker } from '@/lib/service-worker';

// The OS can wake the app just to deliver background locations, so the task
// must be registered at module load, before any screen renders.
defineRecordingTask();

export default function RootLayout() {
  useEffect(() => {
    registerServiceWorker();
  }, []);

  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: COLORS.forest,
          headerTitleStyle: { color: COLORS.ink },
          contentStyle: { backgroundColor: COLORS.paper },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Map' }} />
        <Stack.Screen name="feed" options={{ title: 'Recent activity' }} />
        <Stack.Screen name="account" options={{ title: 'Account' }} />
        <Stack.Screen name="offline" options={{ title: 'Offline maps' }} />
        <Stack.Screen name="county" options={{ title: 'Starting county' }} />
        <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
        <Stack.Screen name="admin" options={{ title: 'Site admin' }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
        <Stack.Screen name="record/save" options={{ title: 'Save trail', presentation: 'modal' }} />
        <Stack.Screen name="trails/index" options={{ title: 'My trails' }} />
        <Stack.Screen name="trails/[id]" options={{ title: 'Trail' }} />
        <Stack.Screen name="t/[id]" options={{ title: 'Trail' }} />
        <Stack.Screen name="post/[trailId]" options={{ title: 'Add to trail', presentation: 'modal' }} />
        <Stack.Screen name="work/[trailId]" options={{ title: 'Log trail work', presentation: 'modal' }} />
        <Stack.Screen name="groups/index" options={{ title: 'Groups' }} />
        <Stack.Screen name="groups/[id]" options={{ title: 'Group' }} />
      </Stack>
    </AuthProvider>
  );
}
