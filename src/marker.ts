export interface Marker {
  id: string;
  /** 초 단위 */
  time: number;
  /** 이 마커에서 시작하는 영역의 이름 */
  name: string;
}

/** 이웃한 두 마커 사이. id는 시작 마커의 id다. */
export interface Region {
  id: string;
  /** 시작 마커의 번호. 2면 "2~3" 영역이다. */
  number: number;
  name: string;
  start: number;
  end: number;
}

/** 마커끼리 이보다 가까워지지 않는다. */
export const MIN_GAP = 0.5;
const CURSOR_SLACK = 0.1;

const tenth = (seconds: number) => Math.round(seconds * 10) / 10;

/** 시간 순서에 맞게 넣는다. 다른 마커와 너무 가까우면 null이다. */
export function addMarker(markers: readonly Marker[], added: Marker): Marker[] | null {
  const marker = { ...added, time: Math.max(0, tenth(added.time)) };
  if (markers.some(({ time }) => Math.abs(time - marker.time) < MIN_GAP - 1e-6)) return null;
  return [...markers, marker].sort((a, b) => a.time - b.time);
}

/** 번호가 뒤바뀌지 않게 양옆 마커 사이에서만 옮긴다. */
export function moveMarker(markers: readonly Marker[], id: string, to: number, duration: number): Marker[] {
  const index = markers.findIndex((marker) => marker.id === id);
  const min = index > 0 ? markers[index - 1]!.time + MIN_GAP : 0;
  const max = index < markers.length - 1 ? markers[index + 1]!.time - MIN_GAP : duration;
  return markers.map((marker) => (marker.id === id ? { ...marker, time: Math.max(min, Math.min(max, tenth(to))) } : marker));
}

export function regionsOf(markers: readonly Marker[]): Region[] {
  return markers.slice(0, -1).map(({ id, name, time }, index) => ({
    id,
    number: index + 1,
    name,
    start: time,
    end: markers[index + 1]!.time,
  }));
}

export function regionAt(markers: readonly Marker[], time: number): Region | null {
  return regionsOf(markers).find(({ start, end }) => time >= start && time < end) ?? null;
}

/** 커서가 있는 영역. 마커로 이동하면 플레이어가 조금 앞선 시간을 알려줄 수 있어 그만큼은 다음 영역으로 본다. */
export function regionAtCursor(markers: readonly Marker[], time: number): Region | null {
  return regionAt(markers, time + CURSOR_SLACK);
}

/** 다음 마커 */
export function markerAfter(markers: readonly Marker[], time: number): Marker | null {
  return markers.find((marker) => marker.time > time + 0.05) ?? null;
}

/** 이전 마커. 방금 지난 마커(margin초 이내)는 건너뛴다. 안 그러면 재생 중에 같은 마커로만 돌아간다. */
export function markerBefore(markers: readonly Marker[], time: number, margin: number): Marker | null {
  return markers.findLast((marker) => marker.time <= time - margin && marker.time < time) ?? null;
}

/**
 * 재생이 흘러가다 끝점을 지났는지 본다. 사용자가 끝점 뒤로 건너뛴 것은 반복으로 치지 않는다.
 * 백그라운드 탭은 확인 간격이 1초 이상으로 벌어지므로, 실제로 흐른 시간만큼은 자연스러운 재생으로 본다.
 */
export function crossedEnd(sample: { previous: number; current: number; end: number; elapsed: number; rate: number }): boolean {
  const { previous, current, end, elapsed, rate } = sample;
  return previous < end && current >= end && current - previous <= elapsed * rate + 1;
}

/** 예전 구간 방식의 기록을 마커로 바꾼다. 구간의 시작과 끝이 각각 마커가 된다. */
export function markersFromSections(sections: readonly { id: string; name: string; start: number; end: number }[]): Marker[] {
  const starts = sections.map(({ id, name, start }) => ({ id, name, time: start }));
  const ends = sections.map(({ id, end }) => ({ id: `${id}-end`, name: '', time: end }));
  // 시작을 먼저 넣어서, 앞 구간의 끝과 겹치면 이름이 있는 시작 쪽을 남긴다.
  return [...starts, ...ends].reduce<Marker[]>((markers, marker) => addMarker(markers, marker) ?? markers, []);
}
