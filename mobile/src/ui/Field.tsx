import { useState } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { IconButton, T } from './kit';
import { font, useTheme } from './theme';

export function Field({ label, secret, error, ...rest }: TextInputProps & { label: string; secret?: boolean; error?: boolean }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 5 }}>
      <T v="strong">{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1.5, backgroundColor: t.card, borderColor: error ? t.red : focused ? t.accent : t.line }}>
        <TextInput {...rest} secureTextEntry={secret && hidden} accessibilityLabel={label} placeholderTextColor={t.soft} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          style={[{ flex: 1, minWidth: 0, minHeight: 50, paddingHorizontal: 14, fontFamily: font.body, fontSize: 16, color: t.ink }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]} />
        {secret && <IconButton name={hidden ? 'eye-outline' : 'eye-off-outline'} label={hidden ? 'Show password' : 'Hide password'} color={t.soft} onPress={() => setHidden(!hidden)} />}
      </View>
    </View>
  );
}
