import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useLiveEvent, useMatch } from '@/lib/match';
import { overs, plural, teamName, teamShort } from '@/lib/score';
import type { Ball, Match } from '@/lib/types';
import { BallChip, T, TeamBadge, nativeDriver, useReducedMotion } from './kit';
import { Enter, Tick } from './motion';
import { ScorePlates } from './Plates';
import { board, font, marks } from './theme';

const MOMENTS = {
  W: { word: 'Wicket', ...marks.wicket },
  '4': { word: 'Four', ...marks.four },
  '6': { word: 'Six', ...marks.six },
};
const momentOf = (b: Ball) => (b.isWicket ? 'W' : b.batRuns === 6 ? '6' : b.batRuns === 4 ? '4' : null) as keyof typeof MOMENTS | null;

/** The signboard that swings across the board for a four, a six or a wicket. */
function Moment({ small }: { small?: boolean }) {
  const [ball, setBall] = useState<Ball | null>(null);
  const slide = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useLiveEvent(useCallback((e) => {
    if (e.type !== 'ball') return;
    const kind = momentOf(e.ball);
    if (e.ball.inningsEnded || kind) {
      const what = kind ? MOMENTS[kind].word : 'Innings over';
      AccessibilityInfo.announceForAccessibility?.(`${what}. ${e.ball.commentary ?? ''} ${e.ball.score.runs} for ${e.ball.score.wickets}.`);
    }
    if (!kind) return;
    if (Platform.OS !== 'web') {
      void (kind === 'W' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => {});
    }
    setBall(e.ball);
  }, []));
  useEffect(() => {
    if (!ball) return;
    slide.setValue(reduced ? 1 : 0);
    const run = Animated.sequence([
      Animated.spring(slide, { toValue: 1, speed: 16, bounciness: 7, useNativeDriver: nativeDriver }),
      Animated.delay(1100),
      Animated.timing(slide, { toValue: reduced ? 1 : 2, duration: 200, useNativeDriver: nativeDriver }),
    ]);
    run.start(({ finished }) => { if (finished) setBall(null); });
    return () => run.stop();
  }, [ball, reduced, slide]);
  if (!ball) return null;
  const m = MOMENTS[momentOf(ball)!];
  return (
    <Animated.View pointerEvents="none" style={[s.moment, small && s.momentSmall, { backgroundColor: m.bg, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1, 2], outputRange: [-150, 0, -150] }) }] }]}>
      <Animated.View style={{ alignSelf: small ? 'center' : 'flex-start', transformOrigin: '0% 50%', transform: [{ scale: slide.interpolate({ inputRange: [0, 1, 2], outputRange: [0.4, 1, 1] }) }] }}><T color={m.fg} style={small ? { fontFamily: font.numBold, fontSize: 30, lineHeight: 34 } : { fontFamily: font.numBold, fontSize: 60, lineHeight: 62 }}>{m.word}</T></Animated.View>
      <T v="strong" color={m.fg} numberOfLines={small ? 1 : 2} style={{ flexShrink: 1 }}>{ball.wicket ? `${ball.wicket.player}, ${ball.wicket.howOut}` : ball.batter.name}</T>
    </Animated.View>
  );
}

/** Runs lift off the score as they are added, and a ring in the colour of the ball lights the plates. */
function ScoreBurst({ small }: { small?: boolean }) {
  const [ball, setBall] = useState<Ball | null>(null);
  const v = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useLiveEvent(useCallback((e) => { if (e.type === 'ball' && (e.ball.isWicket || e.ball.batRuns + e.ball.extras > 0)) setBall(e.ball); }, []));
  useEffect(() => {
    if (!ball || reduced) return;
    v.setValue(0);
    const run = Animated.timing(v, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver });
    run.start(({ finished }) => { if (finished) setBall(null); });
    return () => run.stop();
  }, [ball, reduced, v]);
  if (!ball || reduced) return null;
  const kind = momentOf(ball);
  const color = kind ? MOMENTS[kind].bg : board.soft;
  const runs = ball.batRuns + ball.extras;
  return (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Animated.View style={[s.ring, { borderColor: kind === 'W' ? board.live : color, opacity: v.interpolate({ inputRange: [0, 0.12, 0.5, 1], outputRange: [0, 1, 0.8, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.96, 1, 1] }) }] }]} />
      {!small && runs > 0 && (
        <Animated.Text allowFontScaling={false} style={[s.plus, { color: kind === 'W' ? board.text : color, opacity: v.interpolate({ inputRange: [0, 0.1, 0.65, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, -20] }) }, { scale: v.interpolate({ inputRange: [0, 0.14, 0.28], outputRange: [0.5, 1.2, 1], extrapolate: 'clamp' }) }] }]}>{`+${runs}`}</Animated.Text>
      )}
    </View>
  );
}

