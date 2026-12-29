import { isVideoId } from './youtube-url';

export interface Bookmark {
  videoId: string;
  /** 비어 있으면 유튜브 제목을 아직 모르는 상태다. */
  title: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const BOOKMARKS_KEY = 'gear-gap:bookmarks';

export function loadBookmarks(store: Store): Bookmark[] {
  try {
    const data: unknown = JSON.parse(store.getItem(BOOKMARKS_KEY) ?? '[]');
    if (!Array.isArray(data)) return [];
    return data
      .filter((item): item is Bookmark => isVideoId(item?.videoId) && typeof item.title === 'string')
      .map(({ videoId, title }) => ({ videoId, title }));
  } catch {
    return [];
  }
}

export function saveBookmarks(store: Store, bookmarks: readonly Bookmark[]): boolean {
  try {
    store.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    return true;
  } catch {
    return false;
  }
}

/** 이미 있는 영상이면 고친 제목을 지키려고 그대로 둔다. */
export function addBookmark(bookmarks: readonly Bookmark[], added: Bookmark, index = bookmarks.length): Bookmark[] {
  if (bookmarks.some(({ videoId }) => videoId === added.videoId)) return [...bookmarks];
  return [...bookmarks.slice(0, index), added, ...bookmarks.slice(index)];
}

export function renameBookmark(bookmarks: readonly Bookmark[], videoId: string, title: string): Bookmark[] {
  const name = title.trim();
  return bookmarks.map((bookmark) => (bookmark.videoId === videoId && name ? { ...bookmark, title: name } : bookmark));
}

export function removeBookmark(bookmarks: readonly Bookmark[], videoId: string): Bookmark[] {
  return bookmarks.filter((bookmark) => bookmark.videoId !== videoId);
}
