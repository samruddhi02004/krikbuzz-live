import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { nativeDriver, useReducedMotion } from './kit';
import { board, font } from './theme';

/** One tin plate. When its number changes, it turns edge-on and comes back showing the new one. */
const Plate = memo(function Plate({ digit, size }: { digit: string; size: number }) {
  const [shown, setShown] = useState(digit);
  const turn = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();
  const current = useRef(digit);
  useEffect(() => {
    if (digit === current.current) return;
    current.current = digit;
    if (reduced) { turn.setValue(1); setShown(digit); return; }
    // Starting a new turn takes over from one already running. Nothing here stops the value by hand,
    // because stopping it after the swap would leave the plate edge-on and invisible.
    Animated.timing(turn, { toValue: 0, duration: 130, easing: Easing.in(Easing.quad), useNativeDriver: nativeDriver }).start(({ finished }) => {
      if (!finished) return;
      setShown(current.current);
      Animated.spring(turn, { toValue: 1, speed: 18, bounciness: 9, useNativeDriver: nativeDriver }).start();
    });
  }, [digit, reduced, turn]);
  return (
    <Animated.View style={{ width: size * 0.62, height: size, borderRadius: size * 0.09, backgroundColor: board.plate, alignItems: 'center', justifyContent: 'center', transform: [{ scaleY: turn }] }}>
      <Text allowFontScaling={false} style={{ fontFamily: font.numBold, fontSize: size * 0.84, lineHeight: size, color: board.text, includeFontPadding: false }}>{shown}</Text>
      <View style={{ position: 'absolute', left: 0, right: 0, top: size / 2 - 0.5, height: 1, backgroundColor: board.seam, opacity: 0.75 }} />
    </Animated.View>
  );
});

export function Plates({ value, size }: { value: number; size: number }) {
  const digits = String(value).split('');
  return (
    <View style={{ flexDirection: 'row', gap: Math.max(2, size * 0.05) }}>
      {/* Keyed from the right, so the units plate stays the units plate when 99 becomes 100. */}
      {digits.map((d, k) => <Plate key={digits.length - k} digit={d} size={size} />)}
    </View>
  );
}

export function ScorePlates({ runs, wickets, size }: { runs: number; wickets: number; size: number }) {
  return (
    <View accessible accessibilityLabel={`${runs} for ${wickets}`} style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.16 }}>
      <Plates value={runs} size={size} />
      <View style={{ width: size * 0.2, height: Math.max(3, size * 0.07), backgroundColor: board.soft, borderRadius: 2 }} />
      <Plates value={wickets} size={size} />
    </View>
  );
}
