import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { useLiveEvent, useMatch, useMatchContext } from '@/lib/match';
import { bucketText, plural } from '@/lib/score';
import { useSession } from '@/lib/session';
import type { BoardRow, Prediction } from '@/lib/types';
import { Avatar, Icon, Notice, Segments, Skeleton, T } from '@/ui/kit';
import { Shift, Tick } from '@/ui/motion';
import { font, useTheme } from '@/ui/theme';
import { PredictCard } from './PredictCard';

function Mine({ p, game }: { p: Prediction; game: number }) {
  const t = useTheme();
  const where = `${p.game === game ? '' : `Game ${p.game}, `}${p.innings === 1 ? '1st' : '2nd'} innings, over ${p.over}`;
  const result = p.status === 'pending' ? 'Waiting for the over' : p.status === 'void' ? 'Not bowled, so it doesn\'t count' : `${plural(p.actualRuns ?? 0, 'run')} scored`;
  return (
    <View accessible style={[s.row, { borderBottomColor: t.line }]}>
      <View style={{ flex: 1 }}><T v="strong">{`${bucketText[p.bucket]} runs`}</T><T v="small" soft>{`${where}. ${result}`}</T></View>
      {p.status === 'scored' ? <T color={p.points ? t.accent : t.soft} style={{ fontFamily: font.numBold, fontSize: 24, lineHeight: 28 }}>{p.points ? `+${p.points}` : '0'}</T>
        : <Icon name={p.status === 'pending' ? 'time-outline' : 'remove-circle-outline'} size={20} color={t.soft} />}
    </View>
  );
}

export function Predict() {
  const t = useTheme();
  const { user } = useSession();
  const { match, board } = useMatch();
  const { predictions, connection } = useMatchContext();
  const [scope, setScope] = useState<'game' | 'all'>('game');
  const [gameBoard, setGameBoard] = useState<BoardRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const game = match?.game;
  const load = useCallback(() => {
    api<{ leaderboard: BoardRow[] }>(`/matches/${connection.id}/leaderboard?scope=game`).then((r) => { setGameBoard(r.leaderboard); setFailed(false); }, () => setFailed(true));
  }, [connection]);
  useEffect(load, [load, game, predictions?.length]);
  useLiveEvent(useCallback((e) => { if (e.type === 'settled') setTimeout(load, Math.random() * 800); }, [load]));
  if (!match) return <Skeleton heights={[160, 44, 56, 56, 56]} />;
  const rows = scope === 'game' ? gameBoard : board;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 24 }}>
      <View style={{ gap: 8 }}>
        <PredictCard />
        <T v="small" soft>10 points for the right range, 3 for the one next to it. One go per over.</T>
      </View>
      <View style={{ gap: 10 }}>
        <T v="heading" accessibilityRole="header">Leaderboard</T>
        <Segments<'game' | 'all'> label="Leaderboard range" options={[{ value: 'game', label: 'This game' }, { value: 'all', label: 'All games' }]} value={scope} onChange={setScope} />
        {!rows ? (failed && scope === 'game' ? <T soft>The leaderboard couldn't load. It will try again after the next over.</T> : <ActivityIndicator color={t.accent} style={{ margin: 20 }} />)
          : !rows.length ? <Notice icon="trophy-outline" title="Nobody's on the board" text="Predict the next over and take the top spot." />
            : rows.map((r, k) => {
              const you = r.userId === user?.id;
              return (
                <Shift key={r.userId} index={k}>
                <View accessible accessibilityLabel={`${r.rank}. ${r.name}${you ? ', you' : ''}, ${plural(r.points, 'point')}`} style={[s.row, { borderBottomColor: t.line }, you && { backgroundColor: t.accentWash, borderRadius: 10, borderBottomWidth: 0, paddingHorizontal: 10, marginHorizontal: -10 }]}>
                  <T v="num" soft={r.rank > 3} style={{ width: 28, fontSize: 20 }}>{r.rank}</T>
                  <Avatar id={r.userId} name={r.name} />
                  <View style={{ flex: 1 }}><T v="strong" numberOfLines={1}>{you ? `${r.name} (you)` : r.name}</T><T v="small" soft>{`${r.correct} right of ${r.predictions}`}</T></View>
                  <Tick style={{ fontFamily: font.numBold, fontSize: 24, lineHeight: 28 }} value={r.points} />
                </View>
                </Shift>
              );
            })}
      </View>
      {!!predictions?.length && (
        <View><T v="heading" accessibilityRole="header">Your predictions</T>{predictions.slice(0, 20).map((p) => <Mine key={p.id} p={p} game={match.game} />)}</View>
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth } });
