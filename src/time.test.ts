import { expect, test } from 'vitest';
import { formatLeft, formatTime } from './time';

test('시간을 적는다', () => {
  expect(formatTime(0)).toBe('0:00');
  expect(formatTime(81.49)).toBe('1:21');
  expect(formatTime(3725)).toBe('1:02:05');
  expect(formatTime(-1)).toBe('0:00');
});

test('0.1초까지 적을 때 부동소수점 오차로 밀리지 않는다', () => {
  expect(formatTime(70.1, true)).toBe('1:10.1');
  expect(formatTime(0.3, true)).toBe('0:00.3');
  expect(formatTime(59.99, true)).toBe('0:59.9');
});

test('남은 시간을 말로 적는다', () => {
  expect(formatLeft(95)).toBe('1분 35초쯤');
  expect(formatLeft(120)).toBe('2분쯤');
  expect(formatLeft(0)).toBe('1초쯤');
});
