import { useRouter } from 'expo-router';
import { use, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { defaultServer, getServer, setServer } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Field } from '@/ui/Field';
import { Button, Card, FormError, IconButton, Segments, T } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { Screen } from '@/ui/Screen';
import { board, ThemeChoiceContext, type ThemeChoice } from '@/ui/theme';

export default function Profile() {
  const router = useRouter();
  const { user, logOut } = useSession();
  const { choice, setChoice } = use(ThemeChoiceContext);
  const [address, setAddress] = useState(getServer());
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function connect() {
    const url = address.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/\S+$/.test(url)) return setNote({ ok: false, text: 'Start the address with http:// or https://.' });
    setBusy(true);
    setNote(null);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 6000);
    try {
      const r = await fetch(`${url}/api/health`, { signal: abort.signal });
      if ((await r.json()).status !== 'ok') throw new Error();
      const moved = url !== getServer();
      await setServer(url === defaultServer ? null : url);
      if (moved && user) await logOut(); // accounts belong to one server
      setNote({ ok: true, text: 'Connected.' });
    } catch {
      setNote({ ok: false, text: 'No Krikbuzz server answered there. Check that it\'s running and on the same network.' });
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  return (
    <Screen top={<View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingLeft: 4 }}><IconButton name="chevron-back" label="Back" color={board.text} onPress={back} /><Logo height={30} /></View>}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 24 }}>
        <T v="title" accessibilityRole="header">Profile</T>
        {user ? (
          <Card style={{ gap: 12 }}>
            <View><T v="title">{user.name}</T><T soft>{user.email}</T>{user.role === 'admin' && <T soft>Admin</T>}</View>
            <Button kind="quiet" label="Log out" onPress={() => void logOut()} />
          </Card>
        ) : (
          <Card style={{ gap: 12 }}><T v="heading">You're watching as a guest</T><T soft>Sign up to predict overs, chat and ask the match.</T><Button label="Sign up or log in" onPress={() => router.push('/login')} /></Card>
        )}
        <View style={{ gap: 8 }}>
          <T v="heading" accessibilityRole="header">Appearance</T>
          <Segments<ThemeChoice> label="Appearance" options={[{ value: 'system', label: 'Match phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={choice} onChange={setChoice} />
        </View>
        <View style={{ gap: 10 }}>
          <T v="heading" accessibilityRole="header">Server</T>
          <Field label="Address" value={address} onChangeText={(v) => { setAddress(v); setNote(null); }} autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={() => void connect()} />
          {note && (note.ok ? <T v="small" soft accessibilityLiveRegion="polite">{note.text}</T> : <FormError text={note.text} />)}
          <Button kind="quiet" label="Connect" busy={busy} onPress={() => void connect()} />
        </View>
      </ScrollView>
    </Screen>
  );
}
