import { AudioSettings } from './GameState';

/**
 * Web Audio API procedural sound synthesizer for Velocity Strike.
 * Zero external audio dependencies, instant response, full volume controls.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;
  private adMuted = false;

  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private driftGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public settings: AudioSettings = {
    masterVolume: 0.75,
    sfxVolume: 0.85,
    engineVolume: 0.55,
    musicVolume: 0.06, // subtle car-radio bed well below engine (~0.14 eff) & gunfire/explosions (0.15-0.47 eff)
    muted: false,
  };

  public unlock(): void {
    if (!this.ctx) {
      this.initContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private initContext(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.engineGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();

    this.sfxGain.connect(this.masterGain);
    this.engineGain.connect(this.masterGain);
    this.musicGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 1150;
    this.musicFilter.Q.value = 0.6;
    this.musicFilter.connect(this.musicGain);

    this.noiseBuffer = this.createNoiseBuffer(2.0);
    this.setupContinuousLoops();
    this.applyVolumes();
  }

  private static readonly BGM_ROOTS = [110, 87.31, 130.81, 98]; // A2, F2, C3, G2
  private static readonly BGM_CHORDS = [
    [220, 261.63, 329.63], // Am
    [174.61, 220, 261.63], // F
    [261.63, 329.63, 392], // C
    [196, 246.94, 293.66], // G
  ];
  private static readonly BGM_ARP = [0, 1, 2, 1, 2, 1, 0, 1];

  private scheduleMusicStep(): void {
    if (!this.musicPlaying || !this.ctx || !this.musicFilter) return;
    if (this.adMuted || this.settings.muted || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const bar = Math.floor(this.musicStep / 8) % AudioManager.BGM_ROOTS.length;
    const beatInBar = this.musicStep % 8;
    const stepDur = 0.254; // ~118 BPM eighth notes

    // Warm driving bass pulse
    const bassFreq = AudioManager.BGM_ROOTS[bar];
    const bassOsc = this.ctx.createOscillator();
    const bassGain = this.ctx.createGain();
    bassOsc.type = beatInBar % 2 === 0 ? 'sawtooth' : 'triangle';
    bassOsc.frequency.setValueAtTime(beatInBar === 7 ? bassFreq * 1.122 : bassFreq, now);
    bassGain.gain.setValueAtTime(0.001, now);
    bassGain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 0.88);
    bassOsc.connect(bassGain);
    bassGain.connect(this.musicFilter);
    bassOsc.start(now);
    bassOsc.stop(now + stepDur);

    // Subtle arpeggio pluck
    const chord = AudioManager.BGM_CHORDS[bar];
    const arpFreq = chord[AudioManager.BGM_ARP[beatInBar]] * 2;
    const arpOsc = this.ctx.createOscillator();
    const arpGain = this.ctx.createGain();
    arpOsc.type = 'triangle';
    arpOsc.frequency.setValueAtTime(arpFreq, now);
    arpGain.gain.setValueAtTime(0.001, now);
    arpGain.gain.linearRampToValueAtTime(0.075, now + 0.01);
    arpGain.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 0.72);
    arpOsc.connect(arpGain);
    arpGain.connect(this.musicFilter);
    arpOsc.start(now);
    arpOsc.stop(now + stepDur * 0.75);

    // Soft sustained synth pad on each bar downbeat
    if (beatInBar === 0) {
      for (const freq of chord) {
        const padOsc = this.ctx.createOscillator();
        const padGain = this.ctx.createGain();
        padOsc.type = 'sine';
        padOsc.frequency.setValueAtTime(freq, now);
        padGain.gain.setValueAtTime(0.001, now);
        padGain.gain.linearRampToValueAtTime(0.055, now + 0.35);
        padGain.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 7.8);
        padOsc.connect(padGain);
        padGain.connect(this.musicFilter);
        padOsc.start(now);
        padOsc.stop(now + stepDur * 8);
      }
    }

    this.musicStep = (this.musicStep + 1) % 32;
  }

  public startBgMusic(restart = false): void {
    this.unlock();
    if (restart) this.musicStep = 0;
    this.musicPlaying = true;
    this.applyVolumes();
    if (this.musicTimer === null) {
      this.scheduleMusicStep();
      this.musicTimer = window.setInterval(() => this.scheduleMusicStep(), 254);
    }
  }

  public pauseBgMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public resumeBgMusic(): void {
    this.startBgMusic(false);
  }

  public stopBgMusic(): void {
    this.pauseBgMusic();
    this.musicStep = 0;
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupContinuousLoops(): void {
    if (!this.ctx || !this.engineGain || !this.sfxGain || !this.noiseBuffer) return;

    // Dual-oscillator hypercar V10/V12 engine synth
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 280;
    this.engineFilter.Q.value = 3.5;

    const engSubGain = this.ctx.createGain();
    engSubGain.gain.value = 0.25;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 55;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 110;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(engSubGain);
    engSubGain.connect(this.engineGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Continuous drift tire-screech loop (filtered noise)
    const driftSrc = this.ctx.createBufferSource();
    driftSrc.buffer = this.noiseBuffer;
    driftSrc.loop = true;
    const driftFilter = this.ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.value = 1450;
    driftFilter.Q.value = 6.0;
    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;
    driftSrc.connect(driftFilter);
    driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.sfxGain);
    driftSrc.start();

    // Continuous nitro jet whoosh loop
    const nitroSrc = this.ctx.createBufferSource();
    nitroSrc.buffer = this.noiseBuffer;
    nitroSrc.loop = true;
    const nitroFilter = this.ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 520;
    nitroFilter.Q.value = 1.4;
    this.nitroGain = this.ctx.createGain();
    this.nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.sfxGain);
    nitroSrc.start();
  }

  public setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyVolumes();
  }

  public applyVolumes(): void {
    const musicVol = this.settings.musicVolume ?? 0.06;
    const isMuted = this.settings.muted || this.adMuted;
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.engineGain) return;
    const master = isMuted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, this.ctx.currentTime, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, this.ctx.currentTime, 0.03);
    this.engineGain.gain.setTargetAtTime(this.settings.engineVolume, this.ctx.currentTime, 0.03);
    this.musicGain?.gain.setTargetAtTime(musicVol, this.ctx.currentTime, 0.08);
  }

  public updateDrivingAudio(
    playing: boolean,
    speedNorm: number,
    drifting: boolean,
    nitroActive: boolean
  ): void {
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const t = this.ctx.currentTime;

    if (!playing) {
      this.engineOsc1.frequency.setTargetAtTime(42, t, 0.08);
      this.engineOsc2.frequency.setTargetAtTime(84, t, 0.08);
      this.engineFilter.frequency.setTargetAtTime(160, t, 0.08);
      this.driftGain?.gain.setTargetAtTime(0, t, 0.05);
      this.nitroGain?.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    const baseFreq = 52 + speedNorm * 118 + (nitroActive ? 38 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(
      260 + speedNorm * 1100 + (nitroActive ? 500 : 0),
      t,
      0.06
    );

    this.driftGain?.gain.setTargetAtTime(drifting ? 0.16 : 0, t, 0.04);
    this.nitroGain?.gain.setTargetAtTime(nitroActive ? 0.24 : 0, t, 0.05);
  }

  public playGunfire(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.075);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.085);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'highpass';
    nf.frequency.value = 900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.15, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.06);
  }

  public playImpact(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public playExplosion(large = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const dur = large ? 0.75 : 0.42;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(large ? 900 : 1200, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(large ? 0.55 : 0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + dur + 0.02);

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(110, t);
    boom.frequency.exponentialRampToValueAtTime(28, t + dur * 0.8);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(large ? 0.45 : 0.28, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.85);
    boom.connect(bg);
    bg.connect(this.sfxGain);
    boom.start(t);
    boom.stop(t + dur);
  }

  public playCollision(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 340;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    noise.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.3);
  }

  public playNitroActivate(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public playShieldActivate(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  public playShieldBreak(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.3);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  public playPickup(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.setValueAtTime(780, t + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playRotorPulse(isHeli: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isHeli ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isHeli ? 78 : 210, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isHeli ? 0.07 : 0.03, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public playGameOver(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const freqs = [360, 270, 190];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t + idx * 0.16);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.18, t + idx * 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.16 + 0.25);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t + idx * 0.16);
      osc.stop(t + idx * 0.16 + 0.26);
    });
  }
}
