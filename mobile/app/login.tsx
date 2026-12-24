import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Field } from '@/ui/Field';
import { Button, FormError, IconButton, Segments, T } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { Screen } from '@/ui/Screen';
import { board } from '@/ui/theme';

export default function Login() {
  const router = useRouter();
  const { logIn, signUp } = useSession();
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field: string } | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function submit() {
    if (busy) return;
    const problem = mode === 'signup' && !name.trim() ? ['Enter your name.', 'name']
      : !/^\S+@\S+\.\S+$/.test(email.trim()) ? ['Enter a valid email address.', 'email']
        : mode === 'signup' && password.length < 6 ? ['Use at least 6 characters for the password.', 'password']
          : !password ? ['Enter your password.', 'password'] : null;
    if (problem) return setError({ text: problem[0], field: problem[1] });
    setBusy(true);
    setError(null);
    try {
      await (mode === 'signup' ? signUp(name, email, password) : logIn(email, password));
      close();
    } catch (e) {
      setError({ text: (e as ApiError).message, field: (e as ApiError).field });
      setBusy(false);
    }
  }
  return (
    <Screen top={<View style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 4 }}><Logo height={30} /><IconButton name="close" label="Close" color={board.text} onPress={close} /></View>}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        <T v="title" accessibilityRole="header">{mode === 'signup' ? 'Join the match' : 'Welcome back'}</T>
        <T soft>{mode === 'signup' ? 'Predict every over, chat with other fans and ask the match anything.' : 'Your points and predictions are where you left them.'}</T>
        <Segments label="Account" options={[{ value: 'signup', label: 'Sign up' }, { value: 'login', label: 'Log in' }]} value={mode} onChange={(m) => { setMode(m); setError(null); }} />
        {mode === 'signup' && <Field label="Name" value={name} onChangeText={setName} autoComplete="name" maxLength={40} error={error?.field === 'name'} />}
        <Field label="Email" value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={error?.field === 'email'} />
        <Field label="Password" secret value={password} onChangeText={setPassword} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} autoCapitalize="none" onSubmitEditing={() => void submit()} error={error?.field === 'password'} />
        <FormError text={error?.text ?? null} />
        <Button label={mode === 'signup' ? 'Sign up' : 'Log in'} busy={busy} onPress={() => void submit()} />
      </ScrollView>
    </Screen>
  );
}
