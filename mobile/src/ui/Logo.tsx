import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View } from 'react-native';
import { nativeDriver, Tap } from './kit';

/** The colour at the edge of the film, so the film has no visible border on any screen shape. */
export const FILM_EDGE = '#112E84';

/** Plays the whole logo film over the screen when the app opens, then fades out. A tap skips the rest. */
export function LogoFilm({ onReady, onDone }: { onReady?(): Promise<void> | void; onDone(): void }) {
  const fade = useRef(new Animated.Value(1)).current;
  const leaving = useRef(false);
  const [placed, setPlaced] = useState(false);
  const [started, setStarted] = useState(false);
  const player = useVideoPlayer(require('../../assets/logo-film.mp4'), (p) => {
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
  });
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    void onReady?.();
    Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: nativeDriver }).start(onDone);
  }, [fade, onDone, onReady]);
  useEffect(() => {
    const ended = player.addListener('playToEnd', leave);
    const status = player.addListener('statusChange', (e) => { if (e.status === 'error') leave(); });
    return () => { ended.remove(); status.remove(); };
  }, [player, leave]);
  // The still splash has to go first. Android draws nothing at all while it is up, so a film that
  // waited to be visible, or a splash that waited for the film's first frame, would wait forever.
  useEffect(() => {
    if (!placed) return;
    let live = true;
    void Promise.resolve(onReady?.()).catch(() => {}).then(() => { if (live) player.play(); });
    return () => { live = false; };
  }, [placed, onReady, player]);
  // The film must never stand between a fan and the score: it gives up if it hasn't begun, or hasn't ended, in time.
  useEffect(() => {
    const timer = setTimeout(leave, started ? 8000 : 3000);
    return () => clearTimeout(timer);
  }, [started, leave]);
  return (
    <Animated.View onLayout={() => setPlaced(true)} style={[StyleSheet.absoluteFill, { backgroundColor: FILM_EDGE, opacity: fade }]}>
      <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel="Krikbuzz. Skip the logo animation" style={StyleSheet.absoluteFill}>
        <VideoView player={player} nativeControls={false} contentFit="contain" surfaceType="textureView" playsInline pointerEvents="none"
          onFirstFrameRender={() => setStarted(true)} style={{ width: '100%', height: '100%' }} />
      </Pressable>
    </Animated.View>
  );
}

/*
 * The same film cut into frames on a clear background, up to the moment the name is complete.
 * One sheet of 9 by 9 frames. Sizes on the right are in the film's own 1920 by 1080 pixels.
 */
const FRAMES = 81, COLS = 9, FRAME_MS = 40;
const FILM = { width: 1920, height: 1080 }, LOGO = { x: 244, y: 318, width: 1452 };
const steps = (at: (k: number) => number) => ({
  inputRange: Array.from({ length: FRAMES }, (_, k) => [k, k + 0.999]).flat(),
  outputRange: Array.from({ length: FRAMES }, (_, k) => [at(k), at(k)]).flat(),
  extrapolate: 'clamp' as const,
});

/** Lies over the still logo, scaled so that the last frame lands exactly on it. */
function LogoFrames({ logoWidth, onShown, onDone }: { logoWidth: number; onShown(): void; onDone(): void }) {
  const frame = useRef(new Animated.Value(0)).current;
  const run = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => () => run.current?.stop(), []);
  const scale = logoWidth / LOGO.width;
  const width = FILM.width * scale, height = FILM.height * scale;
  const start = () => {
    if (run.current) return;
    onShown();
    run.current = Animated.timing(frame, { toValue: FRAMES - 0.01, duration: FRAMES * FRAME_MS, easing: Easing.linear, useNativeDriver: nativeDriver });
    run.current.start(({ finished }) => { if (finished) onDone(); });
  };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -LOGO.x * scale, top: -LOGO.y * scale, width, height, overflow: 'hidden' }}>
      <Animated.Image testID="logo-frames" source={require('../../assets/logo-frames.png')} resizeMethod="scale" resizeMode="stretch" fadeDuration={0} onLoad={start} onError={onDone}
        style={{ position: 'absolute', left: 0, top: 0, width: width * COLS, height: height * (FRAMES / COLS), transform: [
          { translateX: frame.interpolate(steps((k) => -(k % COLS) * width)) }, { translateY: frame.interpolate(steps((k) => -Math.floor(k / COLS) * height)) },
        ] }} />
    </View>
  );
}

/** The logo at the top left of every screen. Tapping it plays the animation right there. */
export function Logo({ height = 28 }: { height?: number }) {
  const [playing, setPlaying] = useState(false);
  const [covered, setCovered] = useState(false);
  const shown = useCallback(() => setCovered(true), []);
  const done = useCallback(() => { setPlaying(false); setCovered(false); }, []);
  const width = height * (616 / 160);
  return (
    <Tap onPress={() => setPlaying(true)} accessibilityLabel="Krikbuzz. Play the logo animation" style={{ minHeight: 44, justifyContent: 'center' }}>
      <View style={{ width, height }}>
        <Image source={require('../../assets/logo.png')} resizeMode="contain" style={{ width, height, opacity: covered ? 0 : 1 }} />
        {playing && <LogoFrames logoWidth={width} onShown={shown} onDone={done} />}
      </View>
    </Tap>
  );
}
