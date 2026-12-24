import { Platform } from 'react-native';

/**
 * Speech to text uses the browser's own recogniser, so it needs no key.
 * On phones the keyboard's dictation button does this job, which is why there is no in-app mic there.
 */
const Recogniser: any = Platform.OS === 'web' && typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined;
export const canListen = !!Recogniser;

export function listen(on: { text(t: string): void; end(): void; error(message: string): void }): () => void {
  const r = new Recogniser();
  r.lang = 'en-IN';
  r.interimResults = false;
  r.onresult = (e: any) => on.text(e.results[0][0].transcript);
  r.onerror = (e: any) => { if (e.error !== 'aborted') on.error(e.error === 'not-allowed' ? 'Allow the microphone in your browser to ask by voice.' : 'Didn\'t catch that. Try again or type it.'); };
  r.onend = () => on.end();
  r.start();
  return () => r.abort();
}
