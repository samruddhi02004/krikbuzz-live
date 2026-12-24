import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMatch } from '@/lib/match';
import { overs, plural, teamName, teamShort } from '@/lib/score';
import type { Innings } from '@/lib/types';
import { nativeDriver, Notice, Segments, Skeleton, T, useReducedMotion } from '@/ui/kit';
import { Tick } from '@/ui/motion';
import { font, useTheme } from '@/ui/theme';
import { SummaryCard } from './Live';

const Head = ({ first, cols }: { first: string; cols: string[] }) => {
  const t = useTheme();
  return (
    <View style={[s.row, { borderBottomColor: t.line, minHeight: 34 }]}>
      <T v="small" soft style={{ flex: 1 }}>{first}</T>
      {cols.map((c) => <T key={c} v="small" soft style={s.cell}>{c}</T>)}
    </View>
  );
};
const Row = ({ name, note, values, strong, label, mark }: { name: string; note?: string; values: string[]; strong?: number; label: string; mark?: boolean }) => {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={label} style={[s.row, { borderBottomColor: t.line }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v={mark ? 'strong' : 'body'} numberOfLines={1}>{name}</T>
        {note && <T v="small" soft>{note}</T>}
      </View>
      {values.map((x, k) => <Tick key={k} v="num" soft={k !== strong} style={[s.cell, k === strong && { fontFamily: font.numBold }]} value={x} />)}
    </View>
  );
};
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 4 }}><T v="heading" accessibilityRole="header">{title}</T>{children}</View>
);

/** Grows from the ground when the chart opens, and again as runs are added to its over. */
function Bar({ height, delay, color, on }: { height: number; delay: number; color: string; on: boolean }) {
  const grow = useRef(new Animated.Value(0)).current;
  const last = useRef(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) { grow.setValue(1); return; }
    const first = last.current === 0;
    grow.setValue(last.current / height);
    last.current = height;
    Animated.timing(grow, { toValue: 1, duration: 380, delay: first ? delay : 0, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }).start();
    // Only a new height moves the bar.
  }, [height, reduced, grow]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ alignSelf: 'stretch', height, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: color, opacity: on ? 1 : 0.5, transformOrigin: '50% 100%', transform: [{ scaleY: grow }] }} />;
}

