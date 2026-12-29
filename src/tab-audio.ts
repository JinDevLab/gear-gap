export interface TabAudio {
  /** 지금 소리 크기(0~1) */
  level(): number;
  onEnded(handler: () => void): void;
  stop(): void;
}

export type CaptureResult = { audio: TabAudio } | { error: 'denied' | 'no-audio' };

/** 탭 소리를 읽으면서 스피커로는 내보내지 않는 기능은 크롬, 엣지 같은 PC 브라우저에만 있다. */
export function canCaptureTab(): boolean {
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  return Boolean(devices?.getDisplayMedia) && 'suppressLocalAudioPlayback' in devices!.getSupportedConstraints();
}

/** 이 탭의 소리를 무음으로 읽는다. 소리 크기만 재고 녹음하지 않는다. 버튼을 누른 직후에만 부를 수 있다. */
export async function captureTab(): Promise<CaptureResult> {
  let stream: MediaStream;
  try {
    // 타입 정의에 아직 없는 옵션이 섞여 있다.
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1 },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true },
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      systemAudio: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch {
    return { error: 'denied' };
  }
  const [track] = stream.getAudioTracks();
  if (!track) {
    stream.getTracks().forEach((each) => each.stop());
    return { error: 'no-audio' };
  }

  const context = new AudioContext();
  await context.resume();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  return {
    audio: {
      level() {
        analyser.getFloatTimeDomainData(samples);
        return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
      },
      onEnded: (handler) => track.addEventListener('ended', handler),
      stop() {
        stream.getTracks().forEach((each) => each.stop());
        void context.close();
      },
    },
  };
}
