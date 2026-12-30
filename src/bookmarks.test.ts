import { expect, test } from 'vitest';
import {
  BOOKMARKS_KEY,
  BOOKMARK_VIEW_KEY,
  TRASH_KEY,
  addBookmark,
  loadBookmarkView,
  loadBookmarks,
  loadTrash,
  removeBookmark,
  renameBookmark,
  saveBookmarkView,
  saveBookmarks,
  saveTrash,
  sortBookmarks,
} from './bookmarks';

const a = { videoId: 'M7lc1UVf-VE', title: '첫 곡' };
const b = { videoId: 'aqz-KE-bpKQ', title: '둘째 곡' };

function fakeStore() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
}

test('저장한 순서와 고친 제목을 되살린다', () => {
  const store = fakeStore();
  expect(loadBookmarks(store)).toEqual([]);
  saveBookmarks(store, renameBookmark(addBookmark([a], b), b.videoId, '  밴드 합주곡  '));
  expect(loadBookmarks(store)).toEqual([a, { ...b, title: '밴드 합주곡' }]);
});

test('같은 영상을 다시 저장해도 고친 제목이 바뀌지 않는다', () => {
  expect(addBookmark([a], { ...a, title: '유튜브 원래 제목' })).toEqual([a]);
});

test('빈 제목으로는 바뀌지 않는다', () => {
  expect(renameBookmark([a], a.videoId, '   ')).toEqual([a]);
});

test('지운 북마크를 원래 자리로 되돌릴 수 있다', () => {
  const rest = removeBookmark([a, b], a.videoId);
  expect(rest).toEqual([b]);
  expect(addBookmark(rest, a, 0)).toEqual([a, b]);
});

test('깨진 기록은 건너뛴다', () => {
  const store = fakeStore();
  store.setItem(BOOKMARKS_KEY, JSON.stringify([a, null, { videoId: 'x', title: 'y' }, { videoId: b.videoId }]));
  expect(loadBookmarks(store)).toEqual([a]);
  store.setItem(BOOKMARKS_KEY, '{깨짐');
  expect(loadBookmarks(store)).toEqual([]);
});

test('제목순은 보이는 제목 그대로 비교하고 저장한 순서는 바꾸지 않는다', () => {
  const saved = ['힘 내!', 'Hotel California', '연습곡 10', '【TAB】가나다', '연습곡 2', '꽃에 망령'].map((title, index) => ({ videoId: String(index), title }));
  const before = [...saved];
  expect(sortBookmarks(saved, 'title').map(({ title }) => title)).toEqual(['【TAB】가나다', '꽃에 망령', '연습곡 2', '연습곡 10', '힘 내!', 'Hotel California']);
  expect(sortBookmarks(saved, 'added')).toEqual(before);
  expect(saved).toEqual(before);
});

test('보는 방식을 되살리고, 깨졌으면 처음 상태로 연다', () => {
  const store = fakeStore();
  expect(loadBookmarkView(store)).toEqual({ sort: 'added', folded: false });
  saveBookmarkView(store, { sort: 'title', folded: true });
  expect(loadBookmarkView(store)).toEqual({ sort: 'title', folded: true });
  store.setItem(BOOKMARK_VIEW_KEY, '{깨짐');
  expect(loadBookmarkView(store)).toEqual({ sort: 'added', folded: false });
});

test('휴지통을 되살리고, 다시 북마크한 곡과 깨진 기록은 뺀다', () => {
  const store = fakeStore();
  expect(loadTrash(store)).toEqual([]);
  saveTrash(store, [{ ...a, index: 1 }, { ...b, index: 0 }]);
  expect(loadTrash(store)).toEqual([{ ...a, index: 1 }, { ...b, index: 0 }]);
  saveBookmarks(store, [b]);
  expect(loadTrash(store)).toEqual([{ ...a, index: 1 }]);
  store.setItem(TRASH_KEY, JSON.stringify([a, { ...a, index: -1 }, null]));
  expect(loadTrash(store)).toEqual([]);
});
