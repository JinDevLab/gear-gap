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
  type Bookmark,
  type BookmarkSort,
  type BookmarkView,
  type Trashed,
} from './bookmarks';
import { safeLocalStorage } from './storage';
import { parseVideoId } from './youtube-url';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const ui = {
  panel: $('.books'),
  form: $<HTMLFormElement>('.book-add'),
  input: $<HTMLInputElement>('.book-add input'),
  error: $('.book-error'),
  list: $('.book-list'),
  sorts: document.querySelectorAll<HTMLButtonElement>('.book-sort button'),
  fold: $<HTMLButtonElement>('.book-fold'),
  empty: $('.book-empty'),
  trash: $('.trash'),
  trashList: $('.trash-list'),
  trashEmpty: $('.trash-empty'),
  trashClear: $<HTMLButtonElement>('.trash-clear'),
  trashClose: $<HTMLButtonElement>('.trash-close'),
  trashOpen: $<HTMLButtonElement>('.trash-open'),
  trashCount: $('.trash-open b'),
  open: $<HTMLButtonElement>('.books-open'),
  scrim: $<HTMLButtonElement>('.scrim'),
  title: $('.title'),
  thumb: $<HTMLImageElement>('.thumb'),
  author: $('.author'),
  authorName: $('.author span'),
  save: $<HTMLButtonElement>('.save'),
  startTitle: $('.start-books h2'),
  startList: $('.start-books ul'),
};

const ICONS = {
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  remove: 'M6 6l12 12M18 6 6 18',
  restore: 'M4 5v5h5M4.6 10a8 8 0 1 1-.6 4',
};

const YOUTUBE_ICON =
  '<svg class="youtube" viewBox="0 0 24 17" aria-hidden="true"><rect width="24" height="17" rx="4.5" fill="#f03" /><path d="M9.7 4.9v7.2l6.2-3.6z" fill="#fff" /></svg>';

const thumbnailOf = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

