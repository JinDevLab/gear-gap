import { bindKnob, renderKnob, type KnobRange } from './knob';
import { MAX_RATE, MIN_RATE, formatRate, stepRate } from './rate';
import { RateSync } from './rate-sync';
import { addMarker, crossedEnd, markerAfter, markerBefore, moveMarker, regionAt, regionAtCursor, regionsOf, type Marker, type Region } from './marker';
import { ticksFor } from './scale';
import { loadRecord, loadVolume, loadWaveform, safeLocalStorage, saveRecord, saveVolume, saveWaveform } from './storage';
import { canShareTabAudio, onTabAudioChange, readLevel, shareTabAudio, tabAudioState } from './tab-audio';
import { formatTime } from './time';
import { WaveRecorder, completeIfHeard, createWaveform, sliceBars, toBars } from './waveform';
import { State, createPlayer, describeError, isPlaying, reportsTime, type YouTubePlayer } from './youtube-player';

const TICK = 50;
/** 이동 명령을 보낸 직후에는 플레이어가 옛 위치를 알려줄 수 있어 이 시간 동안 끝점 판정을 쉰다. */
const SEEK_SETTLE = 400;
/** Tab을 누르고 이 시간(ms) 안에 유튜브로 넘어간 초점은 키보드로 옮긴 것으로 본다. */
const TAB_SETTLE = 200;
/** 왼쪽·오른쪽 방향키로 움직이는 시간(초) */
const SKIP = 5;
/** 마커를 지나고 이 시간 안에 이전 마커로 가면 하나 더 앞으로 간다. */
const BACK_MARGIN = 1;
/** 마커 사이가 이 너비(px)보다 좁으면 번호를 작게 그린다. */
const TIGHT = 24;
/** 영역이 이 너비(px)보다 좁으면 이름표에 이름을 적지 않는다. */
const NAME_SPACE = 60;
/** src/style.css에 정한 영역 색의 개수 */
const REGION_COLORS = 6;
/** 파형 막대 하나와 사이 틈을 더한 너비 */
const BAR_WIDTH = 4;
/** 목록의 작은 파형에 그리는 막대 개수와 칸의 크기(px) */
const MINI = { bars: 18, width: 92, height: 36 };
/** 파형을 그릴 소리를 재는 간격. 한 번에 약 0.02초씩 읽으므로 그보다 짧아야 빠지는 소리가 없다. */
const LISTEN_EVERY = 15;
/** 듣는 동안 파형을 저장하고 다시 그리는 간격 */
const WAVE_SAVE_EVERY = 1000;
/** 소리가 플레이어가 알려주는 위치보다 늦게 읽히는 시간(초). 엣지에서 0.1~0.15초로 쟀다. */
const AUDIO_DELAY = 0.12;

const root = document.querySelector<HTMLElement>('#practice')!;
const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;

const ui = {
  video: $('.video'),
  list: $('.regions'),
  regionCount: $('.region-count'),
  noRegions: $('.no-regions'),
  saveError: $('.save-error'),
  keys: $('.keys'),
  keysOpen: $<HTMLButtonElement>('.keys-open'),
  keysClose: $<HTMLButtonElement>('.keys-close'),
  length: $('.length'),
  lengthText: $('.length span'),
  count: $('.count span'),
  share: $<HTMLButtonElement>('.share'),
  shareText: $('.share span'),
  seek: $('.seek'),
  range: $('.range'),
  markers: $('.markers'),
  head: $('.head'),
  labels: $('.labels'),
  blocks: $('.blocks'),
  wave: $<SVGSVGElement>('.wave'),
  ticks: $('.ticks path'),
  menu: $('.marker-menu'),
  menuTime: $('.marker-time'),
  menuRemove: $<HTMLButtonElement>('.marker-menu .remove'),
  menuRemoveText: $('.marker-menu .remove span'),
  mark: $<HTMLButtonElement>('.mark'),
  markLed: $('.mark .led'),
  loop: $<HTMLButtonElement>('.loop'),
  previous: $<HTMLButtonElement>('.previous'),
  back: $<HTMLButtonElement>('.back'),
  forward: $<HTMLButtonElement>('.forward'),
  next: $<HTMLButtonElement>('.next'),
  play: $<HTMLButtonElement>('.play'),
  now: $('.clock b'),
  total: $('.clock small'),
  region: $('.display .region'),
  name: $<HTMLInputElement>('.name'),
  span: $('.span'),
  repeats: $('.repeats'),
  repeatCount: $('.repeats b'),
  repeatText: $('.repeats small'),
  message: $('.message'),
  slower: $<HTMLButtonElement>('.slower'),
  faster: $<HTMLButtonElement>('.faster'),
  rate: $('.knob.rate'),
  speed: $('.speed'),
  volume: $('.volume .knob'),
  mute: $<HTMLButtonElement>('.mute'),
  level: $('.mute b'),
};

