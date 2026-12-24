import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, Pressable, StyleSheet } from 'react-native';
import { nativeDriver, Tap } from './kit';

/** The colour at the edge of the film, so the film has no visible border on any screen shape. */
export const FILM_EDGE = '#221662';
const OPENING_MS = 3700; // the name is complete, and only the ball is still pulsing

/** Plays the logo film once over the whole screen, then fades out. A tap skips the rest. */
export function LogoFilm({ opening, onReady, onDone }: { opening?: boolean; onReady?(): void; onDone(): void }) {
  const fade = useRef(new Animated.Value(1)).current;
  const leaving = useRef(false);
  const [started, setStarted] = useState(false);
  const player = useVideoPlayer(require('../../assets/logo-film.mp4'), (p) => {
    // Silent when the app opens. Someone who taps the logo asked for it, so they get the sound too.
    p.muted = !!opening;
    p.audioMixingMode = 'mixWithOthers';
  });
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    onReady?.();
    Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: nativeDriver }).start(onDone);
  }, [fade, onDone, onReady]);
  useEffect(() => {
    const ended = player.addListener('playToEnd', leave);
    const status = player.addListener('statusChange', (e) => { if (e.status === 'error') leave(); });
    // Started here, once the view exists. On the web a player ignores play() before that.
    player.play();
    return () => { ended.remove(); status.remove(); };
  }, [player, leave]);
  // The film must never stand between a fan and the score: it gives up if it hasn't begun, or hasn't ended, in time.
  useEffect(() => {
    const timer = setTimeout(leave, started ? (opening ? OPENING_MS : 8000) : 2500);
    return () => clearTimeout(timer);
  }, [started, opening, leave]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: FILM_EDGE, opacity: fade }]}>
      <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel="Krikbuzz. Skip the logo animation" style={StyleSheet.absoluteFill}>
        <VideoView player={player} nativeControls={false} contentFit="contain" surfaceType="textureView" playsInline pointerEvents="none"
          onFirstFrameRender={() => { setStarted(true); onReady?.(); }} style={{ width: '100%', height: '100%' }} />
      </Pressable>
    </Animated.View>
  );
}

/** The logo at the top left of every screen. Tapping it plays the film. */
export function Logo({ height = 28 }: { height?: number }) {
  const [playing, setPlaying] = useState(false);
  const done = useCallback(() => setPlaying(false), []);
  return (
    <>
      <Tap onPress={() => setPlaying(true)} accessibilityLabel="Krikbuzz. Play the logo animation" style={{ minHeight: 44, justifyContent: 'center' }}>
        <Image source={require('../../assets/logo.png')} resizeMode="contain" style={{ height, width: height * (616 / 160) }} />
      </Tap>
      <Modal visible={playing} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={done}>
        {playing && <LogoFilm onDone={done} />}
      </Modal>
    </>
  );
}
