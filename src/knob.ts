export interface KnobRange {
  min: number;
  max: number;
  step: number;
}

/** 이만큼(px) 끌면 처음부터 끝까지 돈다. */
const DRAG_LENGTH = 160;
/** 휠을 이만큼(px) 굴릴 때마다 한 칸 움직인다. 터치패드는 작은 값을 여러 번 보낸다. */
const WHEEL_STEP = 40;
const WHEEL_LINE = 40;

const snap = (value: number, { min, max, step }: KnobRange) => Math.min(max, Math.max(min, Math.round(value / step) * step));

/** 손잡이를 잡은 뒤 위로 up(px)만큼 끌었을 때의 값 */
export function draggedValue(start: number, up: number, range: KnobRange): number {
  return snap(start + (up / DRAG_LENGTH) * (range.max - range.min), range);
}

/** 키보드로 움직인 값. 손잡이가 쓰지 않는 키면 null이다. */
export function keyedValue(value: number, key: string, range: KnobRange): number | null {
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return snap(value + range.step, range);
    case 'ArrowDown':
    case 'ArrowLeft':
      return snap(value - range.step, range);
    case 'Home':
      return range.min;
    case 'End':
      return range.max;
    default:
      return null;
  }
}

/** 앰프 손잡이. 위아래로 끌기, 휠, 방향키로 돌린다. */
export function bindKnob(element: HTMLElement, range: KnobRange, value: () => number, change: (next: number) => void, signal: AbortSignal) {
  let grabbed: { y: number; value: number } | null = null;
  let wheeled = 0;
  const set = (next: number) => {
    if (next !== value() && element.getAttribute('aria-disabled') !== 'true') change(next);
  };

  element.setAttribute('aria-valuemin', String(range.min));
  element.setAttribute('aria-valuemax', String(range.max));
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    element.setPointerCapture(event.pointerId);
    grabbed = { y: event.clientY, value: value() };
  }, { signal });
  element.addEventListener('pointermove', (event) => {
    if (grabbed) set(draggedValue(grabbed.value, grabbed.y - event.clientY, range));
  }, { signal });
  element.addEventListener('lostpointercapture', () => {
    grabbed = null;
    // 초점이 남으면 방향키가 5초 이동 대신 손잡이를 돌린다.
    element.blur();
  }, { signal });
  element.addEventListener('wheel', (event) => {
    event.preventDefault();
    wheeled -= event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * WHEEL_LINE;
    const steps = Math.trunc(wheeled / WHEEL_STEP);
    if (steps === 0) return;
    // 마우스 휠 한 칸은 100px 안팎이라 한 번에 한 칸만 움직인다.
    wheeled = 0;
    set(snap(value() + Math.sign(steps) * range.step, range));
  }, { signal, passive: false });
  element.addEventListener('keydown', (event) => {
    const next = event.ctrlKey || event.metaKey || event.altKey ? null : keyedValue(value(), event.key, range);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    set(next);
  }, { signal });
}

export function renderKnob(element: HTMLElement, value: number, range: KnobRange) {
  element.style.setProperty('--turn', String((value - range.min) / (range.max - range.min)));
  element.setAttribute('aria-valuenow', String(value));
  element.setAttribute('aria-valuetext', `${value}%`);
}
