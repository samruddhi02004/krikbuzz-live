import { useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { useMatch, useMatchContext } from '@/lib/match';
import { useSession } from '@/lib/session';
import type { ChatMessage } from '@/lib/types';
import { Composer } from '@/ui/Composer';
import { Avatar, Button, FormError, Notice, Skeleton, T } from '@/ui/kit';
import { Enter } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const Bubble = memo(function Bubble({ m, mine, first }: { m: ChatMessage; mine: boolean; first: boolean }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', paddingHorizontal: 16, paddingTop: first ? 12 : 3 }}>
      {first && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          {!mine && <Avatar id={m.userId} name={m.name} size={24} />}
          <T v="small" soft>{`${mine ? 'You' : m.name}, ${time(m.createdAt)}`}</T>
        </View>
      )}
      <View style={{ maxWidth: '82%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: mine ? t.accent : t.card }}>
        <T color={mine ? t.onAccent : t.ink}>{m.text}</T>
      </View>
    </View>
  );
});

export function Chat() {
  const router = useRouter();
  const { user } = useSession();
  const { chat, status } = useMatch();
  const { connection } = useMatchContext();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const newest = useMemo(() => [...(chat ?? [])].reverse(), [chat]);
  // Messages newer than the last one already shown slide in. Older history just appears.
  const top = newest[0]?.id ?? 0;
  const seen = useRef<number | null>(null);
  useEffect(() => { if (chat) seen.current = top; }, [chat, top]);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ message: ChatMessage }>(`/matches/${connection.id}/chat`, { text });
      connection.addChat(r.message);
      setText('');
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 429) setWait(Math.ceil(err.retryAfterMs / 1000)); else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      {!chat ? (status === 'offline' ? <Notice icon="cloud-offline-outline" title="Chat needs a connection" text="Messages will load when you're back online." /> : <Skeleton heights={[44, 60, 44, 44]} />)
        : !chat.length ? <Notice icon="chatbubbles-outline" title="No messages yet" text="Say what you think of the last over." />
          : <FlatList inverted data={newest} keyExtractor={(m) => String(m.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 10 }} accessibilityLabel="Fan chat"
              renderItem={({ item, index }) => <Enter play={seen.current !== null && item.id > seen.current}><Bubble m={item} mine={item.userId === user?.id} first={newest[index + 1]?.userId !== item.userId} /></Enter>} />}
      {(error || wait > 0) && <View style={{ paddingHorizontal: 10, paddingBottom: 8 }}><FormError text={wait > 0 ? `Slow down a little. You can send again in ${wait} s.` : error} /></View>}
      {user ? <Composer value={text} onChange={(v) => { setText(v); setError(null); }} onSend={() => void send()} placeholder="Message the fans" busy={busy} blocked={wait > 0} max={280} />
        : <View style={{ padding: 12 }}><Button label="Log in to chat" onPress={() => router.push('/login')} /></View>}
    </View>
  );
}
