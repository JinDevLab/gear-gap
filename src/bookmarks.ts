import { isVideoId } from './youtube-url';

export interface Bookmark {
  videoId: string;
  /** 비어 있으면 유튜브 제목을 아직 모르는 상태다. */
  title: string;
}

/** 휴지통에 든 북마크 */
export interface Trashed extends Bookmark {
  /** 지우기 전 자리 */
  index: number;
}

export type BookmarkSort = 'added' | 'title';

/** 왼쪽 목록을 보는 방식 */
export interface BookmarkView {
  sort: BookmarkSort;
  /** 썸네일을 접고 제목만 본다. */
  folded: boolean;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const BOOKMARKS_KEY = 'gear-gap:bookmarks';
export const BOOKMARK_VIEW_KEY = 'gear-gap:bookmark-view';
export const TRASH_KEY = 'gear-gap:trash';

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

/** 나중에 지운 것이 앞에 온다. 다시 저장했거나 파일에서 불러온 곡은 휴지통에 없는 것으로 본다. */
export function loadTrash(store: Store): Trashed[] {
  try {
    const data: unknown = JSON.parse(store.getItem(TRASH_KEY) ?? '[]');
    if (!Array.isArray(data)) return [];
    const saved = new Set(loadBookmarks(store).map(({ videoId }) => videoId));
    return data
      .filter((item): item is Trashed => isVideoId(item?.videoId) && typeof item.title === 'string' && Number.isInteger(item.index) && item.index >= 0)
      .filter(({ videoId }) => !saved.has(videoId))
      .map(({ videoId, title, index }) => ({ videoId, title, index }));
  } catch {
    return [];
  }
}

export function saveTrash(store: Store, trash: readonly Trashed[]): boolean {
  try {
    store.setItem(TRASH_KEY, JSON.stringify(trash));
    return true;
  } catch {
    return false;
  }
}

export function loadBookmarkView(store: Store): BookmarkView {
  try {
    const data = JSON.parse(store.getItem(BOOKMARK_VIEW_KEY) ?? 'null') as Partial<BookmarkView> | null;
    return { sort: data?.sort === 'title' ? 'title' : 'added', folded: data?.folded === true };
  } catch {
    return { sort: 'added', folded: false };
  }
}

/** 보는 방식은 저장하지 못해도 지금 화면에서는 그대로 쓸 수 있어 알리지 않는다. */
export function saveBookmarkView(store: Store, view: BookmarkView) {
  try {
    store.setItem(BOOKMARK_VIEW_KEY, JSON.stringify(view));
  } catch {
    // 다음에 열면 처음 상태로 돌아간다.
  }
}

const byTitle = new Intl.Collator('ko', { numeric: true });

/** 저장한 순서는 바꾸지 않고 보여줄 순서만 만든다. 제목은 괄호까지 보이는 그대로 비교한다. */
export function sortBookmarks(bookmarks: readonly Bookmark[], sort: BookmarkSort): Bookmark[] {
  return sort === 'title' ? [...bookmarks].sort((a, b) => byTitle.compare(a.title, b.title)) : [...bookmarks];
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
