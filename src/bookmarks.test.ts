import { expect, test } from 'vitest';
import { BOOKMARKS_KEY, addBookmark, loadBookmarks, removeBookmark, renameBookmark, saveBookmarks } from './bookmarks';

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
