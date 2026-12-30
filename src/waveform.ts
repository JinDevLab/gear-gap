/** 영상 하나의 소리 크기. 영상을 같은 길이의 칸으로 나눠 칸마다 평균을 담는다. */
export interface Waveform {
  duration: number;
  /** 0~10000. 아직 못 들은 칸은 null이다. */
  levels: (number | null)[];
  complete: boolean;
}

const MAX_COLUMNS = 1000;
const SHORTEST_COLUMN = 0.1;
/** 이어진 빈칸이 이 시간(초)보다 길면 아직 못 들은 곳으로 본다. */
const SMALL_GAP = 1;
/** 재생 위치가 한 번에 이보다 많이(초) 움직였으면 건너뛴 것으로 본다. */
const JUMP = 1;
/** 건너뛴 뒤 이 시간(ms) 동안은 앞의 소리가 섞여 읽힌다. */
const SETTLE = 300;
/** 막대 높이에서 곡 안의 크기 순위가 차지하는 몫. 크기가 고른 곡도 구간이 구분되게 한다. */
const RANK_SHARE = 0.6;
/** 이 순위 위의 막대는 모두 끝까지 채운다. 튀는 소리 하나 때문에 나머지가 낮아지지 않게 한다. */
const FULL_FROM = 0.98;

export function createWaveform(duration: number): Waveform {
  const columns = Math.min(MAX_COLUMNS, Math.max(1, Math.ceil(duration / SHORTEST_COLUMN)));
  return { duration, levels: Array<null>(columns).fill(null), complete: false };
}

/** 재생되는 소리를 시간에 맞는 칸에 담는다. 한 번 채운 칸은 바꾸지 않되, 탭을 음소거한 채 들었을 수 있는 0은 다시 채운다. */
export class WaveRecorder {
  private column = -1;
  private sum = 0;
  private count = 0;
  private lastTime: number | null = null;
  private quietUntil = 0;

  constructor(readonly wave: Waveform) {}

  /** time은 소리가 난 영상 위치(초), level은 0~1 사이의 크기, now는 지금 시각(ms)이다. */
  add(time: number, level: number, now: number): void {
    const jumped = this.lastTime !== null && (time < this.lastTime - 0.1 || time > this.lastTime + JUMP);
    this.lastTime = time;
    if (jumped) {
      this.flush();
      this.quietUntil = now + SETTLE;
    }
    if (now < this.quietUntil) return;
    const column = Math.floor((time / this.wave.duration) * this.wave.levels.length);
    if (column !== this.column) this.flush();
    this.column = column;
    this.sum += level;
    this.count += 1;
  }

  /** 읽던 칸을 마무리한다. 재생이 멈추거나 끝났을 때도 부른다. */
  flush(): void {
    const { levels } = this.wave;
    if (this.count > 0 && !levels[this.column] && this.column in levels) {
      levels[this.column] = Math.min(10000, Math.round((this.sum / this.count) * 10000));
    }
    this.column = -1;
    this.sum = 0;
    this.count = 0;
  }
}

/** 못 들은 곳이 없으면 완성한다. 소리가 전혀 없으면 잘못 읽은 것이므로 완성으로 치지 않는다. */
export function completeIfHeard(wave: Waveform): void {
  const { levels, duration } = wave;
  if (!levels.some((level) => level)) return;
  let gap = 0;
  for (const level of levels) {
    gap = level === null ? gap + 1 : 0;
    if ((gap / levels.length) * duration > SMALL_GAP) return;
  }
  let last = levels.find((level) => level !== null) ?? 0;
  wave.levels = levels.map((level) => (last = level ?? last));
  wave.complete = true;
}

/** 전체 막대에서 from~to(0~1) 부분만 count개로 다시 묶는다. 못 들은 곳은 null이다. */
export function sliceBars(bars: readonly (number | null)[], from: number, to: number, count: number): (number | null)[] {
  return Array.from({ length: count }, (_, index) => {
    const at = (share: number) => Math.floor((from + (to - from) * share) * bars.length);
    const first = at(index / count);
    const known = bars.slice(first, Math.max(first + 1, at((index + 1) / count))).filter((bar) => bar !== null);
    return known.length ? known.reduce((sum, bar) => sum + bar, 0) / known.length : null;
  });
}

/** 막대 개수에 맞춰 묶은 높이(0~1) */
export function toBars(wave: Waveform, count: number): (number | null)[] {
  const { levels } = wave;
  const means = Array.from({ length: count }, (_, bar) => {
    const from = Math.floor((bar / count) * levels.length);
    const to = Math.max(from + 1, Math.floor(((bar + 1) / count) * levels.length));
    const known = levels.slice(from, to).filter((level) => level !== null);
    return known.length ? known.reduce((sum, level) => sum + level, 0) / known.length : null;
  });
  const sorted = means.filter((mean) => mean !== null).sort((a, b) => a - b);
  const loudest = sorted[Math.ceil((sorted.length - 1) * FULL_FROM)] || sorted.at(-1) || 1;
  const ranks = new Map<number, number>();
  sorted.forEach((mean, index) => ranks.set(mean, sorted.length > 1 ? index / (sorted.length - 1) : 1));
  return means.map((mean) => (mean === null ? null : Math.min(1, mean / loudest) * (1 - RANK_SHARE + RANK_SHARE * ranks.get(mean)!)));
}
