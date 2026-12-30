import { MAX_RATE, MIN_RATE } from './rate';
import { markersFromSections, type Marker } from './marker';
import type { Waveform } from './waveform';

/** 영상 하나의 연습 설정 */
export interface VideoRecord {
  /** 시간 순서 */
  markers: Marker[];
  /** 고른 영역의 시작 마커 */
  currentId: string | null;
  loop: boolean;
  /** 곡 전체에 쓰는 속도 */
  rate: number;
}

export interface Volume {
  /** 0~100 */
  level: number;
  muted: boolean;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const VOLUME_KEY = 'gear-gap:volume';
/** 소리를 재는 방식이 바뀌면 올린다. 예전 방식으로 잰 파형은 섞어 쓸 수 없어 버린다. */
const WAVEFORM_VERSION = 2;
export const WAVEFORM_PREFIX = 'gear-gap:waveform:';
export const VIDEO_PREFIX = 'gear-gap:video:';
const waveformKey = (videoId: string) => WAVEFORM_PREFIX + videoId;
const videoKey = (videoId: string) => VIDEO_PREFIX + videoId;

function read(store: Store, key: string): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(store.getItem(key) ?? 'null');
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 저장 공간이 막혔거나 가득 차면 false를 돌려준다. */
function write(store: Store, key: string, value: unknown): boolean {
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const isRate = (value: unknown): value is number => typeof value === 'number' && value >= MIN_RATE && value <= MAX_RATE;

function isMarker(value: unknown): value is Marker {
  if (typeof value !== 'object' || value === null) return false;
  const { id, time, name } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string' && typeof time === 'number' && time >= 0;
}

interface OldSection {
  id: string;
  name: string;
  start: number;
  end: number;
}

function isOldSection(value: unknown): value is OldSection {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, start, end } = value as Record<string, unknown>;
  return (
    typeof id === 'string' && typeof name === 'string' && typeof start === 'number' && typeof end === 'number' && start >= 0 && end > start
  );
}

export function loadRecord(store: Store, videoId: string): VideoRecord {
  const { markers, sections, currentId, loop, rate } = read(store, videoKey(videoId));
  const valid = Array.isArray(markers)
    ? markers
        .filter(isMarker)
        // 영역마다 속도를 두던 때의 rate는 버린다.
        .map(({ id, time, name }) => ({ id, time, name }))
        .sort((a, b) => a.time - b.time)
    : markersFromSections(Array.isArray(sections) ? sections.filter(isOldSection) : []);
  return {
    markers: valid,
    currentId: valid.find((marker) => marker.id === currentId)?.id ?? null,
    loop: loop !== false,
    rate: isRate(rate) ? rate : 1,
  };
}

export const saveRecord = (store: Store, videoId: string, record: VideoRecord) => write(store, videoKey(videoId), record);

export function loadWaveform(store: Store, videoId: string): Waveform | null {
  const { version, duration, levels, complete } = read(store, waveformKey(videoId));
  if (version !== WAVEFORM_VERSION) return null;
  if (typeof duration !== 'number' || !(duration > 0) || !Array.isArray(levels) || levels.length === 0) return null;
  if (!levels.every((level) => level === null || (typeof level === 'number' && level >= 0))) return null;
  return { duration, levels, complete: complete === true };
}

export const saveWaveform = (store: Store, videoId: string, wave: Waveform) => write(store, waveformKey(videoId), { version: WAVEFORM_VERSION, ...wave });

export function loadVolume(store: Store): Volume {
  const { level, muted } = read(store, VOLUME_KEY);
  const valid = typeof level === 'number' && level >= 0 && level <= 100;
  return { level: valid ? level : 100, muted: muted === true };
}

export const saveVolume = (store: Store, volume: Volume) => write(store, VOLUME_KEY, volume);

/** 브라우저가 저장소를 막으면 접근만 해도 오류가 나므로, 항상 실패하는 저장소로 바꿔 화면에서 알린다. */
export function safeLocalStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> {
  try {
    return window.localStorage;
  } catch {
    const blocked = () => {
      throw new Error('저장소를 쓸 수 없다');
    };
    return { getItem: blocked, setItem: blocked, removeItem: blocked, key: () => null, length: 0 };
  }
}
