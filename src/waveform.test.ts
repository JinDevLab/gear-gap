import { describe, expect, test } from 'vitest';
import { WaveRecorder, completeIfHeard, createWaveform, sliceBars, toBars, type Waveform } from './waveform';

const waveOf = (levels: (number | null)[], duration = levels.length / 10): Waveform => ({ duration, levels, complete: false });

/** from부터 to까지 0.02초 간격으로 재생한다. */
function play(recorder: WaveRecorder, from: number, to: number, level: number, start = 0) {
  for (let i = 0; from + i * 0.02 < to; i++) recorder.add(from + i * 0.02, level, start + i * 20);
}

test('긴 영상도 칸이 1000개를 넘지 않는다', () => {
  expect(createWaveform(7200).levels).toHaveLength(1000);
});

describe('들은 만큼 담기', () => {
  test('칸마다 평균을 담고, 못 들은 칸은 비워 둔다', () => {
    const recorder = new WaveRecorder(createWaveform(1));
    recorder.add(0.21, 0.2, 0);
    recorder.add(0.25, 0.4, 20);
    recorder.flush();
    expect(recorder.wave.levels).toEqual([null, null, 3000, null, null, null, null, null, null, null]);
  });

  test('반복해서 들어도 이미 채운 칸은 바뀌지 않는다', () => {
    const recorder = new WaveRecorder(createWaveform(1));
    play(recorder, 0, 1, 0.2);
    recorder.flush();
    play(recorder, 0, 1, 0.9, 2000);
    recorder.flush();
    expect(new Set(recorder.wave.levels)).toEqual(new Set([2000]));
  });

  test('탭을 음소거한 채 들은 칸은 다시 들을 때 채운다', () => {
    const recorder = new WaveRecorder(createWaveform(1));
    play(recorder, 0, 1, 0);
    recorder.flush();
    play(recorder, 0, 1, 0.5, 2000);
    recorder.flush();
    expect(recorder.wave.levels.slice(5)).toEqual([5000, 5000, 5000, 5000, 5000]);
  });

  test('건너뛴 직후에 섞여 들리는 앞의 소리는 담지 않는다', () => {
    const recorder = new WaveRecorder(createWaveform(10));
    play(recorder, 0, 0.5, 0.9);
    play(recorder, 5.01, 6, 0.1, 500);
    recorder.flush();
    const { levels } = recorder.wave;
    expect(levels.slice(0, 5)).toEqual([9000, 9000, 9000, 9000, 9000]);
    expect(levels.slice(5, 53).every((level) => level === null)).toBe(true);
    expect(levels[55]).toBe(1000);
  });

  test('영상 밖의 시간은 버린다', () => {
    const recorder = new WaveRecorder(createWaveform(1));
    recorder.add(-0.1, 0.5, 0);
    recorder.flush();
    recorder.add(1.05, 0.5, 20);
    recorder.flush();
    expect(recorder.wave.levels.every((level) => level === null)).toBe(true);
    expect(recorder.wave.levels).toHaveLength(10);
  });
});

describe('완성 판정', () => {
  test('건너뛰며 생긴 짧은 빈칸은 옆 칸으로 메우고 완성한다', () => {
    const wave = waveOf(Array.from({ length: 100 }, (_, i) => (i >= 50 && i < 55 ? null : 300)));
    completeIfHeard(wave);
    expect(wave.complete).toBe(true);
    expect(wave.levels[52]).toBe(300);
  });

  test('못 들은 곳이 1초보다 길면 대부분 들었어도 완성하지 않는다', () => {
    const wave = waveOf(Array.from({ length: 1000 }, (_, i) => (i >= 980 ? null : 300)));
    completeIfHeard(wave);
    expect(wave.complete).toBe(false);
    expect(wave.levels[990]).toBeNull();
  });

  test('소리가 전혀 없으면 완성하지 않는다', () => {
    const wave = waveOf(Array(100).fill(0));
    completeIfHeard(wave);
    expect(wave.complete).toBe(false);
  });
});

describe('막대로 그리기', () => {
  test('막대 개수에 맞춰 묶고 못 들은 곳은 비워 둔다', () => {
    const bars = toBars(waveOf([100, 300, 400, 400, null, null, null, null]), 4);
    expect(bars[1]).toBe(1);
    expect(bars[0]).toBeCloseTo(0.5 * 0.4);
    expect(bars.slice(2)).toEqual([null, null]);
  });

  test('크기가 거의 고른 곡도 큰 구간과 작은 구간이 구분된다', () => {
    const bars = toBars(waveOf([...Array.from({ length: 50 }, (_, i) => 900 + i / 10), ...Array.from({ length: 50 }, (_, i) => 990 + i / 10)]), 100) as number[];
    const mean = (list: number[]) => list.reduce((sum, bar) => sum + bar, 0) / list.length;
    expect(mean(bars.slice(50)) - mean(bars.slice(0, 50))).toBeGreaterThan(0.25);
  });

  test('튀는 소리 하나 때문에 나머지가 낮아지지 않는다', () => {
    const bars = toBars(waveOf(Array.from({ length: 100 }, (_, i) => (i === 3 ? 9000 : 500 + i))), 100) as number[];
    expect(bars[3]).toBe(1);
    expect(bars[99]).toBeGreaterThan(0.95);
  });

  test('소리가 없거나 막대 하나만 있어도 숫자로 나온다', () => {
    expect(toBars(waveOf([0, 0]), 2)).toEqual([0, 0]);
    expect(toBars(waveOf([500, null]), 2)).toEqual([1, null]);
  });
});

test('전체 막대에서 한 영역만 잘라 묶고 못 들은 곳은 비운다', () => {
  const bars = [0, 0, 0.2, 0.4, 0.6, 1, null, null];
  expect(sliceBars(bars, 0.25, 0.75, 2)).toEqual([expect.closeTo(0.3), expect.closeTo(0.8)]);
  expect(sliceBars(bars, 0.5, 1, 2)).toEqual([expect.closeTo(0.8), null]);
  // 막대보다 잘게 나눠도 빈칸이 생기지 않는다.
  expect(sliceBars(bars, 0.25, 0.5, 4)).toEqual([0.2, 0.2, 0.4, 0.4]);
});
