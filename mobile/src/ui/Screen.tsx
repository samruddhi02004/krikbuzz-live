import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { board, MAX_WIDTH, useTheme } from './theme';

/** Green board at the top, paper below, and a phone-width column on larger screens. */
export function Screen({ top, children }: { top: ReactNode; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={{ flex: 1, backgroundColor: t.paper }}>
      <View style={{ backgroundColor: board.bg, paddingTop: insets.top }}>
        <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>{top}</View>
      </View>
      <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>{children}</View>
    </KeyboardAvoidingView>
  );
}
