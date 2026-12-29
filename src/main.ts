import './style.css';
import { createBookmarkPanel } from './bookmark-panel';
import { openPractice } from './practice';
import { openScanPage } from './scan';
import { needsScan, openScan } from './scan-window';
import { isVideoId, parseVideoId } from './youtube-url';

const start = document.querySelector<HTMLElement>('#start')!;
const practice = document.querySelector<HTMLElement>('#practice')!;
const form = document.querySelector<HTMLFormElement>('#open')!;
const input = document.querySelector<HTMLInputElement>('#url')!;
const error = document.querySelector<HTMLElement>('#url-error')!;

const bookmarks = createBookmarkPanel((videoId) => go(`/?v=${videoId}`));
let close: (() => void) | null = null;

/** 주소의 ?v=영상ID로 화면을 정한다. 연습 화면을 새로고침하거나 즐겨찾기해도 같은 영상이 열린다. */
function route() {
  const videoId = new URLSearchParams(location.search).get('v');
  close?.();
  close = null;
  const practicing = isVideoId(videoId);
  start.hidden = practicing;
  practice.hidden = !practicing;
  document.body.classList.toggle('practicing', practicing);
  scrollTo(0, 0);
  bookmarks.setVideo(practicing ? videoId : null);
  if (practicing) close = openPractice(videoId, bookmarks.setYoutubeTitle);
}

function go(url: string) {
  const videoId = new URL(url, location.href).searchParams.get('v');
  // 창은 버튼을 누른 직후에만 띄울 수 있다. 주소로 바로 들어온 경우에는 연습 화면의 버튼으로 시작한다.
  if (isVideoId(videoId) && navigator.userActivation?.isActive && needsScan(videoId)) openScan(videoId);
  history.pushState(null, '', url);
  route();
}

function showError(message: string) {
  error.textContent = message;
  error.hidden = !message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const videoId = parseVideoId(input.value);
  if (!videoId) {
    showError('유튜브 영상 링크가 아니야. 영상 페이지의 주소나 공유 링크를 붙여넣어줘.');
    input.focus();
    return;
  }
  input.value = '';
  showError('');
  go(`/?v=${videoId}`);
});
input.addEventListener('input', () => showError(''));

for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-home]')) {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    go('/');
    input.focus();
  });
}

const scanId = new URLSearchParams(location.search).get('scan');
if (isVideoId(scanId)) {
  start.hidden = true;
  document.querySelector<HTMLElement>('#scan')!.hidden = false;
  document.body.classList.add('practicing');
  document.title = '파형 따기 | Gear Gap';
  openScanPage(scanId);
} else {
  addEventListener('popstate', route);
  route();
}
