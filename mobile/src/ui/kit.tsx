import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View,
  type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { board, font, marks, personColor, teamColor, useTheme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = Ionicons;
/** The web has no native animation driver, and asking for it logs a warning. */
export const nativeDriver = Platform.OS !== 'web';

const styles = {
  small: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  body: { fontFamily: font.body, fontSize: 15, lineHeight: 21 },
  strong: { fontFamily: font.bold, fontSize: 15, lineHeight: 21 },
  heading: { fontFamily: font.bold, fontSize: 18, lineHeight: 24 },
  title: { fontFamily: font.numBold, fontSize: 30, lineHeight: 34 },
  num: { fontFamily: font.num, fontSize: 17, lineHeight: 21, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export function T({ v = 'body', color, soft, style, ...rest }: TextProps & { v?: keyof typeof styles; color?: string; soft?: boolean }) {
  const t = useTheme();
  return <Text maxFontSizeMultiplier={1.6} {...rest} style={[styles[v], { color: color ?? (soft ? t.soft : t.ink) }, style]} />;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (live) setReduced(r); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduced;
}

/** A pressable that gives slightly under the thumb. */
export function Tap({ style, children, disabled, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const t = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const [focused, setFocused] = useState(false);
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: nativeDriver, speed: 40, bounciness: 4 }).start();
  return (
    <Pressable
      accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled: !!disabled, ...rest.accessibilityState }} {...rest}
      onPressIn={() => to(0.965)} onPressOut={() => to(1)} onFocus={(e) => setFocused(Platform.OS === 'web' && !!(e.target as unknown as Element).matches?.(':focus-visible'))} onBlur={() => setFocused(false)}
    >
      <Animated.View style={[style, { transform: [{ scale }] }, focused && { outlineWidth: 2, outlineStyle: 'solid', outlineColor: t.four, outlineOffset: 2 }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

export function Button({ label, onPress, busy, disabled, kind = 'primary', icon, style }: {
  label: string; onPress(): void; busy?: boolean; disabled?: boolean; kind?: 'primary' | 'quiet'; icon?: IconName; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const primary = kind === 'primary';
  const color = primary ? t.onAccent : t.accent;
  return (
    <Tap onPress={onPress} disabled={disabled || busy} accessibilityLabel={label} accessibilityState={{ busy }}
      style={[kit.button, { backgroundColor: primary ? t.accent : t.accentWash, opacity: disabled && !busy ? 0.5 : 1 }, style]}>
      {busy ? <ActivityIndicator color={color} /> : <>{icon && <Icon name={icon} size={18} color={color} />}<T v="strong" color={color}>{label}</T></>}
    </Tap>
  );
}

export function IconButton({ name, label, onPress, color, selected }: { name: IconName; label: string; onPress(): void; color: string; selected?: boolean }) {
  return <Tap onPress={onPress} accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} style={kit.icon}><Icon name={name} size={23} color={color} /></Tap>;
}

export function Segments<V extends string>({ options, value, onChange, label }: { options: { value: V; label: string }[]; value: V; onChange(v: V): void; label: string }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const [cell, setCell] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(0);
  useEffect(() => {
    if (!cell) return;
    // The first placing, and any change of width, happens without a slide.
    if (placed.current !== cell || reduced) x.setValue(at * cell);
    else Animated.spring(x, { toValue: at * cell, speed: 18, bounciness: 4, useNativeDriver: nativeDriver }).start();
    placed.current = cell;
  }, [at, cell, reduced, x]);
  const thumb = { backgroundColor: t.dark ? t.line : t.card };
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[kit.segments, { backgroundColor: t.sunk }]}>
      {!!cell && <Animated.View style={[kit.thumb, thumb, { width: cell, transform: [{ translateX: x }] }]} />}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on}
            onLayout={o === options[0] ? (e) => setCell(e.nativeEvent.layout.width) : undefined} style={[kit.segment, on && !cell && thumb]}>
            <T v="small" numberOfLines={1} color={on ? t.ink : t.soft} style={{ fontFamily: on ? font.bold : font.medium }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => {
  const t = useTheme();
  return <View style={[kit.card, { backgroundColor: t.card, borderColor: t.line }, style]}>{children}</View>;
};

export function Notice({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: { label: string; onPress(): void } }) {
  const t = useTheme();
  return (
    <View style={kit.notice}>
      <View style={[kit.noticeIcon, { backgroundColor: t.sunk }]}><Icon name={icon} size={26} color={t.soft} /></View>
      <T v="heading" accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</T>
      <T soft style={{ textAlign: 'center', maxWidth: 300 }}>{text}</T>
      {action && <Button label={action.label} onPress={action.onPress} style={{ marginTop: 8, paddingHorizontal: 22 }} />}
    </View>
  );
}

export function FormError({ text }: { text: string | null }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[kit.error, { backgroundColor: t.redWash }]}>
      <Icon name="alert-circle" size={18} color={t.red} /><T v="small" color={t.red} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

/** Pulsing blocks shaped like the content that is on its way. */
export function Skeleton({ heights }: { heights: number[] }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([0.45, 1].map((toValue) => Animated.timing(pulse, { toValue, duration: 650, useNativeDriver: nativeDriver }))));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);
  return (
    <View accessible accessibilityLabel="Loading" style={{ gap: 12, padding: 16 }}>
      {heights.map((height, k) => <Animated.View key={k} style={{ height, borderRadius: 10, backgroundColor: t.sunk, opacity: pulse }} />)}
    </View>
  );
}

const chipStyle = (chip: string, t: ReturnType<typeof useTheme>, onBoard: boolean) => {
  if (chip === 'W') return marks.wicket;
  if (chip === '4') return { bg: t.four, fg: t.onFour };
  if (chip === '6') return onBoard ? marks.six : { bg: t.six, fg: t.onSix };
  return onBoard ? { bg: board.chip, fg: board.text } : { bg: t.sunk, fg: t.ink };
};
export function BallChip({ chip, size = 30, onBoard = false }: { chip: string; size?: number; onBoard?: boolean }) {
  const t = useTheme();
  const c = chipStyle(chip, t, onBoard);
  const dot = chip === '0';
  return (
    <View style={{ minWidth: size, height: size, borderRadius: size / 2, paddingHorizontal: chip.length > 1 ? 5 : 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.fg, opacity: 0.75 }} />
        : <Text allowFontScaling={false} style={{ fontFamily: font.numBold, fontSize: size * (chip.length > 1 ? 0.46 : 0.58), color: c.fg }}>{chip}</Text>}
    </View>
  );
}

function Disc({ text, bg, fg, size, ring }: { text: string; bg: string; fg: string; size: number; ring?: boolean }) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2 : 0, borderColor: 'rgba(255,255,255,0.85)' }}>
      <Text allowFontScaling={false} style={{ fontFamily: font.numBold, fontSize: size * 0.38, color: fg }}>{text}</Text>
    </View>
  );
}
export const TeamBadge = ({ id, short, size = 36 }: { id: string; short: string; size?: number }) => <Disc text={short} {...teamColor(id)} size={size} ring />;
export const Avatar = ({ id, name, size = 34 }: { id: string; name: string; size?: number }) => (
  <Disc text={name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase()} bg={personColor(id)} fg="#FFFFFF" size={size} />
);

export const kit = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 10, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  segments: { flexDirection: 'row', padding: 3, borderRadius: 10 },
  thumb: { position: 'absolute', left: 3, top: 3, bottom: 3, borderRadius: 8 },
  segment: { flex: 1, minHeight: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  notice: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28, flexGrow: 1 },
  noticeIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  error: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 10, padding: 10 },
});
