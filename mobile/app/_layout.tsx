import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/lib/session';
import { useReducedMotion } from '@/ui/kit';
import { LogoFilm } from '@/ui/Logo';
import { loadChoice, saveChoice, ThemeChoiceContext, ThemeContext, themes, type ThemeChoice } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function Screens() {
  const { ready } = useSession();
  const reduced = useReducedMotion();
  const [opening, setOpening] = useState(true);
  const showing = opening && !reduced;
  const uncover = useCallback(() => void SplashScreen.hideAsync().catch(() => {}), []);
  const opened = useCallback(() => setOpening(false), []);
  // The still splash stays up until the film has a frame to show, so nothing flashes in between.
  useEffect(() => { if (ready && !showing) uncover(); }, [ready, showing, uncover]);
  if (!ready) return null;
  return (
    <View style={{ flex: 1 }}>
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" options={{ title: 'Krikbuzz Live' }} />
      <Stack.Screen name="match/[id]" options={{ title: 'Match centre' }} />
      <Stack.Screen name="login" options={{ title: 'Log in', presentation: 'modal' }} />
      <Stack.Screen name="profile" options={{ title: 'Profile' }} />
    </Stack>
    {/* The first screen loads underneath, so the score is ready when the film ends. */}
    {showing && <LogoFilm opening onReady={uncover} onDone={opened} />}
    </View>
  );
}

export default function Layout() {
  const system = useColorScheme();
  const [choice, setChoice] = useState<ThemeChoice | null>(null);
  const [loaded, failed] = useFonts({ Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold, BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, ...Ionicons.font });
  useEffect(() => { void loadChoice().then(setChoice); }, []);
  useEffect(() => {
    if (Platform.OS === 'web' && !__DEV__ && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  const picker = useMemo(() => ({ choice: choice ?? 'system', setChoice: (c: ThemeChoice) => { setChoice(c); void saveChoice(c); } }), [choice]);
  const theme = themes[(choice === 'system' || !choice ? system : choice) === 'dark' ? 'dark' : 'light'];
  // A missing font is no reason to keep someone from the score, so a failure falls back to the system font.
  if ((!loaded && !failed) || !choice) return null;
  return (
    <SafeAreaProvider>
      <ThemeChoiceContext value={picker}>
        <ThemeContext value={theme}>
          <StatusBar style="light" />
          <SessionProvider><Screens /></SessionProvider>
        </ThemeContext>
      </ThemeChoiceContext>
    </SafeAreaProvider>
  );
}
