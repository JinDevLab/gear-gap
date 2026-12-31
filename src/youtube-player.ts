// 유튜브 IFrame Player API 중 쓰는 부분만 타입으로 적는다.
// https://developers.google.com/youtube/iframe_api_reference
export interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getVolume(): number;
  setVolume(volume: number): void;
  isMuted(): boolean;
  mute(): void;
  unMute(): void;
  destroy(): void;
  /** 공식 문서에 없어서 없을 수도 있다. 제목과 채널 이름을 보여줄 때만 쓴다. */
  getVideoData?(): { title?: string; author?: string } | undefined;
  /** 자막을 끄는 데 쓰는 값은 공식 문서에 없다. */
  setOption?(module: string, option: string, value: unknown): void;
}

interface PlayerOptions {
  width: string;
  height: string;
  videoId: string;
  playerVars: Record<string, string | number>;
  events: {
    onReady(): void;
    onStateChange(event: { data: number }): void;
    onPlaybackRateChange(event: { data: number }): void;
    onError(event: { data: number }): void;
    onApiChange?(event: { target: YouTubePlayer }): void;
  };
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: PlayerOptions) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const State = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const;

const LOAD_TIMEOUT = 15_000;
let loading: Promise<YouTubeApi> | null = null;

function loadApi(): Promise<YouTubeApi> {
  loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      loading = null;
      reject(new Error('유튜브 플레이어를 불러오지 못했다'));
    };
    const timer = setTimeout(fail, LOAD_TIMEOUT);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      resolve(window.YT!);
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      clearTimeout(timer);
      fail();
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * 유튜브에서 자막을 켜 둔 사람에게는 여기서도 자막이 떠서 영상 아래쪽 타브를 가리므로 끈다.
 * 자막을 끄는 공식 설정은 없다. 유튜브가 막아도 재생에는 지장이 없어야 하므로 실패는 넘긴다.
 */
export function turnOffCaptions(player: Pick<YouTubePlayer, 'setOption'>): void {
  try {
    player.setOption?.('captions', 'track', {});
  } catch {
    // 자막이 보일 뿐이다.
  }
}

export async function createPlayer(element: HTMLElement, videoId: string, events: PlayerOptions['events']): Promise<YouTubePlayer> {
  const api = await loadApi();
  return new api.Player(element, {
    width: '100%',
    height: '100%',
    videoId,
    // 이동할 때마다 유튜브 막대가 몇 초씩 떠서 영상 아래쪽 타브를 가리므로 끈다.
    playerVars: { playsinline: 1, rel: 0, controls: 0, origin: location.origin },
    // 자막 기능을 불러올 때마다 온다.
    events: { ...events, onApiChange: ({ target }) => turnOffCaptions(target) },
  });
}

/**
 * 플레이어가 알려주는 재생 위치를 믿어도 되는지 본다.
 * 재생을 시작하기 전에 여러 번 이동하면 실제로는 마지막 위치에서 시작하면서도 첫 위치를 계속 알려준다.
 */
export function reportsTime(state: number): boolean {
  return state === State.PLAYING || state === State.PAUSED || state === State.ENDED;
}

/**
 * 재생 버튼을 멈춤으로 보여주고, 누르면 멈출지 본다. asked는 재생을 시켰거나 재생되던 중인지다.
 * 첫 재생 전에 위치만 옮겨도 영상을 받는 상태(BUFFERING)가 되므로 그것만으로 재생 중이라고 보지 않는다.
 */
export function isPlaying(state: number, asked: boolean): boolean {
  return state === State.PLAYING || (state === State.BUFFERING && asked);
}

export function describeError(code: number): string {
  switch (code) {
    case 2:
      return '영상 링크가 잘못됐어. 주소를 다시 확인해줘.';
    case 100:
      return '없어졌거나 비공개인 영상이야. 다른 영상을 열어줘.';
    case 101:
    case 150:
      // 없는 영상도 100이 아니라 150으로 오는 경우가 있어 둘 다 적는다.
      return '올린 사람이 다른 사이트에서 재생하지 못하게 막았거나 없는 영상이야. 같은 곡의 다른 영상을 열어줘.';
    default:
      return `유튜브가 이 영상을 재생하지 못했어. 새로고침해도 같으면 다른 영상을 열어줘. (오류 ${code})`;
  }
}