/** 북마크 목록과 연습 화면의 제목을 맡는다. 제목은 북마크에서 고친 이름을 먼저 쓴다. */
export function createBookmarkPanel(open: (videoId: string) => void, onEdit: () => void) {
  const store = safeLocalStorage();
  let bookmarks = loadBookmarks(store);
  let view = loadBookmarkView(store);
  let videoId: string | null = null;
  let youtubeTitle = '';
  let author = '';
  let editing: string | null = null;
  let trash = loadTrash(store);
  /** 비우기는 되돌릴 수 없어 한 번 더 눌러야 한다. */
  let clearing = false;

  const current = () => bookmarks.find((bookmark) => bookmark.videoId === videoId);

  /** 다른 탭에서 저장한 북마크를 덮어쓰지 않게 항상 최신 목록에서 고친다. */
  function update(change: (latest: Bookmark[]) => Bookmark[]) {
    onEdit();
    write(change);
  }

  function write(change: (latest: Bookmark[]) => Bookmark[]) {
    bookmarks = change(loadBookmarks(store));
    showError(saveBookmarks(store, bookmarks) ? '' : '브라우저가 저장을 막아서 북마크를 저장하지 못했어.');
    trash = loadTrash(store);
    render();
  }

  function writeTrash(change: (latest: Trashed[]) => Trashed[]) {
    clearing = false;
    if (!saveTrash(store, change(loadTrash(store)))) showError('브라우저가 저장을 막아서 휴지통을 바꾸지 못했어.');
    trash = loadTrash(store);
    render();
  }

  /** 휴지통에 먼저 넣는다. 못 넣었으면 지우지 않는다. */
  function discard(bookmark: Bookmark) {
    onEdit();
    const latest = loadBookmarks(store);
    // 제목순으로 보고 있어도 저장한 순서의 자리를 기억해야 제자리로 되돌린다.
    const index = latest.findIndex(({ videoId: id }) => id === bookmark.videoId);
    if (index < 0) return;
    const others = loadTrash(store).filter(({ videoId: id }) => id !== bookmark.videoId);
    if (saveTrash(store, [{ ...latest[index]!, index }, ...others])) write((list) => removeBookmark(list, bookmark.videoId));
    else showError('브라우저가 저장을 막아서 북마크를 지우지 못했어.');
  }

  /** 휴지통에 있던 곡이면 고쳐 둔 이름과 자리까지 되살린다. */
  function put(added: Bookmark) {
    const old = loadTrash(store).find(({ videoId: id }) => id === added.videoId);
    update((latest) => (old ? addBookmark(latest, { videoId: old.videoId, title: old.title || added.title }, old.index) : addBookmark(latest, added)));
  }

  function toggleTrash(opened: boolean) {
    clearing = false;
    ui.panel.classList.toggle('trashing', opened);
    ui.trash.hidden = !opened;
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

  function changeView(change: Partial<BookmarkView>) {
    view = { ...view, ...change };
    saveBookmarkView(store, view);
    render();
  }

  function renderItem(bookmark: Bookmark) {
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
    // 썸네일을 접었을 때 대신 보인다.
    link.insertAdjacentHTML('afterbegin', YOUTUBE_ICON);
    if (bookmark.videoId === videoId) link.setAttribute('aria-current', 'page');
    item.append(
      link,
      iconButton('이름 바꾸기', ICONS.edit, () => startEdit(bookmark.videoId)),
      iconButton('휴지통으로 보내기', ICONS.remove, () => discard(bookmark)),
    );
    return item;
  }

  function renderTrash() {
    const opened = !ui.trash.hidden;
    ui.trashCount.textContent = trash.length ? String(trash.length) : '';
    ui.trashOpen.setAttribute('aria-expanded', String(opened));
    ui.trashOpen.setAttribute('aria-label', trash.length ? `휴지통, ${trash.length}개` : '휴지통');
    ui.trashOpen.title = '휴지통';
    ui.trashEmpty.hidden = trash.length > 0;
    ui.trashClear.hidden = trash.length === 0;
    ui.trashClear.textContent = clearing ? `${trash.length}개 완전히 지우기` : '비우기';
    ui.trashClear.classList.toggle('sure', clearing);
    ui.trashList.replaceChildren(
      ...trash.map((bookmark) => {
        const item = document.createElement('li');
        const title = document.createElement('span');
        title.textContent = bookmark.title || '제목 없음';
        item.append(
          title,
          iconButton('되살리기', ICONS.restore, () => put(bookmark)),
          iconButton('완전히 지우기', ICONS.remove, () => writeTrash((latest) => latest.filter(({ videoId: id }) => id !== bookmark.videoId))),
        );
        return item;
      }),
    );
  }

  function render() {
    renderTrash();
    const sorted = sortBookmarks(bookmarks, view.sort);
    ui.list.replaceChildren(...sorted.map(renderItem));
    ui.list.classList.toggle('folded', view.folded);
    for (const button of ui.sorts) button.setAttribute('aria-pressed', String(button.dataset.sort === view.sort));
    const foldAction = view.folded ? '썸네일 펴기' : '썸네일 접기';
    ui.fold.setAttribute('aria-pressed', String(!view.folded));
    ui.fold.setAttribute('aria-label', foldAction);
    ui.fold.title = foldAction;
    ui.empty.hidden = bookmarks.length > 0;
    ui.startTitle.hidden = bookmarks.length === 0;
    ui.startList.replaceChildren(
      ...sorted.map((bookmark) => {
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
      discard(saved);
      return;
    }
    put({ videoId: id, title: youtubeTitle });
    // 좁은 화면에서는 목록이 접혀 있어 저장하지 못했다는 안내가 안 보인다.
    if (!ui.error.hidden) toggleDrawer(true);
  });

  ui.trashOpen.addEventListener('click', () => toggleTrash(!ui.panel.classList.contains('trashing')));
  ui.trashClose.addEventListener('click', () => toggleTrash(false));
  ui.trashClear.addEventListener('click', () => {
    if (clearing) writeTrash(() => []);
    else {
      clearing = true;
      renderTrash();
    }
  });

  for (const button of ui.sorts) button.addEventListener('click', () => changeView({ sort: button.dataset.sort as BookmarkSort }));
  ui.fold.addEventListener('click', () => changeView({ folded: !view.folded }));

  ui.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = parseVideoId(ui.input.value);
    if (!id) {
      showError('유튜브 영상 링크가 아니야.');
      return;
    }
    ui.input.value = '';
    ui.input.blur();
    put({ videoId: id, title: id === videoId ? youtubeTitle : '' });
    toggleTrash(false);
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
    if (![BOOKMARKS_KEY, BOOKMARK_VIEW_KEY, TRASH_KEY].includes(event.key ?? '') || editing) return;
    bookmarks = loadBookmarks(store);
    trash = loadTrash(store);
    view = loadBookmarkView(store);
    render();
  });

  return {
    /** 저장소의 북마크가 통째로 바뀌었을 때 부른다. */
    reload() {
      bookmarks = loadBookmarks(store);
      trash = loadTrash(store);
      toggleTrash(false);
    },
    isDrawerOpen: () => ui.panel.classList.contains('opened'),
    toggleDrawer,
    setVideo(id: string | null) {
      videoId = id;
      youtubeTitle = '';
      author = '';
      ui.thumb.hidden = !id;
      if (id) ui.thumb.src = thumbnailOf(id);
      toggleDrawer(false);
      toggleTrash(false);
    },
    /** 유튜브가 제목과 채널 이름을 알려줬을 때 부른다. */
    setYoutubeTitle(title: string, channel: string) {
      if (title === youtubeTitle && channel === author) return;
      youtubeTitle = title;
      author = channel;
      const saved = current();
      if (saved && !saved.title) write((latest) => renameBookmark(latest, saved.videoId, title));
      else if (!editing) render();
    },
  };
}
