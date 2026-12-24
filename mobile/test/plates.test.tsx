import { act, render } from '@testing-library/react-native';
import { ScorePlates } from '@/ui/Plates';

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const digits = (json: unknown): string => {
  if (typeof json === 'string') return json;
  if (Array.isArray(json)) return json.map(digits).join('');
  return json && typeof json === 'object' ? digits((json as { children: unknown }).children) : '';
};

test('the plates settle on the latest score, even when a ball lands in the middle of a flip', async () => {
  const view = await render(<ScorePlates runs={98} wickets={2} size={64} />);
  await view.rerender(<ScorePlates runs={99} wickets={2} size={64} />);
  await wait(200);
  await view.rerender(<ScorePlates runs={103} wickets={3} size={64} />);
  await wait(3000);
  // Four faces to a plate: two halves standing still and the two sides of the flap.
  expect(digits(view.toJSON())).toBe('1111000033333333');
  expect(view.getByLabelText('103 for 3')).toBeTruthy();
});
