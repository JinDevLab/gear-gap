import { expect, test } from 'vitest';
import { draggedValue, keyedValue } from './knob';

const rate = { min: 25, max: 200, step: 5 };

test('위로 끌면 커지고 아래로 끌면 작아지며 한 칸 단위로 멈춘다', () => {
  expect(draggedValue(100, 0, rate)).toBe(100);
  expect(draggedValue(100, 5, rate)).toBe(105);
  expect(draggedValue(100, -20, rate)).toBe(80);
  expect(draggedValue(100, 7, rate) % 5).toBe(0);
});

test('끝을 넘겨 끌어도 범위를 벗어나지 않는다', () => {
  expect(draggedValue(100, 1000, rate)).toBe(200);
  expect(draggedValue(100, -1000, rate)).toBe(25);
});

test('방향키로 한 칸씩 움직이고 다른 키는 그대로 둔다', () => {
  expect(keyedValue(100, 'ArrowUp', rate)).toBe(105);
  expect(keyedValue(25, 'ArrowDown', rate)).toBe(25);
  expect(keyedValue(100, 'End', rate)).toBe(200);
  expect(keyedValue(100, 'KeyM', rate)).toBeNull();
});
