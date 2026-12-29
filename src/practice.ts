import { MAX_RATE, MIN_RATE, formatRate, stepRate } from './rate';
import { crossedEnd, markEnd, markStart, moveEnd, moveStart, nextName, rangeFrom, type Section } from './section';
import { openScan } from './scan-window';
import { ticksFor } from './scale';
import { loadRecord, loadVolume, loadWaveform, safeLocalStorage, saveRecord, saveVolume, waveformKey } from './storage';
import { canCaptureTab } from './tab-audio';
import { layoutTags } from './tag-layout';
import { formatTime } from './time';
import { coverage, toBars } from './waveform';
import { State, createPlayer, describeError, type YouTubePlayer } from './youtube-player';

const TICK = 50;
/** 이동 명령을 보낸 직후에는 플레이어가 옛 위치를 알려줄 수 있어 이 시간 동안 끝점 판정을 쉰다. */
const SEEK_SETTLE = 400;
const SKIP = 5;
/** style.css의 .grip 너비와 같다. */
const GRIP_WIDTH = 18;
/** 파형 막대 하나와 사이 틈을 더한 너비 */
const BAR_WIDTH = 4;
/** 파형 따는 창이 이 시간 넘게 소식이 없으면 멈춘 것으로 본다. */
const SCAN_QUIET = 5000;

type Edge = 'start' | 'end';

const root = document.querySelector<HTMLElement>('#practice')!;
const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;

const ui = {
  video: $('.video'),
  list: $('.sections'),
  add: $<HTMLButtonElement>('.add'),
  undo: $<HTMLButtonElement>('.undo'),
  name: $<HTMLInputElement>('.name'),
  status: $('.status'),
  remove: $<HTMLButtonElement>('.remove'),
  seek: $('.seek'),
  range: $('.range'),
  grips: { start: $<HTMLButtonElement>('.grip.a'), end: $<HTMLButtonElement>('.grip.z') },
  tags: { start: $('.tag.a'), end: $('.tag.z') },
  head: $('.head'),
  now: $('.t.cur'),
  labels: $('.labels'),
  blocks: $('.blocks'),
  scan: $<HTMLButtonElement>('.scan-open'),
  wave: { outside: $('.wave .outside'), inside: $('.wave .inside') },
  ticks: { outside: $('.ticks .outside'), inside: $('.ticks .inside') },
  markStart: $<HTMLButtonElement>('.mark-start'),
  markEnd: $<HTMLButtonElement>('.mark-end'),
  restart: $<HTMLButtonElement>('.restart'),
  play: $<HTMLButtonElement>('.play'),
  loop: $<HTMLButtonElement>('.loop'),
  slower: $<HTMLButtonElement>('.slower'),
  faster: $<HTMLButtonElement>('.faster'),
  speed: $('.speed'),
  mute: $<HTMLButtonElement>('.mute'),
  volume: $<HTMLInputElement>('.volume input'),
};

