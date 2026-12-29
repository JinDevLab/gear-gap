/**
 * 시작·끝 글자의 왼쪽 위치(px)를 정한다.
 * 기본은 구간 바깥쪽으로 펼치고, 화면 가장자리에서 잘리거나 서로 겹치면 밀어낸다.
 */
export function layoutTags(options: {
  startX: number;
  endX: number;
  startWidth: number;
  endWidth: number;
  min: number;
  max: number;
  gap: number;
}): { start: number; end: number } {
  const { startX, endX, startWidth, endWidth, min, max, gap } = options;
  let start = Math.max(startX - startWidth, min);
  const end = Math.min(Math.max(endX, start + startWidth + gap), max - endWidth);
  start = Math.min(start, end - gap - startWidth);
  return { start, end };
}
