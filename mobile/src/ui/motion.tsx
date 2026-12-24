import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';
import { nativeDriver, T, useReducedMotion } from './kit';
import { board } from './theme';

/*
 * Everything here moves only because something changed: a number, a ball, a rank. Content that
 * was already there when a screen opens stays still, and all of it stops with reduced motion on.
 */

const AnimatedT = Animated.createAnimatedComponent(T);

/** Text that rolls up into place each time its value changes. */
export function Tick({ value, style, ...rest }: Omit<React.ComponentProps<typeof T>, 'children'> & { value: string | number }) {
  const reduced = useReducedMotion();
  const roll = useRef(new Animated.Value(1)).current;
  const last = useRef(value);
  useLayoutEffect(() => {
    if (last.current === value) return;
    last.current = value;
    if (reduced) { roll.setValue(1); return; }
    roll.setValue(0);
    Animated.timing(roll, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }).start();
  }, [value, reduced, roll]);
  return (
    <AnimatedT {...rest} style={[style, { opacity: roll, transform: [{ translateY: roll.interpolate({ inputRange: [0, 1], outputRange: [11, 0] }) }] }]}>
      {value}
    </AnimatedT>
  );
}

/** Brings in something that has just arrived. `play` is read once, when it first appears. */
export function Enter({ play = true, from = 'below', style, children }: { play?: boolean; from?: 'below' | 'above' | 'small'; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [starts] = useState(play);
  const v = useRef(new Animated.Value(starts ? 0 : 1)).current;
  useEffect(() => {
    if (!starts) return;
    if (reduced) { v.stopAnimation(); v.setValue(1); return; }
    Animated.spring(v, { toValue: 1, speed: 16, bounciness: from === 'small' ? 12 : 4, useNativeDriver: nativeDriver }).start();
  }, [starts, reduced, from, v]);
  const move = from === 'small'
    ? { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }
    : { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from === 'above' ? -18 : 12, 0] }) };
  return <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [move] }]}>{children}</Animated.View>;
}

/** A list row that glides to its new place when its position changes. */
export function Shift({ index, children }: { index: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const y = useRef(new Animated.Value(0)).current;
  const height = useRef(0);
  const last = useRef(index);
  useLayoutEffect(() => {
    const moved = last.current - index;
    last.current = index;
    if (!moved || reduced) return;
    y.setValue(moved * height.current);
    Animated.spring(y, { toValue: 0, speed: 9, bounciness: 3, useNativeDriver: nativeDriver }).start();
  }, [index, reduced, y]);
  return <Animated.View onLayout={(e) => { height.current = e.nativeEvent.layout.height; }} style={{ transform: [{ translateY: y }] }}>{children}</Animated.View>;
}

/** The live dot, sending out a slow ring while balls are arriving. */
export function LiveDot({ on = true, size = 8 }: { on?: boolean; size?: number }) {
  const reduced = useReducedMotion();
  const ring = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }), Animated.delay(900),
    ]));
    loop.start();
    return () => { loop.stop(); ring.setValue(0); };
  }, [on, reduced, ring]);
  const dot = { width: size, height: size, borderRadius: size / 2, backgroundColor: on ? board.live : board.line };
  return (
    <Animated.View style={dot}>
      {on && <Animated.View style={[dot, { position: 'absolute', opacity: ring.interpolate({ inputRange: [0, 0.01, 1], outputRange: [0, 0.6, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }]} />}
    </Animated.View>
  );
}
