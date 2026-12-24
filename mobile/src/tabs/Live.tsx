import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, StyleSheet, View } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { useLiveEvent, useMatch, useMatchContext } from '@/lib/match';
import { buildFeed, plural, surname, teamShort, type FeedFilter, type FeedItem } from '@/lib/score';
import { useSession } from '@/lib/session';
import type { Ball, Match, Summary } from '@/lib/types';
import { BallChip, Card, Icon, Notice, Segments, Skeleton, T, Tap, nativeDriver, useReducedMotion } from '@/ui/kit';
import { Enter } from '@/ui/motion';
import { font, useTheme } from '@/ui/theme';
import { PredictCard } from './PredictCard';

function outcomeText(b: Ball): string {
  if (b.wicket) return 'Wicket';
  if (b.extraType === 'wide') return b.extras > 1 ? `${b.extras} wides` : 'Wide';
  if (b.extraType === 'noball') return b.batRuns ? `No-ball, ${plural(b.batRuns, 'run')}` : 'No-ball';
  if (b.extraType === 'bye') return plural(b.extras, 'bye');
  if (b.extraType === 'legbye') return plural(b.extras, 'leg bye');
  return ['No run', '1 run', '2 runs', '3 runs', 'Four', '', 'Six'][b.batRuns] ?? plural(b.batRuns, 'run');
}

