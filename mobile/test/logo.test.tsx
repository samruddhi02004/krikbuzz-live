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
const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } } };

test('tapping the logo plays the frames in the header, then leaves the still logo', async () => {
  await render(<Logo />);
  expect(screen.queryAllByTestId('logo-frames')).toHaveLength(0);
  await fireEvent.press(screen.getByLabelText('Krikbuzz. Play the logo animation'));
  await wait(5000);
  // Nothing moves until the frames are ready, so the still logo never blinks out early.
  expect(screen.queryAllByTestId('logo-frames')).toHaveLength(1);
  await fireEvent(screen.getByTestId('logo-frames'), 'load');
  await wait(4000);
  expect(screen.queryAllByTestId('logo-frames')).toHaveLength(0);
  expect(mockPlayer.play).not.toHaveBeenCalled();
});

test('the opening film takes the splash down before it plays, and runs to its end', async () => {
  const order: string[] = [];
  mockPlayer.play.mockImplementation(() => order.push('play'));
  const done = jest.fn();
  await render(<LogoFilm onReady={async () => { order.push('splash down'); }} onDone={done} />);
  expect(order).toEqual([]);
  await fireEvent(screen.getByLabelText('Krikbuzz. Skip the logo animation').parent!, 'layout', layout);
  await wait(0);
  expect(order.slice(0, 2)).toEqual(['splash down', 'play']);
  expect(done).not.toHaveBeenCalled();
  await act(async () => mockOn.playToEnd());
  await wait(600);
  expect(done).toHaveBeenCalledTimes(1);
});

test('a film that never starts gives way to the app', async () => {
  const ready = jest.fn(), done = jest.fn();
  await render(<LogoFilm onReady={ready} onDone={done} />);
  await wait(2900);
  expect(done).not.toHaveBeenCalled();
  await wait(600);
  expect(ready).toHaveBeenCalled();
  expect(done).toHaveBeenCalledTimes(1);
});
