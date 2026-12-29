/** 영상 하나의 소리 크기. 영상을 같은 길이의 칸으로 나눠 칸마다 가장 큰 값을 담는다. */
export interface Waveform {
  duration: number;
  /** 0~1000. 아직 못 읽은 칸은 null이다. */
  levels: (number | null)[];
  complete: boolean;
  /** 사용자가 그만뒀거나 실패해서 다시 자동으로 시작하지 않는다. */
  skipped: boolean;
}

const MAX_COLUMNS = 1000;
const SHORTEST_COLUMN = 0.1;
/** 이보다 많이 읽었으면 남은 빈칸은 옆 칸으로 채우고 완성으로 본다. */
const ENOUGH = 0.95;

export function createWaveform(duration: number): Waveform {
  const columns = Math.min(MAX_COLUMNS, Math.max(1, Math.ceil(duration / SHORTEST_COLUMN)));
  return { duration, levels: Array<null>(columns).fill(null), complete: false, skipped: false };
}

/** rms는 0~1 사이의 소리 크기다. */
export function recordLevel(wave: Waveform, time: number, rms: number): void {
  const column = Math.floor((time / wave.duration) * wave.levels.length);
  if (column < 0 || column >= wave.levels.length) return;
  wave.levels[column] = Math.max(wave.levels[column] ?? 0, Math.min(1000, Math.round(rms * 1000)));
}

/** 이어서 읽을 위치(초) */
export function firstGap(wave: Waveform): number {
  const column = wave.levels.indexOf(null);
  return column < 0 ? wave.duration : (column / wave.levels.length) * wave.duration;
}

export function coverage(wave: Waveform): number {
  return wave.levels.filter((level) => level !== null).length / wave.levels.length;
}

/** 끝까지 재생한 뒤에 부른다. 소리가 전혀 없으면 잘못 읽은 것이므로 완성으로 치지 않는다. */
export function finishWaveform(wave: Waveform): void {
  if (coverage(wave) < ENOUGH || !wave.levels.some((level) => level)) return;
  let last = wave.levels.find((level) => level !== null) ?? 0;
  wave.levels = wave.levels.map((level) => (last = level ?? last));
  wave.complete = true;
}

/** 막대 개수에 맞춰 묶고 가장 큰 소리가 1이 되게 맞춘다. */
export function toBars(wave: Waveform, count: number): (number | null)[] {
  const { levels } = wave;
  const loudest = Math.max(1, ...levels.map((level) => level ?? 0));
  return Array.from({ length: count }, (_, bar) => {
    const from = Math.floor((bar / count) * levels.length);
    const to = Math.max(from + 1, Math.floor(((bar + 1) / count) * levels.length));
    const known = levels.slice(from, to).filter((level) => level !== null);
    return known.length ? Math.max(...known) / loudest : null;
  });
}
