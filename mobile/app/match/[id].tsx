import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MatchProvider, useMatch, useMatchContext } from '@/lib/match';
import { bucketText, plural } from '@/lib/score';
import type { Prediction } from '@/lib/types';
import { Ask } from '@/tabs/Ask';
import { Chat } from '@/tabs/Chat';
import { Live } from '@/tabs/Live';
import { Predict } from '@/tabs/Predict';
import { Scorecard } from '@/tabs/Scorecard';
import { Icon, IconButton, Notice, Skeleton, T, nativeDriver, type IconName } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { Enter, LiveDot } from '@/ui/motion';
import { Scoreboard } from '@/ui/Scoreboard';
import { Screen } from '@/ui/Screen';
import { board, font, useTheme } from '@/ui/theme';

const TABS = {
  live: { label: 'Live', icon: 'radio', View: Live },
  scorecard: { label: 'Scorecard', icon: 'list', View: Scorecard },
  predict: { label: 'Predict', icon: 'trophy', View: Predict },
  chat: { label: 'Chat', icon: 'chatbubbles', View: Chat },
  ask: { label: 'Ask', icon: 'help-circle', View: Ask },
} satisfies Record<string, { label: string; icon: IconName; View: () => React.ReactNode }>;
type Tab = keyof typeof TABS;

/** Says how a prediction turned out, on whichever tab the fan is looking at. */
function PointsToast() {
  const t = useTheme();
  const { predictions } = useMatchContext();
  const waiting = useRef<Set<number> | null>(null);
  const [toast, setToast] = useState<Prediction | null>(null);
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!predictions) { waiting.current = null; return; }
    const landed = predictions.find((p) => p.status === 'scored' && waiting.current?.has(p.id));
    waiting.current = new Set(predictions.filter((p) => p.status === 'pending').map((p) => p.id));
    if (landed) setToast(landed);
  }, [predictions]);
  useEffect(() => {
    if (!toast) return;
    y.setValue(0);
    const run = Animated.sequence([
      Animated.spring(y, { toValue: 1, useNativeDriver: nativeDriver, bounciness: 6 }), Animated.delay(3600),
      Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: nativeDriver }),
    ]);
    run.start(({ finished }) => { if (finished) setToast(null); });
    return () => run.stop();
  }, [toast, y]);
  if (!toast) return null;
  return (
    <Animated.View pointerEvents="none" accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={[s.toast, { backgroundColor: t.ink, opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}>
      <T color={t.paper} style={{ fontFamily: font.numBold, fontSize: 28, lineHeight: 32 }}>{toast.points ? `+${toast.points}` : "0"}</T>
      <T color={t.paper} style={{ flex: 1 }}>{`Over ${toast.over} went for ${plural(toast.actualRuns ?? 0, 'run')}. You said ${bucketText[toast.bucket]}.`}</T>
    </Animated.View>
  );
}

function ConnectionBar() {
  const t = useTheme();
  const { status, savedAt, missing } = useMatch();
  const { connection } = useMatchContext();
  if (status !== 'offline' || missing) return null;
  const at = savedAt ? ` Score from ${new Date(savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '';
  return (
    <Pressable onPress={connection.nudge} accessibilityRole="button" accessibilityLabel={`Offline.${at} Try to reconnect now`} accessibilityLiveRegion="polite" style={[s.offline, { backgroundColor: t.four }]}>
      <Icon name="cloud-offline" size={16} color={t.onFour} />
      <T v="small" color={t.onFour} style={{ flex: 1 }}>{`Offline.${at} Missed balls load when you're back.`}</T>
      <T v="small" color={t.onFour} style={{ fontFamily: font.bold }}>Try now</T>
    </Pressable>
  );
}

function Centre() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { match, fans, status, missing } = useMatch();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab && params.tab in TABS ? (params.tab as Tab) : 'live');
  const switched = useRef(false);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const shown = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), [router]);
  const Body = TABS[tab].View;
  return (
    <Screen top={
      <>
        <View style={s.bar}>
          <IconButton name="chevron-back" label="Back to matches" color={board.text} onPress={back} />
          <Logo height={27} />
          <T v="small" color={board.soft} numberOfLines={2} style={{ flex: 1, marginLeft: 12, fontSize: 12, lineHeight: 15 }}>{match ? `${match.title}, game ${match.game}` : 'Match centre'}</T>
          <View accessible accessibilityLabel={`${status === 'live' ? 'Live' : 'Connecting'}. ${plural(fans, 'fan')} watching`} style={s.fans}>
            <LiveDot on={status === 'live'} />
            <T v="small" color={board.text}>{missing ? 'Not found' : status === 'live' ? `${fans} watching` : status === 'offline' ? 'Offline' : 'Connecting'}</T>
          </View>
        </View>
        {match ? <Scoreboard compact={tab !== 'live'} /> : <View style={{ height: 60 }} />}
      </>
    }>
      <ConnectionBar />
      <View style={{ flex: 1 }}>
        {missing ? <Notice icon="search-outline" title="That match doesn't exist" text="The link may be old. The live matches are on the home screen." action={{ label: 'See live matches', onPress: () => router.replace('/') }} />
          : !match && status === 'offline' ? <Notice icon="cloud-offline-outline" title="Can't load this match" text="You need a connection the first time you open a match. It will load by itself once you're online." />
            : !match ? <Skeleton heights={[150, 44, 60, 60, 60, 60]} /> : <Enter key={tab} play={switched.current} style={{ flex: 1 }}><Body /></Enter>}
        <PointsToast />
      </View>
      {!typing && !missing && (
        <View accessibilityRole="tablist" style={[s.tabs, { backgroundColor: t.card, borderTopColor: t.line, paddingBottom: insets.bottom }]}>
          {(Object.keys(TABS) as Tab[]).map((k) => {
            const on = k === tab;
            return (
              <Pressable key={k} accessibilityRole="tab" accessibilityLabel={TABS[k].label} accessibilityState={{ selected: on }} aria-selected={on} onPress={() => { switched.current = true; setTab(k); }} style={s.tab}>
                <Icon name={(on ? TABS[k].icon : `${TABS[k].icon}-outline`) as IconName} size={22} color={on ? t.accent : t.soft} />
                <T v="small" color={on ? t.accent : t.soft} maxFontSizeMultiplier={1.2} style={{ fontSize: 12, lineHeight: 15, fontFamily: on ? font.bold : font.medium }}>{TABS[k].label}</T>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MatchProvider key={id} id={id}><Centre /></MatchProvider>;
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingRight: 16, height: 48 },
  fans: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44 },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2 },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 60, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', gap: 12, alignItems: 'center' },
});
