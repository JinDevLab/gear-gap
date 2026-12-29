/** 이 탭의 소리 크기를 읽는다. 플레이어가 소리 데이터를 주지 않아 탭 공유를 쓴다. 크기만 재고 녹음하지 않는다. */

export type TabAudioState = 'off' | 'asking' | 'on' | 'denied' | 'no-audio';

/** 이보다 높은 소리만 잰다. 전체 크기는 요즘 곡에서 처음부터 끝까지 비슷해 벌스와 후렴이 구분되지 않는다. */
const HIGH = 2000;

let state: TabAudioState = 'off';
let read: (() => number) | null = null;
const changes = new EventTarget();

function setState(next: TabAudioState) {
  state = next;
  changes.dispatchEvent(new Event('change'));
}

export const tabAudioState = () => state;
export const onTabAudioChange = (handler: () => void, signal: AbortSignal) => changes.addEventListener('change', handler, { signal });

/** 지금 나는 높은 소리의 크기(0~1). 공유 중이 아니면 null이다. */
export const readLevel = () => read?.() ?? null;

/** 탭 소리 공유는 크롬, 엣지 같은 PC 브라우저에만 있다. 바로 확인할 방법이 없어 같은 브라우저에만 있는 옵션을 본다. */
export function canShareTabAudio(): boolean {
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  return Boolean(devices?.getDisplayMedia) && 'suppressLocalAudioPlayback' in devices!.getSupportedConstraints();
}

/**
 * 탭 공유를 요청한다. 사용자가 무언가를 누른 직후에만 부를 수 있다.
 * 한 번 허용하면 새로고침하거나 사용자가 공유를 끝낼 때까지 곡을 바꿔도 이어진다.
 */
export async function shareTabAudio(): Promise<void> {
  if (state === 'on' || state === 'asking') return;
  setState('asking');
  let stream: MediaStream;
  try {
    // 타입 정의에 아직 없는 옵션이 섞여 있다.
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1 },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      systemAudio: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch {
    setState('denied');
    return;
  }
  const [track] = stream.getAudioTracks();
  if (!track) {
    stream.getTracks().forEach((each) => each.stop());
    setState('no-audio');
    return;
  }

  const context = new AudioContext();
  void context.resume();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const filters = [0, 1].map(() => new BiquadFilterNode(context, { type: 'highpass', frequency: HIGH, Q: Math.SQRT1_2 }));
  context.createMediaStreamSource(new MediaStream([track])).connect(filters[0]!).connect(filters[1]!).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  read = () => {
    analyser.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
  };
  track.addEventListener('ended', () => {
    read = null;
    stream.getTracks().forEach((each) => each.stop());
    void context.close();
    setState('denied');
  });
  setState('on');
}
