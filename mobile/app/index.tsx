import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, getServer, type ApiError } from '@/lib/api';
import { plural } from '@/lib/score';
import { useSession } from '@/lib/session';
import type { MatchBrief, RecentGame } from '@/lib/types';
import { Icon, IconButton, Notice, Skeleton, T, Tap, TeamBadge } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { LiveDot } from '@/ui/motion';
import { ScorePlates } from '@/ui/Plates';
import { Screen } from '@/ui/Screen';
import { board, useTheme } from '@/ui/theme';

interface Home { matches: MatchBrief[]; recent: RecentGame[] }

function LiveCard({ m, onPress }: { m: MatchBrief; onPress(): void }) {
  const now = m.scores[m.scores.length - 1];
  const batting = m.teams.find((x) => x.id === m.battingTeam)!;
  const other = m.teams.find((x) => x.id !== m.battingTeam)!;
  const first = m.scores.find((x) => x.team === other.id);
  const line = m.result ? m.result.text : now.target !== null ? `Need ${now.needed} from ${plural(now.ballsLeft, 'ball')}` : `${now.runRate.toFixed(2)} runs an over`;
  return (
    <Tap onPress={onPress} accessibilityLabel={`${m.title}. ${batting.name} ${now.runs} for ${now.wickets} after ${now.overs} overs, against ${other.name}. ${line}. Open match`} style={s.live}>
      <LinearGradient colors={board.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16 }}>
      <View style={s.between}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 }}>
          <LiveDot /><T v="small" color={board.soft} numberOfLines={1}>{`Live. ${m.title}, game ${m.game}`}</T>
        </View>
        {m.fans > 0 && <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Icon name="people" size={14} color={board.soft} /><T v="small" color={board.soft}>{m.fans}</T></View>}
      </View>
      <View style={[s.between, { marginTop: 10 }]}>
        <TeamBadge id={batting.id} short={batting.short} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="heading" color={board.text} numberOfLines={2} style={{ lineHeight: 21 }}>{batting.name}</T>
          <T v="small" color={board.soft}>{`${now.overs} overs`}</T>
        </View>
        <ScorePlates runs={now.runs} wickets={now.wickets} size={40} />
      </View>
      <View style={[s.between, s.foot]}>
        {!m.result && <T color={board.soft} numberOfLines={1} style={{ flexShrink: 1 }}>{first ? `${other.name} ${first.runs}/${first.wickets}` : `${other.name} to bat`}</T>}
        <T v="strong" color={board.bat} numberOfLines={1}>{line}</T>
      </View>
      </LinearGradient>
    </Tap>
  );
}

export default function HomeScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const [home, setHome] = useState<Home | null>(null);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [pulling, setPulling] = useState(false);
  const load = useCallback(async () => {
    const key = `krikbuzz.home.${getServer()}`;
    try {
      const data = await api<Home>('/matches');
      setHome(data);
      setFailed(false);
      setSlow(false);
      void AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => {});
    } catch (e) {
      // No answer at all means no connection. An answer that never comes means the server is starting.
      if ((e as ApiError).code === 'timeout' || (e as ApiError).status >= 502) setSlow(true); else { setSlow(false); setFailed(true); }
      const saved = await AsyncStorage.getItem(key).catch(() => null);
      if (saved) setHome((h) => h ?? JSON.parse(saved));
    }
  }, []);
  useEffect(() => {
    if (home) return;
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [home]);
  // Polls only while this screen is showing. The match screen has its own live connection.
  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), 4000);
    return () => clearInterval(timer);
  }, [load]));

  return (
    <Screen top={
      <View style={[s.between, { paddingLeft: 16, paddingRight: 8, height: 66 }]}>
        <Logo height={38} />
        <IconButton name={user ? 'person-circle' : 'person-circle-outline'} label={user ? `Profile, ${user.name}` : 'Log in or change settings'} color={board.text} onPress={() => router.push('/profile')} />
      </View>
    }>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 + insets.bottom, gap: 14, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={pulling} tintColor={t.accent} onRefresh={() => { setPulling(true); void load().finally(() => setPulling(false)); }} />}>
        {failed && home && <View accessibilityRole="alert" style={[s.offline, { backgroundColor: t.sunk }]}><Icon name="cloud-offline-outline" size={18} color={t.soft} /><T v="small" soft style={{ flex: 1 }}>You're offline. These scores are from your last visit.</T></View>}
        {!home ? (slow && !failed ? <Notice icon="time-outline" title="Waking up the match centre" text="The server rests when nobody is watching. It takes about a minute to start, and the scores appear by themselves." /> : failed ? <Notice icon="cloud-offline-outline" title="Can't reach the match centre" text="Check your connection. If you run your own server, check its address in Profile." action={{ label: 'Try again', onPress: () => void load() }} />
          : <Skeleton heights={[170, 170, 60, 60]} />) : (
          <>
            {home.matches.map((m) => <LiveCard key={m.id} m={m} onPress={() => router.push(`/match/${m.id}`)} />)}
            <T v="heading" accessibilityRole="header" style={{ marginTop: 10 }}>Results</T>
            {!home.recent.length && <T soft>The first result lands when the current game ends.</T>}
            {home.recent.map((g) => (
              <View key={`${g.matchId}-${g.game}`} accessible style={[s.result, { borderBottomColor: t.line }]}>
                <View style={{ flex: 1, gap: 1 }}><T v="strong">{g.result}</T><T v="small" soft>{`${g.title}, game ${g.game}`}</T></View>
                <View>{g.scores.map((x) => <T key={x.short} v="num" soft style={{ textAlign: 'right' }}>{`${x.short} ${x.runs}/${x.wickets}`}</T>)}</View>
              </View>
            ))}
            <T v="small" soft style={{ marginTop: 8 }}>Matches are simulated ball by ball. Teams and players are fictional.</T>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  live: { borderRadius: 16, overflow: 'hidden' },
  foot: { marginTop: 14, paddingTop: 11, borderTopWidth: 1, borderTopColor: board.line },
  offline: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 10, alignItems: 'center' },
  result: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
