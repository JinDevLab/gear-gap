import { expect, test } from 'vitest';
import { State, isPlaying, reportsTime, turnOffCaptions } from './youtube-player';

test('재생을 시작하기 전과 불러오는 중에는 플레이어가 알려주는 위치를 믿지 않는다', () => {
  // 실제로 기록한 상황: 재생 전에 5초씩 네 번 이동하면 상태는 -1이고 위치는 20초가 아니라 5초로 온다.
  expect(reportsTime(-1)).toBe(false);
  expect(reportsTime(5)).toBe(false);
  expect(reportsTime(State.BUFFERING)).toBe(false);
  expect(reportsTime(State.PLAYING)).toBe(true);
  expect(reportsTime(State.PAUSED)).toBe(true);
  expect(reportsTime(State.ENDED)).toBe(true);
});

test('첫 재생 전에 위치만 옮겨 영상을 받는 중이면 재생 중으로 보지 않는다', () => {
  expect(isPlaying(State.BUFFERING, false)).toBe(false);
  expect(isPlaying(State.BUFFERING, true)).toBe(true);
  expect(isPlaying(State.PLAYING, false)).toBe(true);
  expect(isPlaying(State.PAUSED, true)).toBe(false);
});

test('자막을 끄고, 유튜브가 막아도 오류를 내지 않는다', () => {
  const sent: unknown[] = [];
  turnOffCaptions({ setOption: (...args) => void sent.push(args) });
  expect(sent).toEqual([['captions', 'track', {}]]);
  expect(() => turnOffCaptions({})).not.toThrow();
  expect(() =>
    turnOffCaptions({
      setOption: () => {
        throw new Error('막힘');
      },
    }),
  ).not.toThrow();
});
