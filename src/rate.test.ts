import { expect, test } from 'vitest';
import { formatRate, stepRate } from './rate';

test('25%부터 200%까지 5%씩 빠짐없이 오간다', () => {
  const up = [0.25];
  while (up.at(-1)! < 2) up.push(stepRate(up.at(-1)!, 1));
  expect(up.map(formatRate)).toEqual(Array.from({ length: 36 }, (_, i) => `${25 + i * 5}%`));

  const down = [2];
  while (down.at(-1)! > 0.25) down.push(stepRate(down.at(-1)!, -1));
  expect(down).toEqual([...up].reverse());
});

test('범위를 넘지 않고, 어중간한 값은 다음 칸으로 맞춘다', () => {
  expect(stepRate(2, 1)).toBe(2);
  expect(stepRate(0.25, -1)).toBe(0.25);
  expect(stepRate(0.77, 1)).toBe(0.8);
  expect(stepRate(0.77, -1)).toBe(0.75);
});