/** 영상 하나로 연습을 시작한다. 돌려준 함수를 부르면 플레이어와 이벤트를 모두 정리한다. */
export function openPractice(videoId: string, onTitle: (title: string) => void): () => void {
  const store = safeLocalStorage();
  const record = loadRecord(store, videoId);
  const volume = loadVolume(store);
  let wave = loadWaveform(store, videoId);
  let scanTimer = 0;
  const abort = new AbortController();
  const { signal } = abort;

  let player: YouTubePlayer | null = null;
  let ready = false;
  let failed = false;
  let started = false;
  let state = -1;
  let duration = 0;
  let sampledAt = performance.now();
  let settleUntil = 0;
  let volumeTouchedAt = 0;
  let dragging: Edge | null = null;
  let deleted: { section: Section; index: number } | null = null;
  let saveFailed = false;
  const repeats = new Map<string, number>();

  const current = () => record.sections.find((section) => section.id === record.currentId) ?? null;
  const rate = () => current()?.rate ?? record.rate;
  const usable = () => ready && duration > 0;
  // 저장된 구간이 있으면 재생 위치도 그 시작점에서 기다린다.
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

  function togglePlay() {
    if (!player || !ready) return;
    if (state === State.PLAYING || state === State.BUFFERING) {
      player.pauseVideo();
      return;
    }
    const section = current();
    if (section && record.loop && (!started || state === State.ENDED)) seek(section.start);
    player.playVideo();
  }

  function setRate(next: number) {
    const section = current();
    if (section) section.rate = next;
    else record.rate = next;
    save();
    player?.setPlaybackRate(next);
    renderAll();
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

  // ---------- 구간 ----------

  function addSection(range: Pick<Section, 'start' | 'end'>) {
    const section: Section = { id: crypto.randomUUID(), name: nextName(record.sections), rate: rate(), ...range };
    record.sections.push(section);
    record.currentId = section.id;
    deleted = null;
  }

  function mark(edge: Edge) {
    if (!usable()) return;
    const section = current();
    const range = edge === 'start' ? markStart(section, time, duration) : markEnd(section, time, duration);
    if (section) {
      Object.assign(section, range);
      repeats.delete(section.id);
    } else {
      addSection(range);
    }
    save();
    renderAll();
    if (edge === 'end' && record.loop) seek(range.start);
  }

  function moveEdge(edge: Edge, to: number) {
    const section = current();
    if (!section || !usable()) return;
    Object.assign(section, edge === 'start' ? moveStart(section, to) : moveEnd(section, to, duration));
    renderAll();
  }

  function select(section: Section) {
    record.currentId = section.id;
    save();
    player?.setPlaybackRate(section.rate);
    renderAll();
    seek(section.start);
  }

  function removeCurrent() {
    const index = record.sections.findIndex((section) => section.id === record.currentId);
    const [section] = index < 0 ? [] : record.sections.splice(index, 1);
    if (!section) return;
    deleted = { section, index };
    record.currentId = null;
    record.rate = section.rate;
    save();
    renderAll();
  }

  function undoRemove() {
    if (!deleted) return;
    record.sections.splice(deleted.index, 0, deleted.section);
    record.currentId = deleted.section.id;
    deleted = null;
    save();
    player?.setPlaybackRate(rate());
    renderAll();
  }

  function repeat(section: Section) {
    repeats.set(section.id, (repeats.get(section.id) ?? 0) + 1);
    seek(section.start);
    renderStatus();
  }

  // ---------- 재생 위치 확인 ----------

  function tick() {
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
    if (now < settleUntil || !started) return;

    const previous = time;
    const elapsed = (now - sampledAt) / 1000;
    time = player.getCurrentTime();
    sampledAt = now;

    const section = current();
    if (
      section && record.loop && !dragging && state === State.PLAYING &&
      crossedEnd({ previous, current: time, end: section.end, elapsed, rate: rate() })
    ) {
      repeat(section);
      return;
    }
    if (time !== previous) renderTime();
  }

  function onStateChange(next: number) {
    state = next;
    if (next === State.PLAYING && !started) {
      // 유튜브 화면의 재생 버튼으로 시작한 경우다. 저장된 구간이 있으면 거기서 시작한다.
      started = true;
      const section = current();
      if (section && record.loop) seek(section.start);
    }
    if (next === State.PLAYING && player && player.getPlaybackRate() !== rate()) player.setPlaybackRate(rate());
    if (next === State.ENDED && record.loop) {
      const section = current();
      if (section && section.end >= duration - 1) repeat(section);
    }
    const title = player?.getVideoData?.()?.title;
    if (title) onTitle(title);
    renderPlay();
  }

  /** 유튜브 화면 안의 설정에서 속도를 바꾸면 따라간다. */
  function onRateChange(next: number) {
    if (state !== State.PLAYING || next === rate()) return;
    const section = current();
    if (section) section.rate = next;
    else record.rate = next;
    save();
    renderAll();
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
    ui.speed.textContent = formatRate(rate());
    ui.slower.disabled = !ready || rate() <= MIN_RATE;
    ui.faster.disabled = !ready || rate() >= MAX_RATE;
    for (const button of [ui.add, ui.markStart, ui.markEnd]) button.disabled = !usable();
    ui.loop.setAttribute('aria-pressed', String(record.loop));
    ui.undo.hidden = !deleted;
    renderScan();
  }

  function renderList() {
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset.section;
    ui.list.replaceChildren(
      ...record.sections.map((section) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const label = document.createElement('span');
        const name = document.createElement('b');
        const range = document.createElement('small');
        const speed = document.createElement('em');
        name.textContent = section.name;
        range.textContent = `${formatTime(section.start)} – ${formatTime(section.end)}`;
        speed.textContent = formatRate(section.rate);
        label.append(name, range);
        button.append(label, speed);
        button.dataset.section = section.id;
        if (section.id === record.currentId) button.setAttribute('aria-current', 'true');
        button.addEventListener('click', () => select(section));
        item.append(button);
        return item;
      }),
    );
    if (focusedId) ui.list.querySelector<HTMLElement>(`[data-section="${CSS.escape(focusedId)}"]`)?.focus();
  }

  function renderStatus() {
    const section = current();
    ui.name.hidden = !section;
    ui.remove.hidden = !section;
    if (section && document.activeElement !== ui.name) ui.name.value = section.name;
    if (failed) ui.status.textContent = '';
    else if (saveFailed) ui.status.textContent = '브라우저가 저장을 막아서 이 구간은 창을 닫으면 사라져';
    else if (!section) ui.status.textContent = '연습할 곳에서 시작점과 끝점을 찍어줘';
    else ui.status.textContent = record.loop ? `${(repeats.get(section.id) ?? 0) + 1}번째 반복` : '반복 꺼짐';
  }

  function renderSeek() {
    const section = current();
    const visible = section !== null && duration > 0;
    ui.seek.classList.toggle('has-range', visible);
    renderScale(section);
    if (!section || !visible) return;

    const left = Math.min(section.start / duration, 1);
    const right = Math.min(section.end / duration, 1);
    ui.range.style.left = `${left * 100}%`;
    ui.range.style.width = `${(right - left) * 100}%`;

    for (const edge of ['start', 'end'] as const) {
      const grip = ui.grips[edge];
      // 0.1초씩 옮기는 동안에는 바뀌는 게 보이도록 소수 첫째 자리까지 적는다.
      const precise = dragging === edge || document.activeElement === grip;
      ui.tags[edge].textContent = `${edge === 'start' ? '시작' : '끝'} ${formatTime(section[edge], precise)}`;
      grip.setAttribute('aria-valuemin', '0');
      grip.setAttribute('aria-valuemax', duration.toFixed(1));
      grip.setAttribute('aria-valuenow', section[edge].toFixed(1));
      grip.setAttribute('aria-valuetext', formatTime(section[edge], true));
    }
    const width = ui.seek.clientWidth;
    const tags = layoutTags({
      startX: left * width,
      endX: right * width,
      startWidth: ui.tags.start.offsetWidth,
      endWidth: ui.tags.end.offsetWidth,
      min: 0,
      max: width,
      gap: 10,
    });
    ui.tags.start.style.left = `${tags.start}px`;
    ui.tags.end.style.left = `${tags.end}px`;
  }

  /** 눈금과 저장한 다른 구간을 그려 막대에서 어디쯤인지 알아보게 한다. */
  function renderScale(section: Section | null) {
    const width = ui.seek.clientWidth;
    const height = ui.seek.clientHeight;
    renderWave(section, width, height);
    const lines = { inside: '', outside: '' };
    const labels = duration > 0 ? [label(0, 'first')] : [];
    for (const tick of ticksFor(duration, width)) {
      // 파형이 있으면 작은 눈금은 파형과 섞여 보이므로 뺀다.
      if (wave && !tick.labeled) continue;
      const x = Math.round((tick.time / duration) * width) + 0.5;
      const inside = section !== null && tick.time > section.start && tick.time < section.end;
      lines[inside ? 'inside' : 'outside'] += `M${x} ${height}v${wave ? -6 : tick.labeled ? -16 : -7}`;
      if (tick.labeled) labels.push(label(tick.time, ''));
    }
    if (duration > 0) labels.push(label(duration, 'last'));
    ui.ticks.inside.setAttribute('d', lines.inside);
    ui.ticks.outside.setAttribute('d', lines.outside);
    ui.labels.replaceChildren(...labels);

    ui.blocks.replaceChildren(
      ...record.sections
        .filter((other) => other !== section && duration > 0 && other.start < duration)
        .map((other) => {
          const block = document.createElement('span');
          const share = (Math.min(other.end, duration) - other.start) / duration;
          block.style.left = `${(other.start / duration) * 100}%`;
          block.style.width = `${share * 100}%`;
          // 바로 앞이 지금 구간이면 끝 손잡이에 가리는 만큼 이름을 민다.
          const covered = section ? ((section.end - other.start) / duration) * width + GRIP_WIDTH : 0;
          const indent = covered > 0 && other.start >= section!.start ? covered : 0;
          block.style.paddingLeft = `${indent + 8}px`;
          if (share * width - indent > 40) block.textContent = other.name;
          return block;
        }),
    );
  }

  function renderWave(section: Section | null, width: number, height: number) {
    const lines = { inside: '', outside: '' };
    const bars = wave && duration > 0 ? toBars(wave, Math.floor(width / BAR_WIDTH)) : [];
    bars.forEach((level, index) => {
      if (level === null) return;
      const at = ((index + 0.5) / bars.length) * duration;
      const inside = section !== null && at >= section.start && at < section.end;
      const size = Math.max(2, level * (height - 10));
      lines[inside ? 'inside' : 'outside'] += `M${index * BAR_WIDTH + BAR_WIDTH / 2} ${(height - size) / 2}v${size}`;
    });
    ui.wave.inside.setAttribute('d', lines.inside);
    ui.wave.outside.setAttribute('d', lines.outside);
  }

  function renderScan() {
    const scanning = scanTimer !== 0;
    ui.scan.hidden = !canCaptureTab() || wave?.complete === true;
    ui.scan.disabled = scanning;
    ui.scan.textContent = scanning && wave ? `파형 따는 중 ${Math.round(coverage(wave) * 100)}%` : '파형 따기';
  }

  function label(at: number, className: string) {
    const span = document.createElement('span');
    span.className = `t ${className}`;
    span.textContent = formatTime(at);
    span.style.left = `${(at / duration) * 100}%`;
    return span;
  }

  function renderTime() {
    const ratio = duration > 0 ? Math.min(time / duration, 1) : 0;
    ui.head.style.left = `${ratio * 100}%`;
    const text = formatTime(time);
    if (ui.now.textContent !== text) ui.now.textContent = text;

    const width = ui.seek.clientWidth;
    const half = ui.now.offsetWidth / 2;
    const x = Math.min(Math.max(ratio * width, half), width - half);
    ui.now.style.left = `${x}px`;
    // 현재 시간과 겹치는 눈금 숫자는 숨긴다.
    const box = ui.now.getBoundingClientRect();
    for (const other of ui.labels.children as HTMLCollectionOf<HTMLElement>) {
      const { left, right } = other.getBoundingClientRect();
      other.style.visibility = left < box.right + 6 && right > box.left - 6 ? 'hidden' : '';
    }
  }

  function renderPlay() {
    const playing = state === State.PLAYING || state === State.BUFFERING;
    ui.play.classList.toggle('playing', playing);
    ui.play.setAttribute('aria-label', playing ? '멈춤' : '재생');
    ui.play.disabled = !ready;
    ui.restart.disabled = !usable();
  }

  function renderVolume() {
    const level = volume.muted ? 0 : volume.level;
    ui.volume.value = String(level);
    ui.volume.style.setProperty('--level', `${level}%`);
    ui.volume.setAttribute('aria-valuetext', `${level}%`);
    ui.mute.classList.toggle('muted', level === 0);
    ui.mute.setAttribute('aria-pressed', String(volume.muted));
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

  function restart() {
    seek(current()?.start ?? 0);
  }

  function toggleMute() {
    if (volume.level === 0) Object.assign(volume, { level: 50, muted: false });
    else volume.muted = !volume.muted;
    applyVolume();
  }

  on(ui.play, 'click', togglePlay);
  on(ui.restart, 'click', restart);
  on(ui.loop, 'click', toggleLoop);
  on(ui.markStart, 'click', () => mark('start'));
  on(ui.markEnd, 'click', () => mark('end'));
  on(ui.slower, 'click', () => setRate(stepRate(rate(), -1)));
  on(ui.faster, 'click', () => setRate(stepRate(rate(), 1)));
  on(ui.mute, 'click', toggleMute);
  on(ui.volume, 'input', () => {
    Object.assign(volume, { level: ui.volume.valueAsNumber, muted: false });
    applyVolume();
  });
  on(ui.add, 'click', () => {
    if (!usable()) return;
    addSection(rangeFrom(time, duration));
    save();
    renderAll();
  });
  on(ui.scan, 'click', () => openScan(videoId));
  // 파형 따는 창이 저장할 때마다 받아서 막대를 채운다.
  addEventListener(
    'storage',
    (event) => {
      if (event.key !== waveformKey(videoId)) return;
      wave = loadWaveform(store, videoId);
      clearTimeout(scanTimer);
      scanTimer = 0;
      if (wave && !wave.complete && !wave.skipped) {
        scanTimer = window.setTimeout(() => {
          scanTimer = 0;
          renderScan();
        }, SCAN_QUIET);
      }
      renderScan();
      renderSeek();
    },
    { signal },
  );
  on(ui.undo, 'click', undoRemove);
  on(ui.remove, 'click', removeCurrent);

  on(ui.name, 'change', () => {
    const section = current();
    const name = ui.name.value.trim();
    if (section && name) {
      section.name = name;
      save();
    }
    ui.name.value = section?.name ?? '';
    renderList();
  });
  on(ui.name, 'keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) ui.name.blur();
  });

  on(ui.seek, 'pointerdown', (event) => {
    if (event.button !== 0 || !usable() || (event.target as Element).closest('.grip')) return;
    ui.seek.setPointerCapture(event.pointerId);
    seek(timeAt(event.clientX));
  });
  on(ui.seek, 'pointermove', (event) => {
    if (ui.seek.hasPointerCapture(event.pointerId)) seek(timeAt(event.clientX));
  });

  for (const edge of ['start', 'end'] as const) {
    const grip = ui.grips[edge];
    let offset = 0;
    on(grip, 'pointerdown', (event) => {
      const section = current();
      if (event.button !== 0 || !section) return;
      grip.setPointerCapture(event.pointerId);
      // 손잡이의 어디를 잡든 구간이 튀지 않게 잡은 위치와의 차이를 기억한다.
      offset = section[edge] - timeAt(event.clientX);
      dragging = edge;
      renderSeek();
    });
    on(grip, 'pointermove', (event) => {
      if (dragging === edge) moveEdge(edge, timeAt(event.clientX) + offset);
    });
    on(grip, 'lostpointercapture', () => {
      if (dragging !== edge) return;
      dragging = null;
      finishMove(edge);
    });
    on(grip, 'keydown', (event) => {
      const section = current();
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (!section || direction === 0) return;
      event.preventDefault();
      event.stopPropagation();
      moveEdge(edge, section[edge] + direction * (event.shiftKey ? 1 : 0.1));
      finishMove(edge);
    });
    on(grip, 'focus', renderSeek);
    on(grip, 'blur', renderSeek);
  }

  /** 시작점을 옮겼으면 새 시작점부터 들려주고, 끝점은 재생 위치가 구간 밖으로 밀려났을 때만 돌아간다. */
  function finishMove(edge: Edge) {
    const section = current();
    if (!section) return;
    save();
    renderAll();
    if (started && record.loop && (edge === 'start' || time >= section.end)) seek(section.start);
  }

  const shortcuts: Record<string, () => void> = {
    Space: togglePlay,
    KeyA: () => mark('start'),
    KeyB: () => mark('end'),
    KeyL: toggleLoop,
    KeyM: toggleMute,
    ArrowLeft: () => seek(time - SKIP),
    ArrowRight: () => seek(time + SKIP),
    Minus: () => ready && setRate(stepRate(rate(), -1)),
    Equal: () => ready && setRate(stepRate(rate(), 1)),
  };
  document.addEventListener(
    'keydown',
    (event) => {
      const target = event.target as Element;
      const action = shortcuts[event.code];
      if (!action || event.ctrlKey || event.metaKey || event.altKey || target.closest('input')) return;
      if (event.code === 'Space' && target.closest('button:not(.grip), a')) return;
      if (event.repeat && !['ArrowLeft', 'ArrowRight', 'Minus', 'Equal'].includes(event.code)) return;
      event.preventDefault();
      action();
    },
    { signal },
  );

  // 마우스로 누른 버튼에 초점이 남으면 스페이스바가 재생 대신 그 버튼을 또 누른다. 키보드로 누른 경우(detail이 0)는 초점을 지킨다.
  on(root, 'click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button:not(.grip)');
    if (event.detail > 0) button?.blur();
  });
  on(ui.volume, 'pointerup', () => ui.volume.blur());

  // ---------- 시작 ----------

  const resize = new ResizeObserver(() => {
    renderSeek();
    renderTime();
  });
  resize.observe(ui.seek);
  const timer = setInterval(tick, TICK);

  const mount = document.createElement('div');
  ui.video.replaceChildren(mount);
  renderAll();

  createPlayer(mount, videoId, {
    onReady() {
      if (signal.aborted || !player) return;
      ready = true;
      player.setPlaybackRate(rate());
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
    clearTimeout(scanTimer);
    resize.disconnect();
    player?.destroy();
    ui.video.replaceChildren();
  };
}

