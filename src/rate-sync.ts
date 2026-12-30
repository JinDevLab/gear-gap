interface RatePlayer {
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
}

/** 속도를 바꾼 뒤 유튜브의 늦은 알림이 모두 도착할 때까지 기다리는 시간 */
const SETTLE = 1000;

/**
 * 우리가 정한 속도와 플레이어의 속도를 맞춘다.
 * 빠르게 여러 번 바꾸면 앞선 값의 알림이 늦게 와서, 그걸 믿으면 속도가 되돌아간다.
 */
export class RateSync {
  private wanted = 1;
  private changedAt = 0;
  private pending = false;
  private retried = false;
  /** 재생 중이 아닐 때 보낸 속도라 실제로 먹었는지 믿을 수 없다. */
  private unsure = false;

  constructor(private readonly player: RatePlayer) {}

  apply(rate: number, now: number, playing = true): void {
    this.wanted = rate;
    this.changedAt = now;
    this.pending = true;
    this.retried = false;
    this.unsure = !playing;
    this.player.setPlaybackRate(rate);
  }

  /**
   * 재생이 시작될 때마다 부른다.
   * 재생 전에 보낸 속도는 플레이어가 받았다고 알려주면서 실제로는 원래 속도로 재생하기도 한다.
   * 이미 그 속도인 줄 알아 같은 값은 무시하므로 다른 값을 거쳐서 보낸다.
   */
  started(rate: number, now: number): void {
    if (this.unsure) this.player.setPlaybackRate(rate === 1 ? 1.25 : 1);
    else if (this.player.getPlaybackRate() === rate) return;
    this.apply(rate, now);
  }

  /** 유튜브 메뉴에서 바꾼 속도면 그 값을, 우리가 바꾼 결과면 null을 돌려준다. */
  changed(rate: number): number | null {
    if (this.pending || rate === this.wanted) return null;
    this.wanted = rate;
    return rate;
  }

  /** 재생 중에 계속 부른다. 한 번 더 시도해도 플레이어가 다른 속도를 쓰면 그 값을 돌려준다. */
  check(now: number): number | null {
    if (!this.pending || now - this.changedAt < SETTLE) return null;
    const actual = this.player.getPlaybackRate();
    if (actual !== this.wanted && !this.retried) {
      this.retried = true;
      this.changedAt = now;
      this.player.setPlaybackRate(this.wanted);
      return null;
    }
    this.pending = false;
    return this.changed(actual);
  }
}