const RATE_KNOB: KnobRange = { min: MIN_RATE * 100, max: MAX_RATE * 100, step: 5 };
const VOLUME_KNOB: KnobRange = { min: 0, max: 100, step: 5 };

const svg = (tag: 'svg' | 'path') => document.createElementNS('http://www.w3.org/2000/svg', tag);
/** 영역의 색. 번호 순서대로 돌려 쓴다. */
const colorOf = (region: Region) => `var(--region-${((region.number - 1) % REGION_COLORS) + 1})`;

/** 영상 하나로 연습을 시작한다. 돌려준 함수를 부르면 플레이어와 이벤트를 모두 정리한다. */
export function openPractice(videoId: string, onTitle: (title: string, author: string) => void): () => void {
  const store = safeLocalStorage();
  const record = loadRecord(store, videoId);
  const volume = loadVolume(store);
  let wave = loadWaveform(store, videoId);
  let recorder: WaveRecorder | null = null;
  let waveSavedAt = 0;
  const abort = new AbortController();
  const { signal } = abort;

  let player: YouTubePlayer | null = null;
  let rateSync: RateSync | null = null;
  let ready = false;
  let failed = false;
  let started = false;
  /** 재생을 시켰거나 재생되던 중이다. 영상을 받는 동안 재생 중인지 가린다. */
  let asked = false;
  let state = -1;
  let duration = 0;
  let sampledAt = performance.now();
  let settleUntil = 0;
  let volumeTouchedAt = 0;
  let tabbedAt = -Infinity;
  /** Tab 키로 유튜브 플레이어 안에 들어가 있다. */
  let keyboardInPlayer = false;
  /** 끌고 있는 마커, 또는 막대를 훑는 중이면 'head' */
  let dragging: string | null = null;
  /** 마지막으로 고른 마커 */
  let activeId: string | null = record.currentId;
  /** 번호 밑의 메뉴가 가리키는 마커 */
  let menuId: string | null = null;
  const badges = new Map<string, HTMLButtonElement>();
  let saveFailed = false;
  const repeats = new Map<string, number>();

  const current = () => regionsOf(record.markers).find((region) => region.id === record.currentId) ?? null;
  const usable = () => ready && duration > 0;
  // 고른 영역이 있으면 재생 위치도 그 시작점에서 기다린다.
  let time = record.loop ? (current()?.start ?? 0) : 0;

  function save() {
    saveFailed = !saveRecord(store, videoId, record);
  }

  // ---------- 플레이어 조작 ----------

  function seek(to: number) {
    if (!player || !usable()) return;
    time = Math.min(Math.max(to, 0), duration);
    sampledAt = performance.now();
    settleUntil = sampledAt + SEEK_SETTLE;
    started = true;
    player.seekTo(time, true);
    renderTime();
  }

  async function togglePlay() {
    if (!player || !ready) return;
    if (isPlaying(state, asked)) {
      asked = false;
      player.pauseVideo();
      return;
    }
    // 주소로 바로 들어왔거나 새로고침하면 처음 재생할 때 묻는다.
    if (shouldAsk()) await shareTabAudio();
    if (signal.aborted) return;
    const region = current();
    if (region && record.loop && (!started || state === State.ENDED)) seek(region.start);
    asked = true;
    player.playVideo();
  }

  // ---------- 파형 ----------

  /** 거절했으면 새로고침할 때까지 다시 묻지 않는다. 그 뒤로는 "파형 켜기" 버튼으로만 켠다. */
  const shouldAsk = () => tabAudioState() === 'off' && canShareTabAudio() && !wave?.complete;

  /** 연습하며 듣는 소리의 크기를 막대에 담는다. */
  function listen() {
    if (!player || state !== State.PLAYING || duration <= 0 || wave?.complete) return;
    const level = readLevel();
    const loudness = player.isMuted() ? 0 : player.getVolume() / 100;
    if (level === null || loudness === 0) return;
    if (!recorder) {
      // 유튜브가 알려주는 길이는 열 때마다 조금 다를 수 있다.
      wave = wave && Math.abs(wave.duration - duration) < 2 ? wave : createWaveform(duration);
      recorder = new WaveRecorder(wave);
    }
    const now = performance.now();
    recorder.add(player.getCurrentTime() - AUDIO_DELAY * record.rate, level / loudness, now);
    if (now - waveSavedAt < WAVE_SAVE_EVERY) return;
    waveSavedAt = now;
    saveWave();
    renderSeek();
    renderMinis();
  }

  function saveWave() {
    if (!recorder || !wave) return;
    if (!wave.complete) completeIfHeard(wave);
    saveWaveform(store, videoId, wave);
    if (wave.complete) {
      recorder = null;
      renderShare();
    }
  }

  // ---------- 속도와 음량 ----------

  /** 속도는 곡 전체에 적용한다. 영역을 옮겨 다녀도 그대로다. */
  function rememberRate(next: number) {
    record.rate = next;
    save();
    renderAll();
  }

  function setRate(next: number) {
    rateSync?.apply(next, performance.now());
    rememberRate(next);
  }

  function applyVolume() {
    volumeTouchedAt = performance.now();
    saveVolume(store, volume);
    if (player && ready) {
      player.setVolume(volume.level);
      if (volume.muted) player.mute();
      else player.unMute();
    }
    renderVolume();
  }

  // ---------- 마커 ----------

  /** 그 위치로 가면서 거기가 속한 영역을 고른다. 마커 바깥이면 반복 없이 쭉 재생한다. */
  function jump(to: number) {
    const region = regionAt(record.markers, to);
    record.currentId = region?.id ?? null;
    activeId = record.currentId ?? activeId;
    save();
    seek(to);
    renderAll();
  }

  function mark() {
    if (!usable()) return;
    const marker: Marker = { id: crypto.randomUUID(), time, name: '' };
    const added = addMarker(record.markers, marker);
    if (!added) return;
    record.markers = added;
    activeId = marker.id;
    save();
    renderAll();
    stayInRegion();
    // 발판을 밟았다는 표시로 불을 잠깐 켠다.
    ui.markLed.animate([{ background: '#fff', boxShadow: '0 0 9px 2px rgb(255 255 255 / .6)' }, {}], 500);
  }

  /** 마커가 바뀌어 재생 위치가 고른 영역의 끝을 넘어섰으면 영역 처음으로 돌아간다. */
  function stayInRegion() {
    const region = current();
    if (region && started && record.loop && (time >= region.end || time < region.start)) seek(region.start);
  }

  function skip(seconds: number) {
    if (usable()) jump(Math.min(Math.max(time + seconds, 0), duration));
  }

  function step(direction: 1 | -1) {
    if (!usable()) return;
    const margin = state === State.PLAYING ? BACK_MARGIN * record.rate : 0;
    const marker = direction > 0 ? markerAfter(record.markers, time) : markerBefore(record.markers, time, margin);
    if (marker) {
      activeId = marker.id;
      jump(marker.time);
    } else if (direction < 0) {
      jump(0);
    }
  }

  function removeMarker(id: string | null) {
    const marker = record.markers.find((other) => other.id === id);
    if (!marker) return;
    record.markers = record.markers.filter((other) => other !== marker);
    if (!current()) record.currentId = null;
    if (activeId === id) activeId = null;
    if (dragging === id) dragging = null;
    save();
    renderAll();
  }

  function repeat(region: Region) {
    repeats.set(region.id, (repeats.get(region.id) ?? 0) + 1);
    seek(region.start);
    renderStatus();
  }

  // ---------- 재생 위치 확인 ----------

  /**
   * 유튜브 화면을 누르면 키 입력이 유튜브로 가서 방향키가 10초씩 움직이고 우리 단축키가 듣지 않는다.
   * Tab 키로 유튜브 버튼을 고르는 사람은 방해하지 않게, Tab을 누른 직후에 넘어간 초점은 그대로 둔다.
   */
  function reclaimKeys() {
    const focused = document.activeElement;
    if (!(focused instanceof HTMLIFrameElement)) keyboardInPlayer = false;
    else if (performance.now() - tabbedAt < TAB_SETTLE) keyboardInPlayer = true;
    else if (!keyboardInPlayer) focused.blur();
    if (focused instanceof HTMLIFrameElement) closeMenu();
  }

  /** 반복이 꺼져 있으면 커서가 있는 영역이 고른 영역이 된다. 이름을 고치는 동안에는 바꾸지 않는다. */
  function followCursor() {
    if (record.loop || dragging || !usable() || document.activeElement === ui.name) return;
    const id = regionAtCursor(record.markers, time)?.id ?? null;
    if (id === record.currentId) return;
    record.currentId = id;
    activeId = id ?? activeId;
    save();
    renderAll();
  }

  function tick() {
    reclaimKeys();
    if (!player || !ready) return;
    const now = performance.now();

    const total = player.getDuration();
    if (total > 0 && total !== duration) {
      duration = total;
      renderAll();
    }
    // 유튜브 화면 안의 음량 조절을 따라간다. 방금 우리가 바꾼 값이 반영될 시간은 준다.
    if (started && now - volumeTouchedAt > 1000) {
      const level = player.getVolume();
      const muted = player.isMuted();
      if (level !== volume.level || muted !== volume.muted) {
        Object.assign(volume, { level, muted });
        saveVolume(store, volume);
        renderVolume();
      }
    }
    const refused = state === State.PLAYING ? rateSync?.check(now) : null;
    if (refused) rememberRate(refused);
    followCursor();
    if (now < settleUntil || !started) return;
    if (!reportsTime(state)) {
      sampledAt = now;
      return;
    }

    const previous = time;
    const elapsed = (now - sampledAt) / 1000;
    time = player.getCurrentTime();
    sampledAt = now;

    const region = current();
    if (
      region && record.loop && !dragging && state === State.PLAYING &&
      crossedEnd({ previous, current: time, end: region.end, elapsed, rate: record.rate })
    ) {
      repeat(region);
      return;
    }
    if (time !== previous) renderTime();
  }

  function onStateChange(next: number) {
    state = next;
    if (next === State.PLAYING) asked = true;
    if (next === State.PAUSED || next === State.ENDED) asked = false;
    if (next !== State.PLAYING && recorder) {
      recorder.flush();
      saveWave();
      renderSeek();
      renderMinis();
    }
    if (next === State.PLAYING && !started) {
      // 유튜브 화면의 재생 버튼으로 시작한 경우다. 고른 영역이 있으면 거기서 시작한다.
      started = true;
      const region = current();
      if (region && record.loop) seek(region.start);
    }
    if (next === State.PLAYING && player?.getPlaybackRate() !== record.rate) rateSync?.apply(record.rate, performance.now());
    if (next === State.ENDED && record.loop) {
      const region = current();
      if (region && region.end >= duration - 1) repeat(region);
    }
    const about = player?.getVideoData?.();
    if (about?.title) onTitle(about.title, about.author ?? '');
    renderPlay();
  }

  /** 유튜브 화면 안의 설정에서 속도를 바꾸면 따라간다. */
  function onRateChange(next: number) {
    const changed = state === State.PLAYING ? rateSync?.changed(next) : null;
    if (changed) rememberRate(changed);
  }

  function fail(message: string) {
    clearInterval(timer);
    player?.destroy();
    player = null;
    ready = false;
    failed = true;
    const text = document.createElement('p');
    text.setAttribute('role', 'alert');
    text.textContent = message;
    ui.video.replaceChildren(text);
    renderAll();
  }

  // ---------- 화면 ----------

  function renderAll() {
    renderList();
    renderStatus();
    renderSeek();
    renderTime();
    renderPlay();
    renderVolume();
    ui.speed.textContent = formatRate(record.rate);
    renderKnob(ui.rate, Math.round(record.rate * 100), RATE_KNOB);
    ui.rate.setAttribute('aria-disabled', String(!ready));
    ui.slower.disabled = !ready || record.rate <= MIN_RATE;
    ui.faster.disabled = !ready || record.rate >= MAX_RATE;
    ui.mark.disabled = !usable();
    ui.loop.setAttribute('aria-pressed', String(record.loop));
    root.classList.toggle('looping', record.loop && current() !== null);
  }

  function renderList() {
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset.region;
    const regions = regionsOf(record.markers);
    ui.regionCount.textContent = regions.length ? String(regions.length) : '';
    ui.noRegions.hidden = regions.length > 0;
    ui.list.replaceChildren(
      ...regions.map((region) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const label = document.createElement('span');
        const which = document.createElement('span');
        const range = document.createElement('small');
        const mini = svg('svg');
        which.className = 'which';
        for (const number of [region.number, region.number + 1]) {
          const badge = document.createElement('i');
          badge.textContent = String(number);
          which.append(badge);
        }
        if (region.name) {
          const name = document.createElement('b');
          name.textContent = region.name;
          which.append(name);
        }
        range.textContent = `${formatTime(region.start)} – ${formatTime(region.end)}`;
        label.append(which, range);
        mini.setAttribute('viewBox', `0 0 ${MINI.width} ${MINI.height}`);
        mini.setAttribute('aria-hidden', 'true');
        mini.append(svg('path'));
        button.append(label, mini);
        button.dataset.region = region.id;
        button.style.setProperty('--region', colorOf(region));
        button.setAttribute('aria-label', `${region.number}~${region.number + 1} ${region.name} ${range.textContent}`);
        if (region.id === record.currentId) {
          button.classList.add('current');
          button.setAttribute('aria-current', 'true');
        }
        button.addEventListener('click', () => jump(region.start));
        item.append(button);
        return item;
      }),
    );
    renderMinis();
    if (focusedId) ui.list.querySelector<HTMLElement>(`[data-region="${CSS.escape(focusedId)}"]`)?.focus();
  }

  /** 목록의 작은 파형만 고친다. 듣는 동안 목록을 통째로 다시 그리면 누르던 버튼이 사라진다. */
  function renderMinis() {
    const bars = wave && duration > 0 ? toBars(wave, wave.levels.length) : [];
    const paths = ui.list.querySelectorAll('path');
    regionsOf(record.markers).forEach((region, order) => {
      const levels = bars.length ? sliceBars(bars, region.start / duration, Math.min(region.end / duration, 1), MINI.bars) : [];
      const step = MINI.width / MINI.bars;
      paths[order]?.setAttribute('d', barPath(levels, step, MINI.height));
    });
  }

  function renderStatus() {
    const region = current();
    const count = record.markers.length;
    ui.region.hidden = !region;
    ui.repeats.hidden = !region;
    ui.message.hidden = region !== null;
    ui.saveError.hidden = !saveFailed;
    ui.count.textContent = `마커 ${count}`;
    if (region) {
      if (document.activeElement !== ui.name) ui.name.value = region.name;
      ui.name.placeholder = `${region.number}~${region.number + 1} 이름 붙이기`;
      ui.span.textContent = `${formatTime(region.start)} – ${formatTime(region.end)}`;
      ui.repeatCount.textContent = record.loop ? String((repeats.get(region.id) ?? 0) + 1) : '–';
      ui.repeatText.textContent = record.loop ? '번째 반복' : '반복 꺼짐';
    }
    if (failed) ui.message.textContent = '';
    else if (count === 0) ui.message.textContent = '연습할 곳마다 마커를 찍어줘';
    else if (count === 1) ui.message.textContent = '마커를 하나 더 찍으면 그 사이를 반복할 수 있어';
    else ui.message.textContent = '반복할 영역을 막대나 목록에서 골라줘';
  }

  function renderSeek() {
    const region = current();
    ui.range.hidden = !region || duration <= 0;
    if (region && duration > 0) {
      ui.range.style.left = `${(region.start / duration) * 100}%`;
      ui.range.style.width = `${((region.end - region.start) / duration) * 100}%`;
    }
    renderMarkers();
    renderScale();
    renderBlocks();
    renderWave();
  }

  /** 끄는 도중에 요소가 바뀌면 끌기가 끊기므로 마커마다 요소를 계속 쓴다. */
  function renderMarkers() {
    const shown = duration > 0 ? record.markers.filter((marker) => marker.time <= duration) : [];
    for (const [id, badge] of badges) {
      if (shown.some((marker) => marker.id === id)) continue;
      // 초점이 있던 번호를 떼면 blur가 바로 와서 이 함수가 또 불린다. 먼저 목록에서 빼야 두 번 떼지 않는다.
      badges.delete(id);
      badge.remove();
    }
    shown.forEach((marker, index) => {
      let badge = badges.get(marker.id);
      if (!badge) {
        badge = createBadge(marker.id);
        badges.set(marker.id, badge);
        // 나중에 넣은 마커도 Tab 키로 번호 순서대로 오가게 한다.
        ui.markers.insertBefore(badge, badges.get(shown[index + 1]?.id ?? '') ?? null);
      }
      const precise = dragging === marker.id || badge.matches(':focus-visible');
      badge.textContent = precise ? `${index + 1} ${formatTime(marker.time, true)}` : String(index + 1);
      badge.style.left = `${(marker.time / duration) * 100}%`;
      badge.classList.toggle('active', marker.id === activeId);
      // 이웃 번호와 겹치면 작게 그린다.
      const nearest = Math.min(...[shown[index - 1], shown[index + 1]].map((other) => (other ? Math.abs(other.time - marker.time) : Infinity)));
      const width = ui.seek.clientWidth;
      badge.classList.toggle('tight', (nearest / duration) * width < TIGHT);
      badge.classList.toggle('flip', (1 - marker.time / duration) * width < TIGHT);
      badge.setAttribute('aria-label', `마커 ${index + 1}, ${formatTime(marker.time, true)}`);
    });
    renderMenu();
  }

  function renderScale() {
    const width = ui.seek.clientWidth;
    let lines = '';
    const labels = duration > 0 ? [label(0)] : [];
    for (const tick of ticksFor(duration, width)) {
      lines += `M${Math.round((tick.time / duration) * width) + 0.5} 20v${tick.labeled ? -15 : -6}`;
      if (tick.labeled) labels.push(label(tick.time));
    }
    if (duration > 0) lines += 'M.5 20v-15';
    ui.ticks.setAttribute('d', lines);
    ui.labels.replaceChildren(...labels);
  }

  function renderBlocks() {
    const width = ui.seek.clientWidth;
    ui.blocks.replaceChildren(
      ...regionsOf(record.markers)
        .filter((region) => duration > 0 && region.start < duration)
        .map((region) => {
          const block = document.createElement('span');
          const share = (Math.min(region.end, duration) - region.start) / duration;
          block.style.left = `${(region.start / duration) * 100}%`;
          block.style.width = `${share * 100}%`;
          block.style.setProperty('--region', colorOf(region));
          block.classList.toggle('current', region.id === record.currentId);
          if (share * width > NAME_SPACE) block.textContent = region.name;
          return block;
        }),
    );
  }

  /** 막대를 가운데에 맞춰 세운 선. 못 들은 칸은 비워 둔다. */
  function barPath(levels: readonly (number | null)[], step: number, height: number, shown: (index: number) => boolean = () => true) {
    return levels
      .map((level, index) => {
        if (level === null || !shown(index)) return '';
        const size = Math.max(1, level * (height - 4));
        return `M${(index + 0.5) * step} ${(height - size) / 2}v${size}`;
      })
      .join('');
  }

  /** 영역마다 그 색으로, 영역 밖은 회색으로 그린다. */
  function renderWave() {
    const height = ui.wave.clientHeight;
    const bars = wave && duration > 0 ? toBars(wave, Math.floor(ui.seek.clientWidth / BAR_WIDTH)) : [];
    const regions = regionsOf(record.markers);
    const owners = bars.map((_, index) => regionAt(record.markers, ((index + 0.5) / bars.length) * duration)?.id);
    const path = (region: Region | null) => {
      const element = svg('path');
      element.setAttribute('d', barPath(bars, BAR_WIDTH, height, (index) => owners[index] === region?.id));
      if (region) {
        element.classList.add('region-wave');
        element.classList.toggle('current', region.id === record.currentId);
        element.style.setProperty('--region', colorOf(region));
      }
      return element;
    };
    ui.wave.replaceChildren(path(null), ...regions.map(path));
  }

  /** 파형을 못 그리고 있을 때만 이유와 켜는 방법을 보여준다. */
  function renderShare() {
    const shared = tabAudioState();
    const silent = volume.muted || volume.level === 0;
    ui.share.hidden = !canShareTabAudio() || wave?.complete === true || (shared === 'on' && !silent);
    ui.share.disabled = shared === 'on' || shared === 'asking';
    ui.shareText.textContent =
      shared === 'on' ? '소리가 꺼져 있으면 파형이 안 그려져' : shared === 'no-audio' ? '탭 오디오를 켜고 다시 허용하기' : '파형 켜기';
    // 좁은 화면에서는 아이콘만 보인다.
    ui.share.setAttribute('aria-label', ui.shareText.textContent);
    ui.share.title = `${ui.shareText.textContent}. 이 탭 공유를 허용하면 듣는 만큼 막대에 파형이 그려져`;
  }

  function label(at: number) {
    const span = document.createElement('span');
    span.textContent = formatTime(at);
    span.style.left = `${(at / duration) * 100}%`;
    return span;
  }

  function renderTime() {
    const ratio = duration > 0 ? Math.min(time / duration, 1) : 0;
    ui.head.style.left = `${ratio * 100}%`;
    const text = formatTime(time);
    if (ui.now.textContent !== text) ui.now.textContent = text;
  }

  function renderPlay() {
    const playing = isPlaying(state, asked);
    ui.play.classList.toggle('playing', playing);
    ui.play.setAttribute('aria-label', playing ? '멈춤' : '재생');
    ui.play.disabled = !ready;
    for (const button of [ui.previous, ui.back, ui.forward]) button.disabled = !usable();
    ui.next.disabled = !usable() || record.markers.length === 0;
    ui.total.textContent = duration > 0 ? `전체 ${formatTime(duration)}` : '';
    ui.lengthText.textContent = formatTime(duration);
    ui.length.hidden = duration <= 0;
  }

  function renderVolume() {
    const level = volume.muted ? 0 : volume.level;
    renderKnob(ui.volume, level, VOLUME_KNOB);
    ui.level.textContent = String(level);
    ui.mute.classList.toggle('muted', level === 0);
    ui.mute.setAttribute('aria-pressed', String(volume.muted));
    renderShare();
  }

  // ---------- 입력 ----------

  const on = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void) =>
    target.addEventListener(type, handler, { signal });

  const timeAt = (clientX: number) => {
    const box = ui.seek.getBoundingClientRect();
    return ((clientX - box.left) / box.width) * duration;
  };

  function toggleLoop() {
    record.loop = !record.loop;
    save();
    renderAll();
  }

  function toggleMute() {
    if (volume.level === 0) Object.assign(volume, { level: 50, muted: false });
    else volume.muted = !volume.muted;
    applyVolume();
  }

  on(ui.play, 'click', togglePlay);
  on(ui.previous, 'click', () => step(-1));
  on(ui.back, 'click', () => skip(-SKIP));
  on(ui.forward, 'click', () => skip(SKIP));
  on(ui.next, 'click', () => step(1));
  on(ui.loop, 'click', toggleLoop);
  on(ui.mark, 'click', mark);
  on(ui.slower, 'click', () => setRate(stepRate(record.rate, -1)));
  on(ui.faster, 'click', () => setRate(stepRate(record.rate, 1)));
  on(ui.mute, 'click', toggleMute);
  bindKnob(ui.rate, RATE_KNOB, () => Math.round(record.rate * 100), (next) => setRate(next / 100), signal);
  bindKnob(
    ui.volume,
    VOLUME_KNOB,
    () => (volume.muted ? 0 : volume.level),
    (level) => {
      Object.assign(volume, { level, muted: false });
      applyVolume();
    },
    signal,
  );
  on(ui.share, 'click', () => void shareTabAudio());
  onTabAudioChange(renderShare, signal);

  on(ui.name, 'change', () => {
    const marker = record.markers.find(({ id }) => id === record.currentId);
    if (!marker) return;
    marker.name = ui.name.value.trim();
    ui.name.value = marker.name;
    save();
    renderAll();
  });
  on(ui.name, 'keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') ui.name.value = current()?.name ?? '';
    if (event.key === 'Enter' || event.key === 'Escape') ui.name.blur();
  });

  on(ui.seek, 'pointerdown', (event) => {
    if (event.button !== 0 || !usable() || (event.target as Element).closest('.marker, .marker-menu')) return;
    ui.seek.setPointerCapture(event.pointerId);
    dragging = 'head';
    seek(timeAt(event.clientX));
  });
  on(ui.seek, 'pointermove', (event) => {
    if (dragging === 'head') seek(timeAt(event.clientX));
  });
  on(ui.seek, 'lostpointercapture', () => {
    if (dragging !== 'head') return;
    dragging = null;
    jump(time);
  });

  /** 초점은 옮기지 않는다. 번호를 누른 뒤 스페이스바를 누르면 메뉴의 버튼이 아니라 재생이 눌려야 한다. */
  function openMenu(id: string) {
    menuId = id;
    renderMenu();
  }

  function closeMenu() {
    menuId = null;
    ui.menu.hidden = true;
  }

  /** 메뉴는 번호 바로 밑, 막대 위에 연다. 막대 끝에서는 안쪽으로 밀고 꼬리만 번호를 가리키게 한다. */
  function renderMenu() {
    if (!menuId) return;
    const index = record.markers.findIndex((marker) => marker.id === menuId);
    const marker = record.markers[index];
    if (!marker || duration <= 0) {
      closeMenu();
      return;
    }
    ui.menu.hidden = false;
    ui.menu.setAttribute('aria-label', `마커 ${index + 1}`);
    ui.menuTime.textContent = formatTime(marker.time, true);
    ui.menuRemoveText.textContent = `마커 ${index + 1} 지우기`;
    const x = (marker.time / duration) * ui.seek.clientWidth;
    const left = Math.max(0, Math.min(x - 10, ui.seek.clientWidth - ui.menu.offsetWidth));
    ui.menu.style.left = `${left}px`;
    ui.menu.style.setProperty('--tip', `${Math.max(6, Math.min(x - left + 4, ui.menu.offsetWidth - 20))}px`);
  }

  on(ui.menuRemove, 'click', () => {
    const id = menuId;
    closeMenu();
    removeMarker(id);
  });
  on(ui.menu, 'contextmenu', (event) => event.preventDefault());
  // 메뉴 밖을 누르면 닫는다. 유튜브 화면을 누른 것은 여기로 오지 않아 reclaimKeys에서 닫는다.
  document.addEventListener('pointerdown', (event) => !ui.menu.contains(event.target as Node) && closeMenu(), { signal, capture: true });

  function createBadge(id: string) {
    const badge = document.createElement('button');
    badge.className = 'marker';
    badge.title = '누르면 이동하고 메뉴 열기, 끌면 옮기기';
    let offset = 0;
    let startX = 0;
    let moved = false;
    const markerTime = () => record.markers.find((marker) => marker.id === id)?.time ?? 0;
    const move = (to: number) => {
      record.markers = moveMarker(record.markers, id, to, duration);
      renderAll();
    };
    on(badge, 'pointerdown', (event) => {
      if (event.button !== 0) return;
      badge.setPointerCapture(event.pointerId);
      // 어디를 잡든 마커가 튀지 않게 잡은 위치와의 차이를 기억한다.
      offset = markerTime() - timeAt(event.clientX);
      startX = event.clientX;
      moved = false;
      dragging = id;
    });
    on(badge, 'pointermove', (event) => {
      if (dragging !== id) return;
      // 누르기만 했는데 손이 조금 떨려 옮겨지지 않게 한다.
      moved ||= Math.abs(event.clientX - startX) > 3;
      if (moved) move(timeAt(event.clientX) + offset);
    });
    on(badge, 'lostpointercapture', () => {
      if (dragging !== id) return;
      dragging = null;
      activeId = id;
      if (moved) finishMove(id);
      else {
        jump(markerTime());
        openMenu(id);
      }
    });
    on(badge, 'contextmenu', (event) => {
      event.preventDefault();
      // 휴대폰에서 끌다가 오래 눌러도 이 이벤트가 온다.
      if (dragging === id && moved) return;
      dragging = null;
      openMenu(id);
    });
    on(badge, 'keydown', (event) => {
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (event.key === 'Enter') jump(markerTime());
      else if (event.key === 'Delete') removeMarker(id);
      else if (direction !== 0 && event.shiftKey) {
        activeId = id;
        move(markerTime() + direction * 0.1);
        finishMove(id);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    });
    on(badge, 'focus', renderMarkers);
    on(badge, 'blur', renderMarkers);
    return badge;
  }

  /** 고른 영역의 시작 마커를 옮겼으면 새 위치부터 들려준다. */
  function finishMove(id: string) {
    save();
    renderAll();
    if (started && record.loop && record.currentId === id) seek(current()?.start ?? time);
    else stayInRegion();
  }

  // 안내를 띄워 둔 채 키를 눌러 볼 수 있게, 바깥을 눌러도 닫지 않는다.
  function toggleKeys(opened: boolean) {
    ui.keys.hidden = !opened;
    ui.keysOpen.setAttribute('aria-expanded', String(opened));
  }
  on(ui.keysOpen, 'click', () => toggleKeys(Boolean(ui.keys.hidden)));
  on(ui.keysClose, 'click', () => toggleKeys(false));

  const shortcuts: Record<string, () => void> = {
    Space: togglePlay,
    KeyM: mark,
    KeyL: toggleLoop,
    KeyS: toggleMute,
    ArrowLeft: () => skip(-SKIP),
    ArrowRight: () => skip(SKIP),
    Comma: () => step(-1),
    Period: () => step(1),
    ArrowDown: () => ready && setRate(stepRate(record.rate, -1)),
    ArrowUp: () => ready && setRate(stepRate(record.rate, 1)),
  };
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        toggleKeys(false);
        closeMenu();
      }
      if (event.key === 'Tab') tabbedAt = performance.now();
      const target = event.target as Element;
      const action = shortcuts[event.code];
      if (!action || event.ctrlKey || event.metaKey || event.altKey || target.closest('input')) return;
      if (event.code === 'Space' && target.closest('button:not(.marker), a')) return;
      if (event.repeat && !event.code.startsWith('Arrow')) return;
      event.preventDefault();
      action();
    },
    { signal },
  );

  // 마우스로 누른 버튼에 초점이 남으면 스페이스바가 재생 대신 그 버튼을 또 누른다. 키보드로 누른 경우(detail이 0)는 초점을 지킨다.
  on(root, 'click', (event) => {
    // 누르는 사이 목록이 다시 그려져 초점이 새 버튼으로 옮겨 갔을 수 있어 지금 초점을 본다.
    const focused = document.activeElement;
    if (event.detail > 0 && focused instanceof HTMLButtonElement && !focused.matches('.marker')) focused.blur();
  });

  // ---------- 시작 ----------

  const resize = new ResizeObserver(() => {
    renderSeek();
    renderTime();
  });
  resize.observe(ui.seek);
  toggleKeys(false);
  const timer = setInterval(tick, TICK);
  const waveTimer = setInterval(listen, LISTEN_EVERY);

  const mount = document.createElement('div');
  ui.video.replaceChildren(mount);
  renderAll();

  // 링크나 북마크를 눌러 들어왔으면 바로 묻는다. 허용 창은 무언가를 누른 직후에만 띄울 수 있다.
  if (shouldAsk() && navigator.userActivation?.isActive) void shareTabAudio();

  createPlayer(mount, videoId, {
    onReady() {
      if (signal.aborted || !player) return;
      ready = true;
      rateSync = new RateSync(player);
      rateSync.apply(record.rate, performance.now());
      applyVolume();
      onStateChange(state);
      tick();
      renderAll();
    },
    onStateChange: ({ data }) => !signal.aborted && onStateChange(data),
    onPlaybackRateChange: ({ data }) => !signal.aborted && onRateChange(data),
    onError: ({ data }) => !signal.aborted && fail(describeError(data)),
  }).then(
    (created) => {
      if (signal.aborted) created.destroy();
      else player = created;
    },
    () => !signal.aborted && fail('유튜브에 연결하지 못했어. 인터넷 연결이나 광고 차단 설정을 확인하고 새로고침해줘.'),
  );

  return () => {
    abort.abort();
    clearInterval(timer);
    clearInterval(waveTimer);
    recorder?.flush();
    saveWave();
    resize.disconnect();
    player?.destroy();
    ui.video.replaceChildren();
    // 화면 요소는 다음 곡이 이어 쓰므로 이 곡이 넣은 마커와 열린 메뉴를 치운다.
    ui.markers.replaceChildren();
    closeMenu();
  };
}

