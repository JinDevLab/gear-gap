import { expect, test } from 'vitest';
import { createWaveform, coverage, finishWaveform, firstGap, recordLevel, toBars } from './waveform';

test('소리를 시간에 맞는 칸에 가장 큰 값으로 담는다', () => {
  const wave = createWaveform(1);
  expect(wave.levels).toHaveLength(10);
  recordLevel(wave, 0.25, 0.2);
  recordLevel(wave, 0.28, 0.5);
  recordLevel(wave, 0.29, 0.1);
  recordLevel(wave, -0.2, 0.9);
  recordLevel(wave, 1, 0.9);
  expect(wave.levels).toEqual([null, null, 500, null, null, null, null, null, null, null]);
});

test('긴 영상도 칸이 1000개를 넘지 않는다', () => {
  expect(createWaveform(7200).levels).toHaveLength(1000);
});

test('못 읽은 첫 위치부터 이어서 읽는다', () => {
  const wave = createWaveform(1);
  expect(firstGap(wave)).toBe(0);
  for (const time of [0.05, 0.15, 0.25]) recordLevel(wave, time, 0.1);
  expect(firstGap(wave)).toBeCloseTo(0.3);
});

test('거의 다 읽었으면 빈칸을 메워 완성한다', () => {
  const wave = createWaveform(10);
  for (let i = 0; i < 100; i++) if (i !== 50) recordLevel(wave, i / 10 + 0.05, 0.3);
  finishWaveform(wave);
  expect(wave.complete).toBe(true);
  expect(wave.levels[50]).toBe(300);
  expect(coverage(wave)).toBe(1);
});

test('덜 읽었거나 소리가 전혀 없으면 완성하지 않는다', () => {
  const half = createWaveform(10);
  for (let i = 0; i < 50; i++) recordLevel(half, i / 10 + 0.05, 0.3);
  finishWaveform(half);
  expect(half.complete).toBe(false);

  const silent = createWaveform(10);
  for (let i = 0; i < 100; i++) recordLevel(silent, i / 10 + 0.05, 0);
  finishWaveform(silent);
  expect(silent.complete).toBe(false);
});

test('막대 개수에 맞춰 묶고 못 읽은 곳은 비워 둔다', () => {
  const wave = createWaveform(0.8);
  [0.1, 0.2, 0.4, 0.3].forEach((rms, i) => recordLevel(wave, i / 10 + 0.05, rms));
  expect(toBars(wave, 4)).toEqual([0.5, 1, null, null]);
  expect(toBars(wave, 16).slice(0, 4)).toEqual([0.25, 0.25, 0.5, 0.5]);
});
