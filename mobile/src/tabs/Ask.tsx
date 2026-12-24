import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { useMatchContext, type Exchange } from '@/lib/match';
import { useSession } from '@/lib/session';
import { canListen, listen } from '@/lib/voice';
import { Composer } from '@/ui/Composer';
import { Button, Icon, IconButton, T, Tap } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const IDEAS = ['Who is the top scorer?', 'Who has the most wickets?', 'What was the last wicket?', 'How many sixes so far?', 'What is the run rate?', 'Which was the biggest over?', 'How is the partnership going?', 'What happened on the last ball?'];

export function Ask() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const { connection, exchanges, setExchanges } = useMatchContext();
  const [text, setText] = useState('');
  const [aloud, setAloud] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const busy = exchanges.some((e) => e.answer === null);
  useEffect(() => () => { stop.current?.(); void Speech.stop(); }, []);

  const say = (answer: string) => { void Speech.stop(); Speech.speak(answer, { language: 'en-IN' }); };
  async function ask(question: string, spoken = false) {
    if (!user) return router.push('/login');
    if (!question.trim() || busy) return;
    const id = Date.now();
    const finish = (patch: Partial<Exchange>) => setExchanges((all) => all.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    setText('');
    setVoiceError(null);
    setExchanges((all) => [...all.slice(-19), { id, question: question.trim(), answer: null, grounded: true }]);
    try {
      const r = await api<{ answer: string; grounded: boolean }>(`/matches/${connection.id}/ask`, { question: question.trim() });
      finish({ answer: r.answer, grounded: r.grounded });
      if (aloud || spoken) say(r.answer);
    } catch (e) {
      finish({ answer: (e as ApiError).message, error: true });
    }
  }
  function toggleMic() {
    if (listening) return stop.current?.();
    if (!user) return router.push('/login');
    setListening(true);
    setVoiceError(null);
    stop.current = listen({ text: (q) => void ask(q, true), end: () => setListening(false), error: setVoiceError });
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (exchanges.length) scroll.current?.scrollToEnd({ animated: true }); }} contentContainerStyle={{ padding: 16, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <T v="heading" accessibilityRole="header">Ask the match</T>
            <T v="small" soft>Every answer comes from this game's scorecard.</T>
          </View>
          <IconButton name={aloud ? 'volume-high' : 'volume-mute-outline'} label="Read answers aloud" selected={aloud} color={aloud ? t.accent : t.soft} onPress={() => { if (aloud) void Speech.stop(); setAloud(!aloud); }} />
        </View>
        {exchanges.map((x) => (
          <View key={x.id} style={{ gap: 6 }}>
            <View style={[s.question, { backgroundColor: t.accent }]}><T color={t.onAccent}>{x.question}</T></View>
            <View accessibilityLiveRegion="polite" style={[s.answer, { backgroundColor: x.error ? t.redWash : t.card }]}>
              {x.answer === null ? <ActivityIndicator color={t.accent} accessibilityLabel="Finding the answer" /> : (
                <>
                  <T color={x.error ? t.red : x.grounded ? t.ink : t.soft} style={{ flexShrink: 1 }}>{x.answer}</T>
                  {!x.error && <Tap accessibilityLabel="Read this answer aloud" onPress={() => say(x.answer!)} style={s.speak}><Icon name="volume-medium-outline" size={18} color={t.soft} /></Tap>}
                </>
              )}
            </View>
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {IDEAS.filter((q) => !exchanges.some((x) => x.question === q)).slice(0, exchanges.length ? 3 : 8).map((q) => (
            <Tap key={q} disabled={busy} onPress={() => void ask(q)} style={[s.idea, { borderColor: t.line, backgroundColor: t.card }]}><T color={t.accent}>{q}</T></Tap>
          ))}
        </View>
      </ScrollView>
      {(voiceError || listening) && <T v="small" color={listening ? t.accent : t.red} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 18, paddingBottom: 6 }}>{listening ? 'Listening. Ask your question.' : voiceError}</T>}
      {user ? <Composer value={text} onChange={setText} onSend={() => void ask(text)} placeholder="Ask about this game" busy={busy} max={300}
        extra={canListen && <IconButton name={listening ? 'stop-circle' : 'mic-outline'} label={listening ? 'Stop listening' : 'Ask by voice'} color={t.accent} onPress={toggleMic} />} />
        : <View style={{ padding: 12 }}><Button label="Log in to ask" onPress={() => router.push('/login')} /></View>}
    </View>
  );
}
const s = StyleSheet.create({
  question: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  answer: { alignSelf: 'flex-start', maxWidth: '92%', borderRadius: 14, paddingLeft: 12, paddingRight: 6, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  speak: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  idea: { borderWidth: 1, borderRadius: 22, minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
});
