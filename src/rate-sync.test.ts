import { expect, test } from 'vitest';
import { RateSync } from './rate-sync';

function fakePlayer(accepts: (rate: number) => number = (rate) => rate) {
  const player = { rate: 1, calls: [] as number[], getPlaybackRate: () => player.rate, setPlaybackRate: (rate: number) => { player.calls.push(rate); player.rate = accepts(rate); } };
  return player;
}

test('빠르게 여러 번 바꿀 때 늦게 온 앞선 알림으로 속도가 되돌아가지 않는다', () => {
  const player = fakePlayer();
  const sync = new RateSync(player);
  // 실제로 기록한 순서: 0.9, 0.85로 바꾼 뒤에야 0.9 알림이 온다.
  sync.apply(0.9, 0);
  sync.apply(0.85, 20);
  expect(sync.changed(0.9)).toBeNull();
  sync.apply(0.8, 40);
  expect(sync.changed(0.85)).toBeNull();
  expect(sync.check(1100)).toBeNull();
  expect(player.rate).toBe(0.8);
});

test('유튜브 메뉴에서 바꾼 속도는 따라간다', () => {
  const sync = new RateSync(fakePlayer());
  sync.apply(0.9, 0);
  sync.check(1000);
  expect(sync.changed(1.5)).toBe(1.5);
  expect(sync.changed(1.5)).toBeNull();
});

test('플레이어가 속도를 놓쳤으면 한 번 더 시키고, 그래도 거부하면 실제 속도를 따른다', () => {
  const player = fakePlayer(() => 0.75);
  const sync = new RateSync(player);
  sync.apply(0.85, 0);
  expect(sync.check(500)).toBeNull();
  expect(sync.check(1000)).toBeNull();
  expect(player.calls).toEqual([0.85, 0.85]);
  expect(sync.check(2000)).toBe(0.75);
});
