/** [숫자를 적는 간격, 작은 눈금 간격] 초 */
const STEPS = [[5, 1], [10, 2], [30, 5], [60, 10], [120, 30], [300, 60], [600, 120], [1800, 300], [3600, 600]] as const;
const LABEL_SPACE = 64;

export interface Tick {
  time: number;
  labeled: boolean;
}

/** 막대 너비에 맞춰 숫자가 겹치지 않는 가장 촘촘한 눈금을 고른다. 처음과 끝은 따로 적으므로 뺀다. */
export function ticksFor(duration: number, width: number): Tick[] {
  if (!(duration > 0) || !(width > 0)) return [];
  const [major, minor] = STEPS.find(([step]) => (step / duration) * width >= LABEL_SPACE) ?? STEPS.at(-1)!;
  const ticks: Tick[] = [];
  for (let time = minor; time < duration; time += minor) {
    const roomAtEnd = ((duration - time) / duration) * width >= LABEL_SPACE;
    ticks.push({ time, labeled: time % major === 0 && roomAtEnd });
  }
  return ticks;
}
