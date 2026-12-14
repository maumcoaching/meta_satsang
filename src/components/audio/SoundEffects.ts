// Web Audio API 기반 산사 힐링 사운드 신시사이저 & 법당 공간 음향(Spatial Chant BGM) 엔진

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private ambientInterval: number | null = null;
  private chantGain: GainNode | null = null;
  private lastTargetGain: number = 0;
  private unlockListenersBound: boolean = false;

  private initCtx() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  // 브라우저 오디오 자동재생 잠금 해제
  private bindUnlockListeners() {
    if (this.unlockListenersBound) return;
    this.unlockListenersBound = true;

    const unlock = () => {
      this.initCtx();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('touchstart', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private ensureChantPlaying() {
    // 법당 진언 배경음 비활성화 상태 (요청으로 꺼짐)
  }

  // 법당 진언 배경음 비활성화 상태 (요청으로 진언 소리 꺼짐)
  public updateTempleChantSpatial(_playerX: number, _playerZ: number) {
    if (this.chantGain && this.ctx) {
      this.chantGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  // 음소거 토글
  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.isMuted && this.ambientInterval) {
      clearInterval(this.ambientInterval);
      this.ambientInterval = null;
    } else if (!this.isMuted && !this.ambientInterval) {
      this.startAmbientChimes();
    }

    if (this.chantGain && this.ctx) {
      this.chantGain.gain.setTargetAtTime(
        this.isMuted ? 0 : this.lastTargetGain,
        this.ctx.currentTime,
        0.1
      );
    }
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // 1. 목탁 소리 (Moktak / Woodblock)
  public playMoktak() {
    if (this.isMuted) return;
    this.initCtx();
    this.ensureChantPlaying();
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(860, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.08);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, t);
    filter.Q.setValueAtTime(3.5, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.4, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(t);
    osc.stop(t + 0.13);
  }

  // 2. 범종 / 싱잉볼 소리 (Temple Bell / Singing Bowl)
  public playSingingBowl() {
    if (this.isMuted) return;
    this.initCtx();
    this.ensureChantPlaying();
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    const baseFreq = 220;
    const harmonics = [1, 2.76, 5.4, 8.9];
    const gains = [0.25, 0.12, 0.05, 0.02];

    harmonics.forEach((h, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * h, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(gains[i], t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(t);
      osc.stop(t + 4.6);
    });
  }

  // 3. 은은한 풍경(바람 종소리) 앰비언트 루프
  public startAmbientChimes() {
    this.bindUnlockListeners();

    if (this.ambientInterval) return;
    this.ambientInterval = window.setInterval(() => {
      if (this.isMuted) return;
      if (Math.random() > 0.45) {
        this.playWindChime();
      }
    }, 4000);
  }

  public playWindChime() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    const notes = [880, 987, 1174, 1318, 1567, 1760];
    const note = notes[Math.floor(Math.random() * notes.length)];
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(note, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.00001, t + 2.2);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(t);
    osc.stop(t + 2.3);
  }

  // 4. 발소리 (Footstep)
  public playStep() {
    if (this.isMuted) return;
    this.initCtx();
    this.ensureChantPlaying();
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.05);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.04, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(t);
    osc.stop(t + 0.07);
  }
}

export const sound = new SoundManager();
