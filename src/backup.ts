import { BOOKMARKS_KEY, loadBookmarks, saveBookmarks } from './bookmarks';
import { VIDEO_PREFIX, WAVEFORM_PREFIX, loadRecord, loadWaveform, saveRecord, saveWaveform } from './storage';
import type { Waveform } from './waveform';
import { isVideoId } from './youtube-url';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const APP = 'gear-gap';
const VERSION = 1;

export interface Merged {
  /** 새로 더한 북마크 수 */
  added: number;
  /** 파일 쪽으로 바꾼 북마크 수 */
  replaced: number;
  /** 불러오기 전으로 되돌린다. */
  undo(): void;
}

const isPractice = (key: string) => key === BOOKMARKS_KEY || key.startsWith(VIDEO_PREFIX) || key.startsWith(WAVEFORM_PREFIX);

/** 북마크와 모든 곡의 마커, 속도, 파형을 담는다. 음량과 목록 보기 방식은 PC마다 달라도 되므로 뺀다. */
export function exportBackup(store: Store): string {
  const entries: Record<string, unknown> = {};
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key === null || !isPractice(key)) continue;
    try {
      entries[key] = JSON.parse(store.getItem(key) ?? 'null');
    } catch {
      // 깨진 기록은 옮기지 않는다.
    }
  }
  return JSON.stringify({ app: APP, version: VERSION, entries });
}

function parseEntries(text: string): Map<string, unknown> | null {
  try {
    const data = JSON.parse(text) as { app?: unknown; version?: unknown; entries?: unknown } | null;
    if (data?.app !== APP || data.version !== VERSION || typeof data.entries !== 'object' || data.entries === null) return null;
    return new Map(Object.entries(data.entries).filter(([, value]) => typeof value === 'object' && value !== null));
  } catch {
    return null;
  }
}

const heard = (wave: Waveform) => (wave.complete ? 1 : wave.levels.filter((level) => level !== null).length / wave.levels.length);

/**
 * 폴더를 겹쳐 붙여넣듯이 합친다. 같은 곡은 파일 쪽으로 바꾸고, 이 PC에만 있는 곡은 그대로 둔다.
 * 파형은 같은 곡에서 나온 것이라 더 많이 채운 쪽을 남긴다.
 * Gear Gap 파일이 아니면 'invalid', 저장하지 못하면 아무것도 바꾸지 않고 'failed'를 돌려준다.
 */
export function importBackup(store: Store, text: string): Merged | 'invalid' | 'failed' {
  const entries = parseEntries(text);
  if (!entries) return 'invalid';
  const file = {
    getItem: (key: string) => (entries.has(key) ? JSON.stringify(entries.get(key)) : null),
    setItem: () => {},
  };
  const before = new Map<string, string | null>();
  const undo = () => {
    // 새로 넣은 것부터 지워야 되돌릴 자리가 난다.
    for (const [key, value] of before) if (value === null) store.removeItem(key);
    for (const [key, value] of before) if (value !== null) store.setItem(key, value);
  };

  try {
    const keep = (key: string) => before.set(key, store.getItem(key));
    const check = (saved: boolean) => {
      if (!saved) throw new Error('저장하지 못했다');
    };

    for (const key of entries.keys()) {
      const prefix = [VIDEO_PREFIX, WAVEFORM_PREFIX].find((start) => key.startsWith(start));
      const videoId = prefix && key.slice(prefix.length);
      if (!videoId || !isVideoId(videoId)) continue;
      if (prefix === VIDEO_PREFIX) {
        keep(key);
        check(saveRecord(store, videoId, loadRecord(file, videoId)));
        continue;
      }
      const wave = loadWaveform(file, videoId);
      const mine = loadWaveform(store, videoId);
      if (!wave || (mine && heard(mine) > heard(wave))) continue;
      keep(key);
      check(saveWaveform(store, videoId, wave));
    }

    const mine = loadBookmarks(store);
    const incoming = new Map(loadBookmarks(file).map((bookmark) => [bookmark.videoId, bookmark]));
    const added = [...incoming.values()].filter(({ videoId }) => !mine.some((bookmark) => bookmark.videoId === videoId));
    const kept = mine.map((bookmark) => {
      const title = incoming.get(bookmark.videoId)?.title;
      return title ? { ...bookmark, title } : bookmark;
    });
    if (incoming.size > 0) {
      keep(BOOKMARKS_KEY);
      check(saveBookmarks(store, [...kept, ...added]));
    }
    return { added: added.length, replaced: incoming.size - added.length, undo };
  } catch {
    try {
      undo();
    } catch {
      // 저장소가 막혀 있으면 바뀐 것도 없다.
    }
    return 'failed';
  }
}
