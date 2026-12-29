import { describe, expect, test } from 'vitest';
import { crossedEnd, markEnd, markStart, moveEnd, moveStart, nextName, rangeFrom } from './section';

const range = { start: 70, end: 94 };

describe('손잡이로 옮기기', () => {
  test('0.1초 단위로 맞춘다', () => {
    expect(moveStart(range, 71.26)).toEqual({ start: 71.3, end: 94 });
    expect(moveEnd(range, 90.04, 240)).toEqual({ start: 70, end: 90 });
  });
  test('시작점과 끝점이 서로 넘지 못한다', () => {
    expect(moveStart(range, 200)).toEqual({ start: 93.5, end: 94 });
    expect(moveEnd(range, 10, 240)).toEqual({ start: 70, end: 70.5 });
  });
  test('영상 밖으로 나가지 않는다', () => {
    expect(moveStart(range, -5).start).toBe(0);
    expect(moveEnd(range, 500, 240.03).end).toBe(240.03);
  });
});

describe('지금 위치 찍기', () => {
  test('구간이 없으면 시작점은 영상 끝까지, 끝점은 영상 처음부터 잡는다', () => {
    expect(markStart(null, 30, 240)).toEqual({ start: 30, end: 240 });
    expect(markEnd(null, 30, 240)).toEqual({ start: 0, end: 30 });
  });
  test('반대쪽 점은 그대로 둔다', () => {
    expect(markStart(range, 80, 240)).toEqual({ start: 80, end: 94 });
    expect(markEnd(range, 80, 240)).toEqual({ start: 70, end: 80 });
  });
  test('반대쪽 점을 지나쳐 찍으면 반대쪽을 영상 가장자리로 민다', () => {
    expect(markStart(range, 120, 240)).toEqual({ start: 120, end: 240 });
    expect(markEnd(range, 50, 240)).toEqual({ start: 0, end: 50 });
  });
});

test('새 구간은 10초이고 영상 끝을 넘지 않는다', () => {
  expect(rangeFrom(20, 240)).toEqual({ start: 20, end: 30 });
  expect(rangeFrom(235, 240)).toEqual({ start: 235, end: 240 });
  expect(rangeFrom(240, 240)).toEqual({ start: 239.5, end: 240 });
});

test('비어 있는 가장 작은 번호로 이름을 짓는다', () => {
  expect(nextName([])).toBe('구간 1');
  expect(nextName([{ name: '구간 1' }, { name: '솔로' }, { name: '구간 3' }])).toBe('구간 2');
});

describe('끝점 통과 판정', () => {
  const sample = { previous: 93.98, current: 94.03, end: 94, elapsed: 0.05, rate: 1 };
  test('재생이 흘러 끝점을 지나면 반복한다', () => {
    expect(crossedEnd(sample)).toBe(true);
    expect(crossedEnd({ ...sample, current: 93.99 })).toBe(false);
  });
  test('이미 끝점 뒤에 있거나 뒤로 건너뛰면 반복하지 않는다', () => {
    expect(crossedEnd({ ...sample, previous: 94.1, current: 94.2 })).toBe(false);
    expect(crossedEnd({ ...sample, previous: 75, current: 120 })).toBe(false);
  });
  test('백그라운드 탭처럼 확인 간격이 길어도 반복한다', () => {
    expect(crossedEnd({ ...sample, previous: 93, current: 97, elapsed: 2, rate: 2 })).toBe(true);
  });
});
