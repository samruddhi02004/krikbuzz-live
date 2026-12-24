import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Logo, LogoFilm } from '@/ui/Logo';

const mockOn: Record<string, (e?: unknown) => void> = {};
const mockPlayer = { muted: false, audioMixingMode: '', play: jest.fn(), addListener: (name: string, fn: () => void) => { mockOn[name] = fn; return { remove() {} }; } };
jest.mock('expo-video', () => ({
  useVideoPlayer: (_: unknown, setup: (p: unknown) => void) => { require('react').useState(() => setup(mockPlayer)); return mockPlayer; },
  VideoView: () => null,
}));
beforeEach(() => { jest.useFakeTimers(); mockPlayer.play.mockClear(); });
afterEach(() => { jest.useRealTimers(); });
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

test('tapping the logo plays the film with sound, and it closes when the film ends', async () => {
  await render(<Logo />);
  await fireEvent.press(screen.getByLabelText('Krikbuzz. Play the logo animation'));
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  expect(mockPlayer.muted).toBe(false);
  await act(async () => mockOn.playToEnd());
  await wait(600);
  expect(screen.queryByLabelText('Krikbuzz. Skip the logo animation')).toBeNull();
});

test('a film that cannot play or never starts gives way to the app', async () => {
  const ready = jest.fn(), done = jest.fn();
  await render(<LogoFilm opening onReady={ready} onDone={done} />);
  expect(mockPlayer.muted).toBe(true);
  await wait(2400);
  expect(done).not.toHaveBeenCalled();
  await wait(600);
  expect(ready).toHaveBeenCalled();
  expect(done).toHaveBeenCalledTimes(1);
});
