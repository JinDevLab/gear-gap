import { expect, test } from 'vitest';
import { layoutTags } from './tag-layout';

const base = { startWidth: 60, endWidth: 50, min: -10, max: 370, gap: 8 };

test('기본은 구간 바깥쪽으로 펼친다', () => {
  expect(layoutTags({ ...base, startX: 105, endX: 140 })).toEqual({ start: 45, end: 140 });
});

test('왼쪽 끝에서 잘리지 않고 끝 글자를 밀어낸다', () => {
  expect(layoutTags({ ...base, startX: 0, endX: 20 })).toEqual({ start: -10, end: 58 });
});

test('오른쪽 끝에서 잘리지 않고 시작 글자를 밀어낸다', () => {
  expect(layoutTags({ ...base, startX: 355, endX: 360 })).toEqual({ start: 252, end: 320 });
});
