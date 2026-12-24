import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useLiveEvent, useMatch } from '@/lib/match';
import { overs, plural, teamName, teamShort } from '@/lib/score';
import type { Ball, Match } from '@/lib/types';
import { BallChip, T, TeamBadge, nativeDriver, useReducedMotion } from './kit';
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
      <T color={m.fg} style={small ? { fontFamily: font.numBold, fontSize: 30, lineHeight: 34 } : { fontFamily: font.numBold, fontSize: 60, lineHeight: 62 }}>{m.word}</T>
      <T v="strong" color={m.fg} numberOfLines={small ? 1 : 2} style={{ flexShrink: 1 }}>{ball.wicket ? `${ball.wicket.player}, ${ball.wicket.howOut}` : ball.batter.name}</T>
    </Animated.View>
  );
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
  if (!m) return null;
  const i = m.scorecard[m.scorecard.length - 1];
  const score = m.scores.find((x) => x.team === i.battingTeam)!;
  const first = m.scorecard.length > 1 ? m.scorecard[0] : null;
  const over = i.overs[i.overs.length - 1];

  if (compact) {
    return (
      <View style={[s.board, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12 }]}>
        <ScorePlates runs={i.runs} wickets={i.wickets} size={34} />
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
          <View style={{ marginTop: 6 }}><ScorePlates runs={i.runs} wickets={i.wickets} size={64} /></View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="small" color={board.soft}>Overs</T>
          <T color={board.text} style={s.stat}>{score.overs}</T>
          <T v="small" color={board.soft}>Run rate</T>
          <T color={board.text} style={s.stat}>{score.runRate.toFixed(2)}</T>
        </View>
      </View>
      <View style={s.chase}>
        <T v="strong" color={m.result || score.target !== null ? board.bat : board.text} style={{ flexShrink: 1 }}>{chaseLine(m)}</T>
        {first && <T v="small" color={board.soft}>{`${teamName(m, first.battingTeam).split(' ')[0]} ${first.runs}/${first.wickets}`}</T>}
      </View>
      <View style={s.lower}>
      <View style={s.crease}>
        {crease.map((b) => (
          <View key={b!.id} accessible accessibilityLabel={`${b!.name}, ${b!.runs} off ${plural(b!.balls, 'ball')}${b!.id === i.striker ? ', on strike' : ''}`} style={s.row}>
            <View style={[s.strike, { backgroundColor: b!.id === i.striker && !i.complete ? board.bat : 'transparent' }]} />
            <T color={board.text} numberOfLines={1} style={{ flex: 1 }}>{b!.name}</T>
            <T v="num" color={board.text}>{b!.runs}</T>
            <T v="num" color={board.soft} style={s.figure}>{`(${b!.balls})`}</T>
          </View>
        ))}
        {bowler && (
          <View accessible accessibilityLabel={`${bowler.name} bowling, ${bowler.wickets} for ${bowler.runs} from ${overs(bowler.balls)} overs`} style={s.row}>
            <View style={s.strike} />
            <T color={board.soft} numberOfLines={1} style={{ flex: 1 }}>{bowler.name}</T>
            <T v="num" color={board.soft}>{`${bowler.wickets}/${bowler.runs}`}</T>
            <T v="num" color={board.soft} style={s.figure}>{`(${overs(bowler.balls)})`}</T>
          </View>
        )}
      </View>
      <View style={s.over}>
        <T v="small" color={board.soft}>{over ? (over.complete ? `Over ${over.over} done` : `Over ${over.over}`) : 'Over 1'}</T>
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => strip.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          {(over?.balls ?? []).map((c, k) => <BallChip key={`${over!.over}-${k}`} chip={c} size={28} onBoard />)}
        </ScrollView>
        {i.freeHit && !i.complete ? <T v="strong" color={board.bat}>Free hit</T>
          : over && <T v="num" color={board.text}>{plural(over.runs, 'run')}</T>}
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
  figure: { minWidth: 42, textAlign: 'right' },
  over: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, minHeight: 28 },
  moment: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, paddingHorizontal: 16, justifyContent: 'center' },
  momentSmall: { paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 10 },
});
