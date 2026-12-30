import { describe, expect, test } from 'vitest';
import { addMarker, crossedEnd, markerAfter, markerBefore, markersFromSections, moveMarker, regionAt, regionAtCursor, regionsOf, type Marker } from './marker';

const at = (time: number, id = `m${time}`): Marker => ({ id, time, name: '' });
const markers = [at(10), at(20), at(30), at(40)];
const times = (list: readonly Marker[] | null) => list?.map((marker) => marker.time);

describe('마커 찍기', () => {
  test('어떤 순서로 찍어도 시간 순서대로 번호가 붙는다', () => {
    const list = [30, 10, 20].reduce<Marker[]>((all, time) => addMarker(all, at(time))!, []);
    expect(regionsOf(list).map(({ number, start, end }) => [number, start, end])).toEqual([[1, 10, 20], [2, 20, 30]]);
  });
  test('0.1초 단위로 맞추고, 다른 마커와 너무 가까우면 찍지 않는다', () => {
    expect(times(addMarker([], at(12.34)))).toEqual([12.3]);
    expect(addMarker(markers, at(20.3))).toBeNull();
    expect(times(addMarker(markers, at(20.5)))).toEqual([10, 20, 20.5, 30, 40]);
  });
});

test('마커를 옮겨도 이웃 마커를 넘거나 영상 밖으로 나가지 않는다', () => {
  expect(times(moveMarker(markers, 'm20', 25.04, 60))).toEqual([10, 25, 30, 40]);
  expect(times(moveMarker(markers, 'm20', 99, 60))).toEqual([10, 29.5, 30, 40]);
  expect(times(moveMarker(markers, 'm20', 0, 60))).toEqual([10, 10.5, 30, 40]);
  expect(times(moveMarker(markers, 'm10', -5, 60))?.[0]).toBe(0);
  expect(times(moveMarker(markers, 'm40', 99, 60.07))?.[3]).toBe(60.07);
});

test('누른 곳이 속한 영역을 고르고, 마커 바깥은 고르지 않는다', () => {
  expect(regionAt(markers, 25)).toMatchObject({ id: 'm20', number: 2, start: 20, end: 30 });
  expect(regionAt(markers, 20)?.number).toBe(2);
  expect(regionAt(markers, 5)).toBeNull();
  expect(regionAt(markers, 40)).toBeNull();
  expect(regionAt([at(10)], 15)).toBeNull();
});

describe('앞뒤 마커로 이동', () => {
  test('다음 마커로 하나씩 간다', () => {
    expect(markerAfter(markers, 0)?.time).toBe(10);
    expect(markerAfter(markers, 20)?.time).toBe(30);
    expect(markerAfter(markers, 40)).toBeNull();
  });
  test('마커를 지나 한참 재생했으면 그 마커로, 방금 지났으면 그 앞 마커로 간다', () => {
    expect(markerBefore(markers, 25, 1)?.time).toBe(20);
    expect(markerBefore(markers, 20.6, 1)?.time).toBe(10);
    expect(markerBefore(markers, 20, 0)?.time).toBe(10);
    expect(markerBefore(markers, 10, 1)).toBeNull();
  });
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

test('예전 구간 기록을 마커로 바꾸고 이름을 지킨다', () => {
  const list = markersFromSections([
    { id: 'a', name: '인트로', start: 0, end: 18 },
    { id: 'b', name: '솔로', start: 18, end: 30 },
  ]);
  expect(regionsOf(list)).toMatchObject([
    { id: 'a', name: '인트로', start: 0, end: 18 },
    { id: 'b', name: '솔로', start: 18, end: 30 },
  ]);
});

test('커서가 경계를 넘으면 다음 영역이고, 마커 바로 앞의 작은 오차는 다음 영역으로 본다', () => {
  const markers = [39, 57, 90].map((time, index) => ({ id: String(index), time, name: '' }));
  expect(regionAtCursor(markers, 56)?.number).toBe(1);
  expect(regionAtCursor(markers, 59)?.number).toBe(2);
  expect(regionAtCursor(markers, 56.95)?.number).toBe(2);
  expect(regionAtCursor(markers, 30)).toBeNull();
  expect(regionAtCursor(markers, 95)).toBeNull();
});