const BallRow = memo(function BallRow({ ball }: { ball: Ball }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${ball.label}. ${ball.bowler.name} to ${ball.batter.name}. ${outcomeText(ball)}. ${ball.commentary ?? ''}`}
      style={[s.ball, { borderBottomColor: t.line }, ball.isWicket && { backgroundColor: t.redWash }]}>
      <View style={{ width: 40, alignItems: 'center', gap: 3 }}>
        <BallChip chip={ball.chip} size={34} />
        <T v="num" soft style={{ fontSize: 14, lineHeight: 17 }}>{ball.label}</T>
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <T v="small" soft>
          {`${surname(ball.bowler.name)} to ${surname(ball.batter.name)}. `}
          <T v="small" style={{ fontFamily: font.bold }} color={ball.isWicket ? t.red : t.ink}>{outcomeText(ball)}</T>
          {ball.freeHit ? '. Free hit' : ''}
        </T>
        {ball.commentary && <T>{ball.commentary}</T>}
      </View>
      {ball.commentarySource === 'ai' && <Icon name="sparkles-outline" size={14} color={t.soft} style={{ marginTop: 2 }} accessibilityLabel="Written by AI" />}
    </View>
  );
});

const OverRow = memo(function OverRow({ ball, match }: { ball: Ball; match: Match }) {
  const t = useTheme();
  const o = ball.live.over;
  return (
    <View accessible style={[s.over, { backgroundColor: t.sunk }]}>
      <View style={{ flex: 1 }}>
        <T v="strong">{`Over ${o.over}: ${plural(o.runs, 'run')}${o.wickets ? `, ${plural(o.wickets, 'wicket')}` : ''}`}</T>
        <T v="small" soft>{ball.bowler.name}</T>
      </View>
      <T v="num" style={{ fontSize: 20 }}>{`${teamShort(match, ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets}`}</T>
    </View>
  );
});

export function SummaryCard({ summary }: { summary: Summary }) {
  const t = useTheme();
  return (
    <Card style={{ gap: 8 }}>
      <T v="heading">{summary.headline}</T>
      {summary.highlights.map((h) => (
        <View key={h} style={{ flexDirection: 'row', gap: 8 }}><View style={[s.bullet, { backgroundColor: t.accent }]} /><T style={{ flex: 1 }}>{h}</T></View>
      ))}
      {summary.source === 'ai' && <T v="small" soft>Written by AI from the scorecard</T>}
    </Card>
  );
}

function InningsRow({ ball, match }: { ball: Ball; match: Match }) {
  const t = useTheme();
  const summary = match.game === ball.game ? match.summaries.find((x) => x.innings === ball.innings) : undefined;
  return (
    <View style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ height: 1, flex: 1, backgroundColor: t.line }} />
        <T v="strong" color={t.accent} style={{ flexShrink: 1, textAlign: 'center' }}>{ball.result ? ball.result.text : `${teamShort(match, ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets}, innings over`}</T>
        <View style={{ height: 1, flex: 1, backgroundColor: t.line }} />
      </View>
      {summary && <SummaryCard summary={summary} />}
    </View>
  );
}

const EMOJI: [string, string][] = [['🔥', 'fire'], ['👏', 'applause'], ['😱', 'shock'], ['💔', 'heartbreak'], ['🏏', 'cricket bat']];
let floatId = 0;
interface Float { id: number; emoji: string; x: number }

function Floating({ item, done }: { item: Float; done(id: number): void }) {
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(y, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }).start(() => done(item.id));
  }, [done, item.id, y]);
  return (
    <Animated.Text style={{ position: 'absolute', bottom: 0, left: `${item.x}%`, fontSize: 26, opacity: y.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, -210] }) }] }}>
      {item.emoji}
    </Animated.Text>
  );
}

function Reactions() {
  const t = useTheme();
  const { connection } = useMatchContext();
  const { status } = useMatch();
  const reduced = useReducedMotion();
  const [floats, setFloats] = useState<Float[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const done = useCallback((id: number) => setFloats((f) => f.filter((x) => x.id !== id)), []);
  useLiveEvent(useCallback((e) => {
    if (e.type !== 'reactions') return;
    setTotals((prev) => { const next = { ...prev }; for (const [k, n] of Object.entries(e.counts)) next[k] = (next[k] ?? 0) + n; return next; });
    if (reduced) return;
    const born = Object.entries(e.counts).flatMap(([emoji, n]) => Array.from({ length: Math.min(n, 5) }, () => ({ id: ++floatId, emoji, x: EMOJI.findIndex(([x]) => x === emoji) * 20 + 4 + Math.random() * 10 })));
    setFloats((f) => [...f, ...born].slice(-24));
  }, [reduced]));
  return (
    <View style={[s.reactions, { backgroundColor: t.card, borderTopColor: t.line }]}>
      <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, bottom: 44, height: 0 }}>
        {floats.map((f) => <Floating key={f.id} item={f} done={done} />)}
      </View>
      {EMOJI.map(([emoji, name]) => (
        <View key={emoji} style={{ flex: 1 }}>
          <Tap disabled={status !== 'live'} accessibilityLabel={`React with ${name}`} onPress={() => connection.react(emoji)} style={s.reaction}>
            <T style={{ fontSize: 21, lineHeight: 27 }}>{emoji}</T>
            {!!totals[emoji] && <T v="num" soft style={{ fontSize: 14 }}>{totals[emoji]}</T>}
          </Tap>
        </View>
      ))}
    </View>
  );
}

const CONTROLS: [string, string | undefined][] = [['Next ball', undefined], ['Four', '4'], ['Six', '6'], ['Wicket', 'W'], ['Wide', 'wide']];
function AdminBar() {
  const t = useTheme();
  const { connection } = useMatchContext();
  const [error, setError] = useState<string | null>(null);
  const bowl = (outcome?: string) => api(`/matches/${connection.id}/simulate`, { balls: 1, outcome }).then(() => setError(null), (e: ApiError) => setError(e.message));
  return (
    <Card style={{ gap: 8 }}>
      <T v="small" soft>Admin: bowl a ball now</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CONTROLS.map(([label, outcome]) => <Tap key={label} onPress={() => void bowl(outcome)} style={[s.control, { backgroundColor: t.accentWash }]}><T v="strong" color={t.accent}>{label}</T></Tap>)}
      </View>
      {error && <T v="small" color={t.red}>{error}</T>}
    </Card>
  );
}

const FILTERS: { value: FeedFilter; label: string }[] = [{ value: 'all', label: 'Every ball' }, { value: 'boundaries', label: 'Fours and sixes' }, { value: 'wickets', label: 'Wickets' }];

export function Live() {
  const t = useTheme();
  const { user } = useSession();
  const { balls, match } = useMatch();
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [away, setAway] = useState<number | null>(null);
  const list = useRef<FlatList<FeedItem>>(null);
  const items = useMemo(() => buildFeed(balls, filter), [balls, filter]);
  const lastSeq = balls[balls.length - 1]?.seq ?? 0;
  const unseen = away === null ? 0 : lastSeq - away;
  // A ball that has just been bowled drops in at the top. A backlog after a break doesn't.
  const seen = useRef(lastSeq);
  useEffect(() => { seen.current = lastSeq; }, [lastSeq]);
  const render = useCallback(({ item }: { item: FeedItem }) => {
    if (item.kind === 'ball') return <Enter from="above" play={seen.current > 0 && item.ball.seq > seen.current && item.ball.seq - seen.current <= 2}><BallRow ball={item.ball} /></Enter>;
    return item.kind === 'over' ? <OverRow ball={item.ball} match={match!} /> : <InningsRow ball={item.ball} match={match!} />;
  }, [match]);
  if (!match) return <Skeleton heights={[120, 44, 64, 64, 64]} />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={list} data={items} renderItem={render} keyExtractor={(i) => i.key} initialNumToRender={12} windowSize={7}
        onScroll={(e) => { const far = e.nativeEvent.contentOffset.y > 260; if (far !== (away !== null)) setAway(far ? lastSeq : null); }}
        scrollEventThrottle={100} maintainVisibleContentPosition={away === null ? undefined : { minIndexForVisible: 1 }}
        ListHeaderComponent={
          <View style={{ padding: 16, gap: 12 }}>
            {user?.role === 'admin' && <AdminBar />}
            <PredictCard />
            <Segments<FeedFilter> label="Filter the feed" options={FILTERS} value={filter} onChange={setFilter} />
          </View>
        }
        ListEmptyComponent={<Notice icon="baseball-outline" title={filter === 'wickets' ? 'No wickets yet' : filter === 'boundaries' ? 'No boundaries yet' : 'Waiting for the first ball'} text="It will show up here the moment it happens." />}
      />
      {unseen > 0 && (
        <View style={s.jump} pointerEvents="box-none">
          <Tap onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })} style={[s.jumpButton, { backgroundColor: t.accent }]}>
            <Icon name="arrow-up" size={16} color={t.onAccent} /><T v="strong" color={t.onAccent}>{plural(unseen, 'new ball')}</T>
          </Tap>
        </View>
      )}
      <Reactions />
    </View>
  );
}

const s = StyleSheet.create({
  ball: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  over: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  reactions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  reaction: { minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  control: { minHeight: 44, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  jump: { position: 'absolute', top: 10, left: 0, right: 0, alignItems: 'center' },
  jumpButton: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 40, borderRadius: 20, paddingHorizontal: 16 },
});
