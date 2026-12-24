import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { nativeDriver, useReducedMotion } from './kit';
import { board, font } from './theme';

const Half = ({ digit, size, bottom }: { digit: string; size: number; bottom?: boolean }) => {
  const r = size * 0.09;
  return (
    <View style={[{ width: size * 0.62, height: size / 2, overflow: 'hidden', backgroundColor: board.plate }, bottom ? { borderBottomLeftRadius: r, borderBottomRightRadius: r } : { borderTopLeftRadius: r, borderTopRightRadius: r }]}>
      <Text allowFontScaling={false} style={{ width: '100%', textAlign: 'center', marginTop: bottom ? -size / 2 : 0, fontFamily: font.numBold, fontSize: size * 0.84, height: size, lineHeight: size, color: board.text, includeFontPadding: false }}>{digit}</Text>
    </View>
  );
};

/**
 * One split-flap plate. The top half of the old number falls over the middle and lands as the
 * bottom half of the new one. `turn` rests at 0, where only the old number shows, so a new flip
 * can begin from the very first frame without the new number flashing up early.
 */
const Plate = memo(function Plate({ digit, size, arrives }: { digit: string; size: number; arrives: boolean }) {
  const [face, setFace] = useState({ from: arrives ? '' : digit, to: arrives ? '' : digit });
  const turn = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    setFace((f) => (f.to === digit ? f : { from: reduced ? digit : f.to, to: digit }));
  }, [digit, reduced]);
  useLayoutEffect(() => {
    turn.setValue(0);
    if (face.from === face.to) return;
    const run = Animated.timing(turn, { toValue: 1, duration: 480, easing: Easing.inOut(Easing.quad), useNativeDriver: nativeDriver });
    run.start(({ finished }) => { if (finished) setFace((f) => ({ from: f.to, to: f.to })); });
    return () => run.stop();
  }, [face, turn]);
  const half = size / 2;
  return (
    <View style={{ width: size * 0.62, height: size }}>
      <Half digit={face.to} size={size} />
      <Half digit={face.from} size={size} bottom />
      <Animated.View style={{ position: 'absolute', top: 0, height: half, transformOrigin: '50% 100%', opacity: turn.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: [1, 1, 0, 0] }), transform: [{ perspective: size * 6 }, { rotateX: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '-90deg', '-90deg'] }) }] }}>
        <Half digit={face.from} size={size} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', top: half, height: half, transformOrigin: '50% 0%', opacity: turn.interpolate({ inputRange: [0, 0.499, 0.5, 1], outputRange: [0, 0, 1, 1] }), transform: [{ perspective: size * 6 }, { rotateX: turn.interpolate({ inputRange: [0, 0.5, 0.85, 0.93, 1], outputRange: ['90deg', '90deg', '0deg', '14deg', '0deg'] }) }] }}>
        <Half digit={face.to} size={size} bottom />
      </Animated.View>
      <View style={{ position: 'absolute', left: 0, right: 0, top: half - 0.5, height: 1, backgroundColor: board.seam, opacity: 0.75 }} />
    </View>
  );
});

export function Plates({ value, size }: { value: number; size: number }) {
  const digits = String(value).split('');
  const opened = useRef(false);
  useEffect(() => { opened.current = true; }, []);
  return (
    <View aria-hidden style={{ flexDirection: 'row', gap: Math.max(2, size * 0.05) }}>
      {/* All plates turn together, so 79 never reads 75 on its way to 85. Keyed from the right, so the units plate stays the units plate when 99 becomes 100. */}
      {digits.map((d, k) => <Plate key={digits.length - k} digit={d} size={size} arrives={opened.current} />)}
    </View>
  );
}

export function ScorePlates({ runs, wickets, size }: { runs: number; wickets: number; size: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${runs} for ${wickets}`} style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.16 }}>
      <Plates value={runs} size={size} />
      <View style={{ width: size * 0.2, height: Math.max(3, size * 0.07), backgroundColor: board.soft, borderRadius: 2 }} />
      <Plates value={wickets} size={size} />
    </View>
  );
}
