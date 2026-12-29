const VIDEO_ID = /^[\w-]{11}$/;
const HOSTS = new Set(['youtube.com', 'music.youtube.com', 'm.youtube.com', 'youtube-nocookie.com']);

export function isVideoId(value: string | null | undefined): value is string {
  return value != null && VIDEO_ID.test(value);
}

/** 유튜브 링크에서 영상 ID를 꺼낸다. 유튜브 영상 링크가 아니면 null이다. */
export function parseVideoId(input: string): string | null {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (host === 'youtu.be') {
    id = path[0];
  } else if (HOSTS.has(host)) {
    id = ['shorts', 'embed', 'live', 'v'].includes(path[0] ?? '') ? path[1] : url.searchParams.get('v');
  }
  return isVideoId(id) ? id : null;
}
