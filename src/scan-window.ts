import { loadWaveform, safeLocalStorage } from './storage';
import { canCaptureTab } from './tab-audio';

const NAME = 'gear-gap-scan';
export const SCAN_CHANNEL = 'gear-gap:scan';

let scanWindow: Window | null = null;

/** 처음 여는 곡인지 본다. 이미 땄거나 사용자가 그만둔 곡은 자동으로 시작하지 않는다. */
export function needsScan(videoId: string): boolean {
  const wave = loadWaveform(safeLocalStorage(), videoId);
  return canCaptureTab() && !wave?.complete && !wave?.skipped;
}

/**
 * 파형 따는 창을 연다. 이미 열려 있으면 그 창의 순서에 넣는다.
 * 탭 소리는 통째로만 읽을 수 있어서, 연습 소리와 섞이지 않게 창을 나눈다. 버튼을 누른 직후에만 부를 수 있다.
 */
export function openScan(videoId: string): void {
  if (scanWindow && !scanWindow.closed) {
    const channel = new BroadcastChannel(SCAN_CHANNEL);
    channel.postMessage(videoId);
    channel.close();
    return;
  }
  scanWindow = window.open(`/?scan=${videoId}`, NAME, 'popup,width=520,height=560');
}
