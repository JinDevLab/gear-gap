export interface Section {
  id: string;
  name: string;
  /** 초 단위 */
  start: number;
  end: number;
  rate: number;
}

type Range = Pick<Section, 'start' | 'end'>;

export const MIN_LENGTH = 0.5;
const NEW_SECTION_LENGTH = 10;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
const tenth = (seconds: number) => Math.round(seconds * 10) / 10;

/** 손잡이로 시작점을 옮긴다. 끝점을 넘지 못한다. */
export function moveStart({ end }: Range, time: number): Range {
  return { start: clamp(tenth(time), 0, end - MIN_LENGTH), end };
}

/** 손잡이로 끝점을 옮긴다. 시작점을 넘지 못한다. */
export function moveEnd({ start }: Range, time: number, duration: number): Range {
  return { start, end: clamp(tenth(time), start + MIN_LENGTH, duration) };
}

/** 지금 위치를 시작점으로 찍는다. 끝점보다 뒤라면 새 구간을 잡는 것으로 보고 끝점을 영상 끝으로 미룬다. */
export function markStart(range: Range | null, time: number, duration: number): Range {
  const end = range && time <= range.end - MIN_LENGTH ? range.end : duration;
  return moveStart({ start: 0, end }, time);
}

/** 지금 위치를 끝점으로 찍는다. 시작점보다 앞이라면 시작점을 영상 처음으로 돌린다. */
export function markEnd(range: Range | null, time: number, duration: number): Range {
  const start = range && time >= range.start + MIN_LENGTH ? range.start : 0;
  return moveEnd({ start, end: duration }, time, duration);
}

/** 새 구간은 지금 위치부터 10초로 시작한다. */
export function rangeFrom(time: number, duration: number): Range {
  const { start } = moveStart({ start: 0, end: duration }, time);
  return moveEnd({ start, end: duration }, start + NEW_SECTION_LENGTH, duration);
}

export function nextName(sections: readonly Pick<Section, 'name'>[]): string {
  const names = new Set(sections.map((section) => section.name));
  let number = 1;
  while (names.has(`구간 ${number}`)) number += 1;
  return `구간 ${number}`;
}

/**
 * 재생이 흘러가다 끝점을 지났는지 본다. 사용자가 끝점 뒤로 건너뛴 것은 반복으로 치지 않는다.
 * 백그라운드 탭은 확인 간격이 1초 이상으로 벌어지므로, 실제로 흐른 시간만큼은 자연스러운 재생으로 본다.
 */
export function crossedEnd(sample: { previous: number; current: number; end: number; elapsed: number; rate: number }): boolean {
  const { previous, current, end, elapsed, rate } = sample;
  return previous < end && current >= end && current - previous <= elapsed * rate + 1;
}
