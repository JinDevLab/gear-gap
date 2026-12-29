import { expect, test } from 'vitest';
import { ticksFor } from './scale';

const labels = (duration: number, width: number) => ticksFor(duration, width).filter((tick) => tick.labeled).map((tick) => tick.time);

test('막대가 넓으면 촘촘하게, 좁으면 성기게 숫자를 적는다', () => {
  expect(labels(240, 1000)).toEqual([30, 60, 90, 120, 150, 180, 210]);
  expect(labels(240, 358)).toEqual([60, 120, 180]);
});

test('끝 시간과 겹치는 숫자는 적지 않지만 눈금은 남긴다', () => {
  expect(labels(245, 1000).at(-1)).toBe(210);
  expect(ticksFor(245, 1000).some((tick) => tick.time === 240)).toBe(true);
});

test('짧거나 아주 긴 영상에서도 숫자 간격이 좁아지지 않는다', () => {
  for (const duration of [12, 95, 635, 1344, 7200, 40000]) {
    for (const width of [340, 700, 1300]) {
      const times = labels(duration, width);
      times.slice(1).forEach((time, i) => expect(((time - times[i]!) / duration) * width).toBeGreaterThanOrEqual(duration > 20000 ? 30 : 64));
      expect(ticksFor(duration, width).length).toBeLessThan(200);
    }
  }
});

test('길이를 모르면 눈금이 없다', () => {
  expect(ticksFor(0, 1000)).toEqual([]);
});