/** The bat marker. It runs to the other batter when the strike changes. */
function StrikeMarker({ y }: { y: number | null }) {
  const at = useRef(new Animated.Value(y ?? 0)).current;
  const placed = useRef(y !== null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (y === null) return;
    if (!placed.current || reduced) at.setValue(y);
    else Animated.spring(at, { toValue: y, speed: 10, bounciness: 7, useNativeDriver: nativeDriver }).start();
    placed.current = true;
  }, [y, at, reduced]);
  return <Animated.View style={[s.strike, s.marker, { opacity: y === null ? 0 : 1, transform: [{ translateY: at }] }]} />;
}

export function chaseLine(m: Match): string {
  const score = m.scores.find((x) => x.team === m.battingTeam)!;
  if (m.result) return m.result.text;
  if (score.target !== null) return `Need ${score.needed} from ${plural(score.ballsLeft, 'ball')}, at ${(score.requiredRate ?? 0).toFixed(2)} an over`;
  const done = m.scorecard[m.scorecard.length - 1]?.complete;
  return done ? `Innings over. ${teamName(m, m.teams.find((t) => t.id !== m.battingTeam)!.id)} need ${score.runs + 1} to win` : 'First innings';
}

export function Scoreboard({ compact }: { compact: boolean }) {
  const { match: m } = useMatch();
  const strip = useRef<ScrollViewInstance>(null);
  const [rows, setRows] = useState<Record<string, number>>({});
  // Balls already bowled when the board opens sit still. Later ones drop into the strip.
  const opened = useRef(false);
  useEffect(() => { opened.current = !!m && !compact; }, [m, compact]);
  if (!m) return null;
  const i = m.scorecard[m.scorecard.length - 1];
  const score = m.scores.find((x) => x.team === i.battingTeam)!;
  const first = m.scorecard.length > 1 ? m.scorecard[0] : null;
  const over = i.overs[i.overs.length - 1];

  if (compact) {
    return (
      <View style={[s.board, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12 }]}>
        <View><ScorePlates runs={i.runs} wickets={i.wickets} size={34} /><ScoreBurst small /></View>
        <View style={{ flex: 1, overflow: 'hidden', borderRadius: 6 }}>
          <T v="strong" color={board.text} numberOfLines={1}>{teamName(m, i.battingTeam)}</T>
          <T v="small" color={board.soft} numberOfLines={1}>{m.result ? m.result.text : score.needed !== null ? `Need ${score.needed} from ${plural(score.ballsLeft, 'ball')}` : `${score.overs} overs, ${score.runRate.toFixed(2)} an over`}</T>
          <Moment small />
        </View>
      </View>
    );
  }
  const crease = [i.striker, i.nonStriker].map((id) => i.batting.find((b) => b.id === id)).filter((b) => b && !b.out);
  // The strike moves with every single, so rows keep batting order and only the bat marker moves.
  crease.sort((a, b) => i.batting.indexOf(a!) - i.batting.indexOf(b!));
  const bowler = i.bowling.find((b) => b.id === i.bowler);
  return (
    <View style={s.board}>
      <View style={s.top}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
            <TeamBadge id={i.battingTeam} short={teamShort(m, i.battingTeam)} size={34} />
            <T v="heading" color={board.text} numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1 }}>{teamName(m, i.battingTeam)}</T>
          </View>
          <View style={{ marginTop: 6, alignSelf: 'flex-start' }}><ScorePlates runs={i.runs} wickets={i.wickets} size={64} /><ScoreBurst /></View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="small" color={board.soft}>Overs</T>
          <Tick color={board.text} style={s.stat} value={score.overs} />
          <T v="small" color={board.soft}>Run rate</T>
          <Tick color={board.text} style={s.stat} value={score.runRate.toFixed(2)} />
        </View>
      </View>
      <View style={s.chase}>
        <T v="strong" color={m.result || score.target !== null ? board.bat : board.text} style={{ flexShrink: 1 }}>{chaseLine(m)}</T>
        {first && <T v="small" color={board.soft}>{`${teamName(m, first.battingTeam).split(' ')[0]} ${first.runs}/${first.wickets}`}</T>}
      </View>
      <View style={s.lower}>
      <View style={s.crease}>
        <StrikeMarker y={i.complete ? null : rows[i.striker] ?? null} />
        {crease.map((b) => (
          <View key={b!.id} accessible accessibilityLabel={`${b!.name}, ${b!.runs} off ${plural(b!.balls, 'ball')}${b!.id === i.striker ? ', on strike' : ''}`} style={s.row}
            onLayout={(e) => { const { y, height } = e.nativeEvent.layout; const at = y + (height - 15) / 2; setRows((r) => (r[b!.id] === at ? r : { ...r, [b!.id]: at })); }}>
            <View style={s.strike} />
            <T color={board.text} numberOfLines={1} style={{ flex: 1 }}>{b!.name}</T>
            <Tick v="num" color={board.text} value={b!.runs} />
            <Tick v="num" color={board.soft} style={s.figure} value={`(${b!.balls})`} />
          </View>
        ))}
        {bowler && (
          <View accessible accessibilityLabel={`${bowler.name} bowling, ${bowler.wickets} for ${bowler.runs} from ${overs(bowler.balls)} overs`} style={s.row}>
            <View style={s.strike} />
            <T color={board.soft} numberOfLines={1} style={{ flex: 1 }}>{bowler.name}</T>
            <Tick v="num" color={board.soft} value={`${bowler.wickets}/${bowler.runs}`} />
            <Tick v="num" color={board.soft} style={s.figure} value={`(${overs(bowler.balls)})`} />
          </View>
        )}
      </View>
      <View style={s.over}>
        <T v="small" color={board.soft}>{over ? (over.complete ? `Over ${over.over} done` : `Over ${over.over}`) : 'Over 1'}</T>
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => strip.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          {(over?.balls ?? []).map((c, k) => <Enter key={`${i.innings}-${over!.over}-${k}`} play={opened.current} from="small"><BallChip chip={c} size={28} onBoard /></Enter>)}
        </ScrollView>
        {i.freeHit && !i.complete ? <T v="strong" color={board.bat}>Free hit</T>
          : over && <Tick v="num" color={board.text} value={plural(over.runs, 'run')} />}
      </View>
      <Moment />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  board: { paddingHorizontal: 16, paddingBottom: 0 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  stat: { fontFamily: font.num, fontSize: 25, lineHeight: 29, fontVariant: ['tabular-nums'] },
  chase: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginTop: 10, minHeight: 21 },
  // The sign covers only this part, so the score and the target stay readable while it is up.
  lower: { marginTop: 10, marginHorizontal: -16, paddingHorizontal: 16, paddingBottom: 14, overflow: 'hidden' },
  crease: { paddingTop: 8, borderTopWidth: 1, borderTopColor: board.line, gap: 3, minHeight: 80 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  strike: { width: 4, height: 15, borderRadius: 2, marginRight: 4 },
  marker: { position: 'absolute', left: 0, top: 0, backgroundColor: board.bat },
  ring: { position: 'absolute', left: -5, right: -5, top: -5, bottom: -5, borderWidth: 3, borderRadius: 11 },
  plus: { position: 'absolute', left: '100%', marginLeft: 11, top: 16, fontFamily: font.numBold, fontSize: 27, lineHeight: 32 },
  figure: { minWidth: 42, textAlign: 'right' },
  over: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, minHeight: 28 },
  moment: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, paddingHorizontal: 16, justifyContent: 'center' },
  momentSmall: { paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 10 },
});