/** Runs per over. A red dot marks each wicket. Tapping a bar names the over. */
function OverBars({ innings: i }: { innings: Innings }) {
  const t = useTheme();
  const [picked, setPicked] = useState<number | null>(null);
  const top = Math.max(12, ...i.overs.map((o) => o.runs));
  const shown = i.overs.find((o) => o.over === picked) ?? i.overs[i.overs.length - 1];
  if (!shown) return null;
  const bowler = i.bowling.find((b) => b.id === shown.bowler)?.name;
  return (
    <Section title="Runs per over">
      <T v="small" soft accessibilityLiveRegion="polite">{`Over ${shown.over}: ${plural(shown.runs, 'run')}${shown.wickets ? `, ${plural(shown.wickets, 'wicket')}` : ''}, ${bowler}`}</T>
      <View style={[s.bars, { borderBottomColor: t.line }]}>
        {Array.from({ length: 20 }, (_, k) => {
          const o = i.overs.find((x) => x.over === k + 1);
          if (!o) return <View key={k} style={{ flex: 1 }} />;
          return (
            <Pressable key={k} onPress={() => setPicked(o.over)} accessibilityRole="button" accessibilityLabel={`Over ${o.over}, ${plural(o.runs, 'run')}, ${plural(o.wickets, 'wicket')}`} style={s.bar}>
              {Array.from({ length: Math.min(o.wickets, 4) }, (_, w) => <View key={w} style={[s.wicket, { backgroundColor: t.red }]} />)}
              <Bar height={Math.max(2, (o.runs / top) * 84)} delay={k * 22} color={t.accent} on={o.over === shown.over} />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {Array.from({ length: 20 }, (_, k) => <T key={k} v="small" soft style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>{(k + 1) % 5 === 0 || k === 0 ? k + 1 : ''}</T>)}
      </View>
    </Section>
  );
}

export function Scorecard() {
  const { match } = useMatch();
  const [chosen, setChosen] = useState<string | null>(null);
  if (!match) return <Skeleton heights={[44, 40, 40, 40, 40, 40, 40]} />;
  // Follows the live innings until the fan picks one, and again when a new game starts.
  const latest = `${match.game}-${match.innings}`;
  const wanted = chosen?.startsWith(`${match.game}-`) ? chosen : latest;
  const i = match.scorecard.find((x) => `${match.game}-${x.innings}` === wanted);
  const other = match.teams.find((x) => x.id !== match.scorecard[0].battingTeam)!;
  const options = [1, 2].map((n) => {
    const x = match.scorecard.find((y) => y.innings === n);
    return { value: `${match.game}-${n}`, label: x ? `${teamShort(match, x.battingTeam)} ${x.runs}/${x.wickets}` : `${other.short} yet to bat` };
  });
  const squad = i && match.squads.find((x) => x.id === i.battingTeam)!.players.filter((p) => !i.batting.some((b) => b.id === p.id));
  const summary = i && match.summaries.find((x) => x.innings === i.innings);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 22, flexGrow: 1 }}>
      <Segments label="Innings" options={options} value={wanted} onChange={setChosen} />
      {!i ? <Notice icon="hourglass-outline" title={`${other.name} haven't batted yet`} text="Their scorecard starts with the first ball of the chase." /> : (
        <>
          {summary && <SummaryCard summary={summary} />}
          <Section title={`${teamName(match, i.battingTeam)} batting`}>
            <Head first="Batter" cols={['R', 'B', '4s', '6s', 'SR']} />
            {i.batting.map((b) => {
              const sr = b.balls ? ((b.runs * 100) / b.balls).toFixed(0) : '0';
              const note = b.out ? b.howOut! : i.complete ? 'not out' : b.id === i.striker ? 'on strike' : 'batting';
              return <Row key={b.id} name={b.name} mark={!b.out} note={note} strong={0} values={[b.runs, b.balls, b.fours, b.sixes, sr].map(String)} label={`${b.name}, ${note}, ${b.runs} off ${plural(b.balls, 'ball')}, ${plural(b.fours, 'four')}, ${plural(b.sixes, 'six', 'sixes')}, strike rate ${sr}`} />;
            })}
            <View style={s.line}><T style={{ flex: 1 }}>Extras <T v="small" soft>{`wd ${i.extras.wides}, nb ${i.extras.noballs}, b ${i.extras.byes}, lb ${i.extras.legbyes}`}</T></T><Tick v="num" value={i.extras.total} /></View>
            <View style={s.line}><T v="strong" style={{ flex: 1 }}>{`Total (${overs(i.legalBalls)} overs)`}</T><Tick v="num" style={{ fontFamily: font.numBold, fontSize: 21 }} value={`${i.runs}/${i.wickets}`} /></View>
            {!!squad?.length && <T v="small" soft>{`${i.complete ? 'Did not bat' : 'Yet to bat'}: ${squad.map((p) => p.name).join(', ')}`}</T>}
          </Section>
          <OverBars innings={i} />
          <Section title={`${teamName(match, i.bowlingTeam)} bowling`}>
            <Head first="Bowler" cols={['O', 'M', 'R', 'W', 'Econ']} />
            {i.bowling.map((b) => {
              const econ = b.balls ? ((b.runs * 6) / b.balls).toFixed(1) : '0.0';
              return <Row key={b.id} name={b.name} mark={b.id === i.bowler && !i.complete} strong={3} values={[overs(b.balls), String(b.maidens), String(b.runs), String(b.wickets), econ]} label={`${b.name}, ${overs(b.balls)} overs, ${plural(b.maidens, 'maiden')}, ${plural(b.runs, 'run')}, ${plural(b.wickets, 'wicket')}, economy ${econ}`} />;
            })}
          </Section>
          {!!i.fow.length && (
            <Section title="Fall of wickets">
              {i.fow.map((f) => <View key={f.wicket} style={s.line}><T v="num" style={{ width: 64 }}>{`${f.runs}/${f.wicket}`}</T><T style={{ flex: 1 }}>{f.batter}</T><T v="small" soft>{`${f.label} overs`}</T></View>)}
            </Section>
          )}
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { width: 38, textAlign: 'right' },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  bars: { flexDirection: 'row', height: 112, borderBottomWidth: 1, gap: 2, marginTop: 6 },
  bar: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 3 },
  wicket: { width: 6, height: 6, borderRadius: 3 },
});
