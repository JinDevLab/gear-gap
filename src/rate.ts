export const MIN_RATE = 0.25;
export const MAX_RATE = 2;
const STEP = 5;

/** 속도를 5% 단위로 한 칸 옮긴다. 단위에 안 맞는 값에서 시작하면 가장 가까운 다음 칸으로 간다. */
export function stepRate(rate: number, direction: 1 | -1): number {
  const steps = Math.round(rate * 1000) / 10 / STEP;
  const next = direction > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  return Math.min(Math.max((next * STEP) / 100, MIN_RATE), MAX_RATE);
}

export const formatRate = (rate: number) => `${Math.round(rate * 100)}%`;
