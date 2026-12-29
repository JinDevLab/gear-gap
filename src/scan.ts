import { loadWaveform, safeLocalStorage, saveWaveform } from './storage';
import { SCAN_CHANNEL } from './scan-window';
import { captureTab, type TabAudio } from './tab-audio';
import { formatLeft } from './time';
import { createWaveform, finishWaveform, firstGap, recordLevel, type Waveform } from './waveform';
import { State, createPlayer, describeError, type YouTubePlayer } from './youtube-player';
import { isVideoId } from './youtube-url';

const RATE = 2;
const SAMPLE_EVERY = 15;
const SAVE_EVERY = 1000;
/** 소리가 플레이어가 알려주는 위치보다 늦게 읽히는 시간(초). 엣지에서 0.1~0.15초로 쟀다. */
const DELAY = 0.12;

/** 파형 따는 창. 곡을 무음 2배속으로 틀고 소리 크기를 저장하면 연습 화면이 받아서 그린다. */
export function openScanPage(firstId: string): void {
  const root = document.querySelector<HTMLElement>('#scan')!;
  const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const ui = { video: $('.video'), title: $('h1'), text: $('.scan-text'), start: $<HTMLButtonElement>('.scan-start'), bar: $<HTMLProgressElement>('progress') };
  const store = safeLocalStorage();
  const queue = [firstId];

  let audio: TabAudio | null = null;
  let videoId = '';
  let player: YouTubePlayer | null = null;
  let wave: Waveform | null = null;
  let ready = false;
  let state = -1;
  let savedAt = 0;

  const channel = new BroadcastChannel(SCAN_CHANNEL);
  channel.addEventListener('message', ({ data }) => {
    if (isVideoId(data) && data !== videoId && !queue.includes(data)) queue.push(data);
  });

  const save = () => wave && saveWaveform(store, videoId, wave);

  function next() {
    player?.destroy();
    player = null;
    wave = null;
    ready = false;
    state = -1;
    const id = queue.shift();
    if (!id) {
      videoId = '';
      audio?.stop();
      window.close();
      return;
    }
    videoId = id;
    ui.bar.value = 0;
    const mount = document.createElement('div');
    ui.video.replaceChildren(mount);
    createPlayer(mount, id, {
      onReady() {
        ready = true;
        begin();
      },
      onStateChange({ data }) {
        state = data;
        if (data === State.PLAYING && audio) player?.setPlaybackRate(RATE);
        if (data === State.ENDED && audio) finish();
      },
      onPlaybackRateChange() {},
      onError: ({ data }) => giveUp(describeError(data)),
    }).then(
      (created) => {
        player = created;
      },
      () => giveUp('유튜브에 연결하지 못했어.'),
    );
  }

  function begin() {
    if (!audio || !player || !ready) return;
    // 스피커로는 나가지 않으므로, 어떤 곡이든 같은 기준으로 재게 음량을 끝까지 올린다.
    player.unMute();
    player.setVolume(100);
    player.setPlaybackRate(RATE);
    player.playVideo();
  }

  function sample() {
    if (!audio || !player || !ready || state !== State.PLAYING) return;
    const duration = player.getDuration();
    if (!(duration > 0)) return;
    if (!wave) {
      const saved = loadWaveform(store, videoId);
      wave = saved && Math.abs(saved.duration - duration) < 1 ? { ...saved, skipped: false } : createWaveform(duration);
      const from = firstGap(wave);
      if (from > 1) player.seekTo(from, true);
      return;
    }
    const time = player.getCurrentTime();
    recordLevel(wave, time - DELAY * player.getPlaybackRate(), audio.level());

    const now = performance.now();
    if (now - savedAt < SAVE_EVERY) return;
    savedAt = now;
    save();
    ui.bar.value = time / duration;
    ui.text.textContent = `${formatLeft((duration - time) / RATE)} 남았어. 창은 닫지 말고 연습 화면으로 돌아가도 돼.`;
  }

  function finish() {
    if (!wave) return;
    finishWaveform(wave);
    // 끝까지 틀었는데도 완성되지 않았으면 열 때마다 되풀이하지 않게 한다.
    wave.skipped = !wave.complete;
    save();
    next();
  }

  function giveUp(message: string) {
    const failed = wave ?? createWaveform(1);
    saveWaveform(store, videoId, { ...failed, skipped: true });
    if (queue.length > 0) next();
    else {
      ui.title.textContent = '파형을 못 땄어';
      ui.text.textContent = message;
      ui.start.hidden = true;
      audio?.stop();
    }
  }

  ui.start.addEventListener('click', async () => {
    ui.start.disabled = true;
    const result = await captureTab();
    ui.start.disabled = false;
    if ('error' in result) {
      ui.text.textContent =
        result.error === 'denied'
          ? '허용하지 않아서 시작하지 못했어. 파형이 필요 없으면 이 창을 닫아도 돼.'
          : '탭 오디오가 꺼진 채 공유됐어. 허용 창에서 탭 오디오를 켜고 다시 눌러줘.';
      return;
    }
    audio = result.audio;
    audio.onEnded(() => window.close());
    ui.start.hidden = true;
    ui.bar.hidden = false;
    ui.title.textContent = '파형 따는 중';
    ui.text.textContent = '곡을 소리 없이 2배속으로 훑고 있어.';
    begin();
    (window.opener as Window | null)?.focus();
  });

  // 다 따기 전에 창을 닫으면 읽은 데까지만 남기고, 다음에 자동으로 창을 띄우지 않는다.
  addEventListener('pagehide', () => {
    if (!videoId) return;
    const saved = wave ?? loadWaveform(store, videoId) ?? createWaveform(player?.getDuration?.() || 1);
    saveWaveform(store, videoId, { ...saved, skipped: !saved.complete });
  });

  setInterval(sample, SAMPLE_EVERY);
  next();
}
