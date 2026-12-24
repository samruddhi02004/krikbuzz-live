import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Icon, Tap } from './kit';
import { font, useTheme } from './theme';

export function Composer({ value, onChange, onSend, placeholder, busy, blocked, max, extra }: {
  value: string; onChange(v: string): void; onSend(): void; placeholder: string; busy: boolean; blocked?: boolean; max: number; extra?: ReactNode;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const off = busy || blocked || !value.trim();
  return (
    <View style={[s.bar, { backgroundColor: t.card, borderTopColor: t.line }]}>
      <TextInput
        value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={t.soft} accessibilityLabel={placeholder} maxLength={max}
        returnKeyType="send" submitBehavior="submit" onSubmitEditing={() => { if (!off) onSend(); }} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[s.input, { backgroundColor: t.sunk, color: t.ink, borderColor: focused ? t.accent : 'transparent' }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
      />
      {extra}
      <Tap onPress={onSend} disabled={off} accessibilityLabel="Send" style={[s.send, { backgroundColor: t.accent, opacity: off && !busy ? 0.45 : 1 }]}>
        {busy ? <ActivityIndicator color={t.onAccent} /> : <Icon name="arrow-up" size={22} color={t.onAccent} />}
      </Tap>
    </View>
  );
}
const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 46, borderRadius: 23, borderWidth: 1.5, paddingHorizontal: 16, fontFamily: font.body, fontSize: 16 },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
