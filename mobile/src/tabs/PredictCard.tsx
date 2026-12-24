import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { useMatch, useMatchContext } from '@/lib/match';
import { bucketText, plural } from '@/lib/score';
import { useSession } from '@/lib/session';
import type { Bucket, Prediction } from '@/lib/types';
import { Button, Card, FormError, Icon, T, Tap } from '@/ui/kit';
import { Enter } from '@/ui/motion';
import { font, useTheme } from '@/ui/theme';

const OPTIONS: { bucket: Bucket; range: string }[] = [{ bucket: '0-5', range: '0–5' }, { bucket: '6-10', range: '6–10' }, { bucket: '11+', range: '11+' }];

/** Pick a range, then lock it in. The pick clears itself when the next over changes. */
export function PredictCard() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const { match, status } = useMatch();
  const { predictions, addPrediction, connection } = useMatchContext();
  const [pick, setPick] = useState<{ key: string; bucket: Bucket } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  // The lock drops in when the fan locks a pick, not each time a locked card is opened.
  const wasOpen = useRef(false);
  const next = match?.nextOver;
  const key = next ? `${next.game}-${next.innings}-${next.over}` : '';
  useEffect(() => { setPick(null); setError((e) => (e && e.key !== key ? null : e)); }, [key]);
  if (!match || !next) return null;

  const made = predictions?.find((p) => p.game === next.game && p.innings === next.innings && p.over === next.over);
  if (!made && predictions) wasOpen.current = true;
  const current = match.scorecard[match.scorecard.length - 1];
  const over = current.overs[current.overs.length - 1];
  const bowled = over && !over.complete ? current.legalBalls % 6 : 6;
  const left = 6 - bowled;
  const where = next.game !== match.game ? 'Next game, over 1' : next.innings !== match.innings ? 'The chase, over 1' : `Over ${next.over}`;
  const selected = pick?.key === key ? pick.bucket : null;

  async function lock() {
    if (!selected || !next) return;
    if (!user) return router.push('/login');
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ prediction: Prediction }>(`/matches/${match!.id}/predictions`, { ...next, bucket: selected });
      addPrediction(r.prediction);
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      void connection.loadSocial();
    } catch (e) {
      setError({ key, text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <T v="small" soft>{where}</T>
          <T v="heading">{made ? `You said ${bucketText[made.bucket]}` : 'How many runs?'}</T>
        </View>
        <View accessible accessibilityLabel={left ? `Closes in ${plural(left, 'ball')}` : 'Closes when the next ball is bowled'} style={{ alignItems: 'flex-end', gap: 5 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {Array.from({ length: 6 }, (_, k) => <View key={k} style={[s.pip, { backgroundColor: k < bowled ? t.line : t.accent }]} />)}
          </View>
          <T v="small" soft>{left ? `Closes in ${plural(left, 'ball')}` : 'Closes next ball'}</T>
        </View>
      </View>
      {made ? (
        <View style={s.locked}><Enter from="small" play={wasOpen.current}><Icon name="lock-closed" size={16} color={t.accent} /></Enter><T v="small" soft style={{ flex: 1 }}>Locked in. Points land when the over ends.</T></View>
      ) : (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel="Runs in the over" style={s.options}>
            {OPTIONS.map((o) => {
              const on = selected === o.bucket;
              return (
                <View key={o.bucket} style={{ flex: 1 }}>
                  <Tap accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={`${bucketText[o.bucket]} runs`} onPress={() => setPick({ key, bucket: o.bucket })}
                    style={[s.option, { backgroundColor: on ? t.accent : t.sunk }]}>
                    <T color={on ? t.onAccent : t.ink} style={{ fontFamily: font.numBold, fontSize: 28, lineHeight: 32 }}>{o.range}</T>
                  </Tap>
                </View>
              );
            })}
          </View>
          {selected && <Enter><Button label={user ? `Lock in ${bucketText[selected]}` : 'Log in to predict'} icon={user ? 'lock-closed' : undefined} busy={busy} disabled={status !== 'live'} onPress={() => void lock()} style={{ marginTop: 10 }} /></Enter>}
        </>
      )}
      {error?.text && !made && <View style={{ marginTop: 10 }}><FormError text={error.text} /></View>}
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  pip: { width: 9, height: 9, borderRadius: 5 },
  options: { flexDirection: 'row', gap: 8, marginTop: 12 },
  option: { minHeight: 58, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
});
