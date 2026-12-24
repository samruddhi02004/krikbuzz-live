import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { board, MAX_WIDTH, useTheme } from './theme';

/** Blue header at the top (above the content, which the playing logo dips into), content below, and a phone-width column on larger screens. */
export function Screen({ top, children }: { top: ReactNode; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={{ flex: 1, backgroundColor: t.paper }}>
      <LinearGradient colors={board.gradient} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 1 }} style={{ paddingTop: insets.top, zIndex: 1 }}>
        <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>{top}</View>
      </LinearGradient>
      <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>{children}</View>
    </KeyboardAvoidingView>
  );
}
