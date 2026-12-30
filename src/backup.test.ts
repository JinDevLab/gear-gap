import { expect, test } from 'vitest';
import { exportBackup, importBackup } from './backup';
import { loadBookmarks, saveBookmarks } from './bookmarks';
import { loadRecord, loadWaveform, saveRecord, saveVolume, saveWaveform } from './storage';

const A = 'M7lc1UVf-VE';
const B = 'aqz-KE-bpKQ';
const C = 'jNQXAC9IVRw';

function fakeStore(room = Infinity) {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (!data.has(key) && data.size >= room) throw new Error('가득 참');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
}

const record = (rate: number, ...times: number[]) => ({ markers: times.map((time) => ({ id: `m${time}`, time, name: '' })), currentId: null, loop: true, rate });

function twoComputers(room?: number) {
  const other = fakeStore();
  saveBookmarks(other, [{ videoId: B, title: '파일의 B' }, { videoId: C, title: 'C' }]);
  saveRecord(other, B, record(0.8, 10, 20));
  saveRecord(other, C, record(0.7, 5));
  const mine = fakeStore(room);
  saveBookmarks(mine, [{ videoId: A, title: 'A' }, { videoId: B, title: '이 PC의 B' }]);
  saveRecord(mine, A, record(1.2, 1));
  saveRecord(mine, B, record(1, 30));
  return { other, mine };
}

test('같은 곡은 파일 쪽으로 바꾸고, 이 PC에만 있는 곡은 두고, 새 곡은 뒤에 더한다', () => {
  const { other, mine } = twoComputers();
  expect(importBackup(mine, exportBackup(other))).toMatchObject({ added: 1, replaced: 1 });
  expect(loadBookmarks(mine)).toEqual([{ videoId: A, title: 'A' }, { videoId: B, title: '파일의 B' }, { videoId: C, title: 'C' }]);
  expect(loadRecord(mine, A)).toEqual(record(1.2, 1));
  expect(loadRecord(mine, B)).toEqual(record(0.8, 10, 20));
  expect(loadRecord(mine, C)).toEqual(record(0.7, 5));
});

test('되돌리면 불러오기 전과 똑같다', () => {
  const { other, mine } = twoComputers();
  const before = new Map(mine.data);
  const merged = importBackup(mine, exportBackup(other));
  if (typeof merged === 'string') throw new Error(merged);
  merged.undo();
  expect(mine.data).toEqual(before);
});

test('저장 공간이 모자라면 아무것도 바꾸지 않는다', () => {
  const { other, mine } = twoComputers(3);
  const before = new Map(mine.data);
  expect(importBackup(mine, exportBackup(other))).toBe('failed');
  expect(mine.data).toEqual(before);
});

test('파형은 더 많이 채운 쪽을 남긴다', () => {
  const { other, mine } = twoComputers();
  const full = { duration: 10, levels: [1, 2], complete: true };
  const half = { duration: 10, levels: [3, null], complete: false };
  saveWaveform(other, B, half);
  saveWaveform(mine, B, full);
  saveWaveform(other, C, full);
  saveWaveform(mine, C, half);
  importBackup(mine, exportBackup(other));
  expect(loadWaveform(mine, B)).toEqual(full);
  expect(loadWaveform(mine, C)).toEqual(full);
});

test('음량은 옮기지 않고, 다른 파일이나 모르는 항목은 받지 않는다', () => {
  const { other, mine } = twoComputers();
  saveVolume(other, { level: 5, muted: true });
  expect(exportBackup(other)).not.toContain('volume');
  expect(importBackup(mine, '{깨짐')).toBe('invalid');
  expect(importBackup(mine, '{"bookmarks":[]}')).toBe('invalid');
  const before = new Map(mine.data);
  importBackup(mine, JSON.stringify({ app: 'gear-gap', version: 1, entries: { 'gear-gap:volume': { level: 1 }, 'gear-gap:video:x': {}, other: {} } }));
  expect(mine.data).toEqual(before);
});
