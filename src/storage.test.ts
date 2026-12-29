import { expect, test } from 'vitest';
import { loadRecord, loadVolume, loadWaveform, saveRecord, saveVolume, saveWaveform } from './storage';

function fakeStore() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
}

const marker = { id: 'a', name: '솔로', time: 70 };
const empty = { markers: [], currentId: null, loop: true, rate: 1 };

test('다른 영상을 저장해도 영상마다 설정이 그대로 남는다', () => {
  const store = fakeStore();
  const first = { markers: [marker, { ...marker, id: 'z', time: 94 }], currentId: 'a', loop: false, rate: 0.9 };
  const second = { markers: [{ ...marker, id: 'b', time: 5 }], currentId: 'b', loop: true, rate: 1 };
  expect(saveRecord(store, 'video1', first)).toBe(true);
  expect(saveRecord(store, 'video2', second)).toBe(true);
  expect(loadRecord(store, 'video1')).toEqual(first);
  expect(loadRecord(store, 'video2')).toEqual(second);
  expect(loadRecord(store, 'video3')).toEqual(empty);
});

test('깨진 기록은 건너뛰고 쓸 수 있는 마커만 시간 순서로 살린다', () => {
  const store = fakeStore();
  store.setItem('gear-gap:video:v', '{깨짐');
  expect(loadRecord(store, 'v')).toEqual(empty);
  store.setItem('gear-gap:video:v', JSON.stringify({ markers: [marker, { ...marker, id: 'b', time: -1 }, null, { ...marker, id: 'c', time: 3 }], currentId: 'b', rate: 9 }));
  expect(loadRecord(store, 'v')).toEqual({ ...empty, markers: [{ ...marker, id: 'c', time: 3 }, marker] });
});

test('영역마다 속도를 저장하던 예전 마커도 읽고, 속도는 곡 전체 값만 쓴다', () => {
  const store = fakeStore();
  store.setItem('gear-gap:video:v', JSON.stringify({ markers: [{ ...marker, rate: 0.5 }], currentId: 'a', loop: true, rate: 0.8 }));
  expect(loadRecord(store, 'v')).toEqual({ markers: [marker], currentId: 'a', loop: true, rate: 0.8 });
});

test('구간 방식으로 저장한 예전 기록을 마커로 읽는다', () => {
  const store = fakeStore();
  store.setItem('gear-gap:video:v', JSON.stringify({ sections: [{ id: 'a', name: '솔로', start: 70, end: 94, rate: 0.85 }], currentId: 'a', loop: true, rate: 1 }));
  const record = loadRecord(store, 'v');
  expect(record.currentId).toBe('a');
  expect(record.markers).toMatchObject([marker, { time: 94 }]);
});

test('음량을 기억한다', () => {
  const store = fakeStore();
  expect(loadVolume(store)).toEqual({ level: 100, muted: false });
  saveVolume(store, { level: 35, muted: true });
  expect(loadVolume(store)).toEqual({ level: 35, muted: true });
  store.setItem('gear-gap:volume', '{"level":900}');
  expect(loadVolume(store).level).toBe(100);
});

test('파형을 되살리고 깨진 파형은 버린다', () => {
  const store = fakeStore();
  const wave = { duration: 240, levels: [10, null, 30], complete: false };
  saveWaveform(store, 'v', wave);
  expect(loadWaveform(store, 'v')).toEqual(wave);
  store.setItem('gear-gap:waveform:v', JSON.stringify({ version: 2, ...wave, levels: [10, 'x'] }));
  expect(loadWaveform(store, 'v')).toBeNull();
  expect(loadWaveform(store, '없음')).toBeNull();
  // 다른 방식으로 잰 예전 파형
  store.setItem('gear-gap:waveform:v', JSON.stringify(wave));
  expect(loadWaveform(store, 'v')).toBeNull();
});

test('저장 공간을 못 쓰면 실패를 알린다', () => {
  const blocked = { getItem: () => { throw new Error('막힘'); }, setItem: () => { throw new Error('막힘'); } };
  expect(saveRecord(blocked, 'v', empty)).toBe(false);
  expect(loadRecord(blocked, 'v')).toEqual(empty);
});
