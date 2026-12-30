import { BOOKMARKS_KEY, addBookmark, loadBookmarks, removeBookmark, renameBookmark, saveBookmarks, type Bookmark } from './bookmarks';
import { safeLocalStorage } from './storage';
import { parseVideoId } from './youtube-url';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const ui = {
  panel: $('.books'),
  form: $<HTMLFormElement>('.book-add'),
  input: $<HTMLInputElement>('.book-add input'),
  error: $('.book-error'),
  list: $('.book-list'),
  empty: $('.book-empty'),
  undo: $<HTMLButtonElement>('.book-undo'),
  open: $<HTMLButtonElement>('.books-open'),
  scrim: $<HTMLButtonElement>('.scrim'),
  title: $('.title'),
  thumb: $<HTMLImageElement>('.thumb'),
  author: $('.author'),
  authorName: $('.author span'),
  save: $<HTMLButtonElement>('.save'),
  startBox: $('.start-books'),
  startList: $('.start-books ul'),
};

const ICONS = {
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  remove: 'M6 6l12 12M18 6 6 18',
};

const thumbnailOf = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

/** 북마크 목록과 연습 화면의 제목을 맡는다. 제목은 북마크에서 고친 이름을 먼저 쓴다. */
export function createBookmarkPanel(open: (videoId: string) => void) {
  const store = safeLocalStorage();
  let bookmarks = loadBookmarks(store);
  let videoId: string | null = null;
  let youtubeTitle = '';
  let author = '';
  let editing: string | null = null;
  let deleted: { bookmark: Bookmark; index: number } | null = null;

  const current = () => bookmarks.find((bookmark) => bookmark.videoId === videoId);

  /** 다른 탭에서 저장한 북마크를 덮어쓰지 않게 항상 최신 목록에서 고친다. */
  function update(change: (latest: Bookmark[]) => Bookmark[]) {
    bookmarks = change(loadBookmarks(store));
    showError(saveBookmarks(store, bookmarks) ? '' : '브라우저가 저장을 막아서 북마크를 저장하지 못했어.');
    render();
  }

  function showError(message: string) {
    ui.error.textContent = message;
    ui.error.hidden = !message;
  }

  function toggleDrawer(opened: boolean) {
    ui.panel.classList.toggle('opened', opened);
    ui.scrim.hidden = !opened;
    ui.open.setAttribute('aria-expanded', String(opened));
  }

  function startEdit(id: string) {
    editing = id;
    render();
    const input = ui.list.querySelector('input');
    input?.focus();
    input?.select();
  }

  function finishEdit(id: string, title: string | null) {
    // 목록을 다시 그리면 입력칸이 사라지면서 blur가 또 오므로 한 번만 처리한다.
    if (editing !== id) return;
    editing = null;
    if (title === null) render();
    else update((latest) => renameBookmark(latest, id, title));
  }

  function thumbnail(bookmark: Bookmark) {
    const image = document.createElement('img');
    image.src = thumbnailOf(bookmark.videoId);
    image.alt = '';
    image.loading = 'lazy';
    return image;
  }

  function linkTo(bookmark: Bookmark) {
    const link = document.createElement('a');
    link.href = `?v=${bookmark.videoId}`;
    const title = document.createElement('span');
    title.textContent = bookmark.title || '제목 불러오는 중';
    link.title = title.textContent;
    link.append(thumbnail(bookmark), title);
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      toggleDrawer(false);
      if (bookmark.videoId !== videoId) open(bookmark.videoId);
    });
    return link;
  }

  function iconButton(label: string, path: string, onClick: () => void) {
    const button = document.createElement('button');
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}" /></svg>`;
    button.addEventListener('click', onClick);
    return button;
  }

  function renderItem(bookmark: Bookmark, index: number) {
    const item = document.createElement('li');
    if (editing === bookmark.videoId) {
      const input = document.createElement('input');
      input.value = bookmark.title;
      input.maxLength = 80;
      input.setAttribute('aria-label', '북마크 이름');
      input.addEventListener('keydown', (event) => {
        if (event.isComposing) return;
        if (event.key === 'Enter') finishEdit(bookmark.videoId, input.value);
        if (event.key === 'Escape') finishEdit(bookmark.videoId, null);
      });
      input.addEventListener('blur', () => finishEdit(bookmark.videoId, input.value));
      item.append(thumbnail(bookmark), input);
      return item;
    }
    const link = linkTo(bookmark);
    if (bookmark.videoId === videoId) link.setAttribute('aria-current', 'page');
    item.append(
      link,
      iconButton('이름 바꾸기', ICONS.edit, () => startEdit(bookmark.videoId)),
      iconButton('북마크 지우기', ICONS.remove, () => {
        deleted = { bookmark, index };
        update((latest) => removeBookmark(latest, bookmark.videoId));
      }),
    );
    return item;
  }

  function render() {
    ui.list.replaceChildren(...bookmarks.map(renderItem));
    ui.empty.hidden = bookmarks.length > 0;
    ui.undo.hidden = !deleted;
    ui.startBox.hidden = bookmarks.length === 0;
    ui.startList.replaceChildren(
      ...bookmarks.map((bookmark) => {
        const item = document.createElement('li');
        item.append(linkTo(bookmark));
        return item;
      }),
    );

    const saved = current();
    const title = saved?.title || youtubeTitle;
    ui.title.textContent = title;
    ui.author.hidden = !author;
    ui.authorName.textContent = author;
    const action = saved ? '북마크에서 지우기' : '북마크에 저장';
    ui.save.setAttribute('aria-pressed', String(saved !== undefined));
    ui.save.setAttribute('aria-label', action);
    ui.save.title = action;
    document.title = videoId && title ? `${title} | Gear Gap` : 'Gear Gap';
  }

  ui.save.addEventListener('click', () => {
    if (!videoId) return;
    const id = videoId;
    const saved = current();
    if (saved) {
      deleted = { bookmark: saved, index: bookmarks.indexOf(saved) };
      update((latest) => removeBookmark(latest, id));
      return;
    }
    // 잘못 눌러 지웠다가 다시 누르면 고쳐 둔 이름과 자리까지 되살린다.
    if (deleted?.bookmark.videoId === id) {
      restore();
      return;
    }
    deleted = null;
    update((latest) => addBookmark(latest, { videoId: id, title: youtubeTitle }));
    // 좁은 화면에서는 목록이 접혀 있어 저장하지 못했다는 안내가 안 보인다.
    if (!ui.error.hidden) toggleDrawer(true);
  });

  function restore() {
    if (!deleted) return;
    const { bookmark, index } = deleted;
    deleted = null;
    update((latest) => addBookmark(latest, bookmark, index));
  }
  ui.undo.addEventListener('click', restore);

  ui.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = parseVideoId(ui.input.value);
    if (!id) {
      showError('유튜브 영상 링크가 아니야.');
      return;
    }
    ui.input.value = '';
    ui.input.blur();
    update((latest) => addBookmark(latest, { videoId: id, title: id === videoId ? youtubeTitle : '' }));
    toggleDrawer(false);
    if (id !== videoId) open(id);
  });
  ui.input.addEventListener('input', () => showError(''));

  ui.open.addEventListener('click', () => toggleDrawer(true));
  ui.scrim.addEventListener('click', () => toggleDrawer(false));
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') toggleDrawer(false);
  });
  addEventListener('storage', (event) => {
    if (event.key !== BOOKMARKS_KEY || editing) return;
    bookmarks = loadBookmarks(store);
    render();
  });

  return {
    setVideo(id: string | null) {
      videoId = id;
      youtubeTitle = '';
      author = '';
      ui.thumb.hidden = !id;
      if (id) ui.thumb.src = thumbnailOf(id);
      toggleDrawer(false);
      render();
    },
    /** 유튜브가 제목과 채널 이름을 알려줬을 때 부른다. */
    setYoutubeTitle(title: string, channel: string) {
      if (title === youtubeTitle && channel === author) return;
      youtubeTitle = title;
      author = channel;
      const saved = current();
      if (saved && !saved.title) update((latest) => renameBookmark(latest, saved.videoId, title));
      else if (!editing) render();
    },
  };
}
