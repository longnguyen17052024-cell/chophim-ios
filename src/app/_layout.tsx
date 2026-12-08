import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useMemo, useState } from 'react';

// Instantiates the local module so its OnCreate block registers the expo-video
// HLS transport provider before the first player is created.
import '../../modules/chophim-hls';
import { LaunchChooser } from '@/components/launch-chooser';
import { SourceProvider } from '@/context/source';
import { sourceAccents, theme } from '@/theme';
import type { AppSource } from '@/types/models';

SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash screen may already be hidden (e.g. during fast refresh).
});

export default function RootLayout() {
  // Intentionally not persisted: every cold start asks which catalog to open.
  const [source, setSource] = useState<AppSource | null>(null);

  // Nav chrome (stack headers, badges) follows the active source: gold in
  // Chophim, red in Hentaizet. The chooser itself always stays on gold.
  const navigationTheme = useMemo(
    () => ({
      ...DarkTheme,
      colors: {
        ...DarkTheme.colors,
        primary: source ? sourceAccents[source].accent : theme.colors.brand,
        background: theme.colors.bg,
        card: theme.colors.bg,
        text: theme.colors.text,
        border: theme.colors.border,
        notification: source ? sourceAccents[source].accent : theme.colors.brand,
      },
    }),
    [source]
  );

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style="light" />
      {source ? (
        <SourceProvider source={source} showChooser={() => setSource(null)}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.colors.bg },
              animation: 'slide_from_right',
            }}>
            <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
            <Stack.Screen name="movie/[slug]" />
            <Stack.Screen
              name="player"
              options={{
                presentation: 'fullScreenModal',
                animation: 'fade',
                gestureEnabled: false,
              }}
            />
          </Stack>
        </SourceProvider>
      ) : (
        <LaunchChooser onSelect={setSource} />
      )}
    </ThemeProvider>
  );
}
