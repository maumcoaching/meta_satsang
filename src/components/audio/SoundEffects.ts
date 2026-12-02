// Web Audio API 기반 산사 힐링 사운드 신시사이저 & 법당 공간 음향(Spatial Chant BGM) 엔진

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private ambientInterval: number | null = null;

  // 법당 내부 염불/진언 배경음 (끊김 없는 무한 루프 & 중앙 불단 거리 기반 볼륨)
  private chantBuffer: AudioBuffer | null = null;
  private chantSource: AudioBufferSourceNode | null = null;
  private chantGain: GainNode | null = null;
  private chantLoading: boolean = false;
  private chantStarted: boolean = false;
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

  // 브라우저 오디오 자동재생 잠금 해제 및 법당 배경음 자동 시작
  private bindUnlockListeners() {
    if (this.unlockListenersBound) return;
    this.unlockListenersBound = true;

    const unlock = () => {
      this.initCtx();
      this.ensureChantPlaying();
      if (this.ctx && this.ctx.state === 'running' && this.chantStarted) {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('touchstart', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  // 음원 로드 후 앞뒤 무음 구간을 제거하고 끝과 시작을 크로스페이드(Crossfade)하여 끊김 없는 루프 버퍼 생성
  private async loadAndPrepareSeamlessChant() {
    if (this.chantLoading || this.chantBuffer) return;
    this.chantLoading = true;

    try {
      const res = await fetch('/audio/temple_chant.mp3');
      const arrayBuf = await res.arrayBuffer();
      this.initCtx();
      if (!this.ctx) return;

      const rawBuffer = await this.ctx.decodeAudioData(arrayBuf);
      const ch0 = rawBuffer.getChannelData(0);
      const totalSamples = rawBuffer.length;
      const sampleRate = rawBuffer.sampleRate;

      // 1. 앞부분과 뒷부분의 무음 구간(Silence) 자동 탐색 후 제거
      const threshold = 0.025;
      let startSample = 0;
      for (let i = 0; i < totalSamples; i++) {
        if (Math.abs(ch0[i]) > threshold) {
          startSample = Math.max(0, i - Math.floor(sampleRate * 0.02));
          break;
        }
      }

      let endSample = totalSamples - 1;
      for (let i = totalSamples - 1; i > startSample; i--) {
        if (Math.abs(ch0[i]) > threshold) {
          endSample = Math.min(totalSamples - 1, i + Math.floor(sampleRate * 0.02));
          break;
        }
      }

      const activeLen = endSample - startSample;
      // 2. 끝부분과 시작부분을 0.4초간 부드럽게 겹쳐(Crossfade) 이음새가 전혀 느껴지지 않는 루프 버퍼 생성
      const fadeSamples = Math.min(Math.floor(sampleRate * 0.4), Math.floor(activeLen * 0.15));
      const loopLen = activeLen - fadeSamples;

      const seamlessBuffer = this.ctx.createBuffer(
        rawBuffer.numberOfChannels,
        loopLen,
        sampleRate
      );

      for (let ch = 0; ch < rawBuffer.numberOfChannels; ch++) {
        const srcData = rawBuffer.getChannelData(ch);
        const dstData = seamlessBuffer.getChannelData(ch);

        for (let i = 0; i < loopLen; i++) {
          if (i < fadeSamples) {
            // 루프 시작점(0 ~ fadeSamples)에 루프 끝점(tail)을 부드럽게 크로스페이드 블렌딩
            const t = i / fadeSamples;
            const headSample = srcData[startSample + i];
            const tailSample = srcData[endSample - fadeSamples + i];
            dstData[i] = headSample * t + tailSample * (1 - t);
          } else {
            dstData[i] = srcData[startSample + i];
          }
        }
      }

      this.chantBuffer = seamlessBuffer;
      this.ensureChantPlaying();
    } catch (err) {
      console.warn('Failed to load temple chant audio:', err);
    } finally {
      this.chantLoading = false;
    }
  }

  private ensureChantPlaying() {
    if (this.chantStarted || !this.chantBuffer) return;
    this.initCtx();
    if (!this.ctx) return;

    const source = this.ctx.createBufferSource();
    source.buffer = this.chantBuffer;
    source.loop = true;

    // 1. 날카로운 말소리 자음/고음역대를 부드럽게 다듬어 배경음처럼 녹아들고
    //    브라우저 실시간 자막(음성인식 VAD)이 말소리로 오인식하는 현상을 최소화함
    const warmthFilter = this.ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.frequency.setValueAtTime(1450, this.ctx.currentTime);
    warmthFilter.Q.setValueAtTime(0.5, this.ctx.currentTime);

    // 2. 법당 공간의 은은한 잔향(Reverb)을 더해 건조한 음성이 아닌 따뜻한 공간 울림으로 변환
    const dryGain = this.ctx.createGain();
    dryGain.gain.setValueAtTime(0.62, this.ctx.currentTime);

    const delay1 = this.ctx.createDelay(0.5);
    delay1.delayTime.setValueAtTime(0.075, this.ctx.currentTime);
    const delay2 = this.ctx.createDelay(0.5);
    delay2.delayTime.setValueAtTime(0.145, this.ctx.currentTime);

    const fb1 = this.ctx.createGain();
    fb1.gain.setValueAtTime(0.28, this.ctx.currentTime);
    const fb2 = this.ctx.createGain();
    fb2.gain.setValueAtTime(0.24, this.ctx.currentTime);

    const wetGain = this.ctx.createGain();
    wetGain.gain.setValueAtTime(0.42, this.ctx.currentTime);

    const masterGain = this.ctx.createGain();
    const initialGain = this.isMuted ? 0 : this.lastTargetGain;
    masterGain.gain.setValueAtTime(initialGain, this.ctx.currentTime);

    source.connect(warmthFilter);
    warmthFilter.connect(dryGain);
    dryGain.connect(masterGain);

    warmthFilter.connect(delay1);
    delay1.connect(fb1);
    fb1.connect(delay2);
    delay2.connect(fb2);
    fb2.connect(delay1);

    delay1.connect(wetGain);
    delay2.connect(wetGain);
    wetGain.connect(masterGain);

    masterGain.connect(this.ctx.destination);

    source.start(0);
    this.chantSource = source;
    this.chantGain = masterGain;
    this.chantStarted = true;
  }

  // 캐릭터 위치에 따라 법당 안쪽 깊숙이 들어올수록 진언 배경음이 은은하게 들리도록 조절
  public updateTempleChantSpatial(playerX: number, playerZ: number) {
    // 중앙 불단(수미단: x=0, z=-5.4)까지의 거리
    const distToAltar = Math.hypot(playerX - 0, playerZ - (-5.4));
    // 법당 내부 여부 (x: -6.8 ~ 6.8, z: -6.8 ~ 6.2)
    const isInsideHall = Math.abs(playerX) <= 6.8 && playerZ >= -6.8 && playerZ <= 6.2;

    // 법당 문턱이나 외부에서는 완전히 무음이며, 법당 안쪽(불단 거리 8.4m 이내, z <= 3.0 부근)으로
    // 더 깊숙이 들어가야 아주 작은 배경음으로 서서히 들리기 시작함
    const HEAR_START_DIST = 8.4;  // 이 거리 안쪽부터 들리기 시작
    const FULL_ALTAR_DIST = 1.6;  // 불단 바로 앞 최대 볼륨 지점
    const MAX_ALTAR_GAIN = 0.04;  // 기존 0.075에서 약 절반으로 낮춘 아주 은은한 최대 볼륨

    let targetGain = 0;

    if (isInsideHall && distToAltar < HEAR_START_DIST) {
      const closeness = Math.max(
        0,
        Math.min(1, (HEAR_START_DIST - distToAltar) / (HEAR_START_DIST - FULL_ALTAR_DIST))
      );
      targetGain = Math.pow(closeness, 2.0) * MAX_ALTAR_GAIN;
    } else {
      targetGain = 0;
    }

    this.lastTargetGain = targetGain;

    if (this.chantGain && this.ctx) {
      const effectiveGain = this.isMuted ? 0 : targetGain;
      this.chantGain.gain.setTargetAtTime(effectiveGain, this.ctx.currentTime, 0.14);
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

  // 3. 은은한 풍경(바람 종소리) 앰비언트 루프 & 법당 배경음 초기화
  public startAmbientChimes() {
    this.bindUnlockListeners();
    this.loadAndPrepareSeamlessChant();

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
