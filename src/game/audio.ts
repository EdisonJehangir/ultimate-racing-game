/**
 * Procedural Web Audio API synthesizer for realistic sports car engine audio,
 * gear shifts, nitro whoosh, tire scrub, near-miss doppler pass, and impact crunch.
 * Zero external audio files required.
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private asphaltFilter: BiquadFilterNode | null = null;
  private asphaltGain: GainNode | null = null;
  private dirtFilter: BiquadFilterNode | null = null;
  private dirtGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;
  private lastGear = 1;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.34;
      master.connect(ctx.destination);
      this.masterGain = master;

      // White noise buffer shared by wind, nitro jet, tire screech, gravel, and impacts
      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Sports car engine oscillators (flat-plane V8 / straight-six harmonic blend + sub-bass)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 260;
      engineFilter.Q.value = 3.2;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 65;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 130;

      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.value = 32.5;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.38;

      osc1.connect(engineFilter);
      osc2.connect(engineFilter);
      subOsc.connect(subGain);
      subGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();
      subOsc.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineSubOsc = subOsc;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Continuous wind rush at high speed
      const windSource = ctx.createBufferSource();
      windSource.buffer = buf;
      windSource.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 420;
      windFilter.Q.value = 0.9;

      const windGain = ctx.createGain();
      windGain.gain.value = 0;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();

      this.windFilter = windFilter;
      this.windGain = windGain;

      // Nitro turbo hiss / afterburner
      const nitroSource = ctx.createBufferSource();
      nitroSource.buffer = buf;
      nitroSource.loop = true;

      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 950;
      nitroFilter.Q.value = 1.6;

      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;

      nitroSource.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroGain.connect(master);
      nitroSource.start();

      this.nitroGain = nitroGain;

      // Surface 1: Crisp asphalt rubber tire screech (narrow resonant high-mid bandpass)
      const asphaltSource = ctx.createBufferSource();
      asphaltSource.buffer = buf;
      asphaltSource.loop = true;

      const asphaltFilter = ctx.createBiquadFilter();
      asphaltFilter.type = 'bandpass';
      asphaltFilter.frequency.value = 2050;
      asphaltFilter.Q.value = 5.4;

      const asphaltGain = ctx.createGain();
      asphaltGain.gain.value = 0;

      asphaltSource.connect(asphaltFilter);
      asphaltFilter.connect(asphaltGain);
      asphaltGain.connect(master);
      asphaltSource.start();

      this.asphaltFilter = asphaltFilter;
      this.asphaltGain = asphaltGain;

      // Surface 2: Off-road / shoulder gravel & dirt crunch (lower wide bandpass)
      const dirtSource = ctx.createBufferSource();
      dirtSource.buffer = buf;
      dirtSource.loop = true;

      const dirtFilter = ctx.createBiquadFilter();
      dirtFilter.type = 'bandpass';
      dirtFilter.frequency.value = 520;
      dirtFilter.Q.value = 1.35;

      const dirtGain = ctx.createGain();
      dirtGain.gain.value = 0;

      dirtSource.connect(dirtFilter);
      dirtFilter.connect(dirtGain);
      dirtGain.connect(master);
      dirtSource.start();

      this.dirtFilter = dirtFilter;
      this.dirtGain = dirtGain;

      // Ambient rain / storm noise layer
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = buf;
      rainSource.loop = true;

      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1150;
      rainFilter.Q.value = 0.7;

      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;

      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSource.start();
      this.rainGain = rainGain;

      this.initialized = true;
    } catch {
      // Audio unavailable (e.g. restricted sandbox)
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(
    active: boolean,
    rpmRatio: number,
    gear: number,
    speedNorm: number,
    isBoosting: boolean,
    driftIntensity = 0,
    surface: 'asphalt' | 'dirt' = 'asphalt',
    isBraking = false,
    weather: 'clear' | 'rain' | 'storm' = 'clear'
  ): void {
    if (!this.initialized || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineSubOsc || !this.engineFilter || !this.engineGain || !this.windFilter || !this.windGain || !this.nitroGain) {
      return;
    }
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
      this.asphaltGain?.gain.setTargetAtTime(0, now, 0.05);
      this.dirtGain?.gain.setTargetAtTime(0, now, 0.05);
      this.rainGain?.gain.setTargetAtTime(weather === 'storm' ? 0.14 : weather === 'rain' ? 0.08 : 0, now, 0.25);
      return;
    }

    // Mechanical gear shift click on both upshifts and downshifts + exhaust pop on upshift
    if (gear !== this.lastGear && !this.muted) {
      const isUpshift = gear > this.lastGear;
      this.playShiftClick(isUpshift);
      if (isUpshift) {
        this.playShiftPop();
      }
    }
    this.lastGear = gear;

    // Wider pitch & harmonic sweep so higher speeds feel unmistakably faster
    const baseFreq = 58 + rpmRatio * 188 + speedNorm * 44 + (isBoosting ? 38 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.036);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.036);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(
      240 + rpmRatio * 900 + speedNorm * 340 + (isBoosting ? 420 : 0),
      now,
      0.042
    );
    this.engineGain.gain.setTargetAtTime(
      0.16 + rpmRatio * 0.14 + speedNorm * 0.06 + (isBoosting ? 0.07 : 0),
      now,
      0.042
    );

    this.windFilter.frequency.setTargetAtTime(320 + speedNorm * 1360, now, 0.05);
    this.windGain.gain.setTargetAtTime(Math.max(0, speedNorm - 0.08) * 0.21, now, 0.05);

    this.nitroGain.gain.setTargetAtTime(isBoosting ? 0.24 : 0, now, 0.045);
    this.rainGain?.gain.setTargetAtTime(
      weather === 'storm' ? 0.22 : weather === 'rain' ? 0.11 : 0,
      now,
      0.22
    );

    // Surface-aware tire screech: crisp rubber squeal on asphalt vs gravelly crunch on dirt shoulder
    const brakeScrub = isBraking && speedNorm > 0.18 ? Math.min(0.65, speedNorm * 0.72) : 0;
    const totalSlip = Math.min(1, Math.max(driftIntensity, brakeScrub));

    if (surface === 'dirt') {
      const gravelLevel = Math.min(0.24, Math.max(0.08, speedNorm * 0.22 + totalSlip * 0.12));
      this.dirtFilter?.frequency.setTargetAtTime(420 + speedNorm * 320, now, 0.05);
      this.dirtGain?.gain.setTargetAtTime(gravelLevel, now, 0.04);
      this.asphaltGain?.gain.setTargetAtTime(0, now, 0.04);
    } else {
      const squealLevel = Math.min(0.15, Math.max(0, (totalSlip - 0.24) * 0.22));
      this.asphaltFilter?.frequency.setTargetAtTime(1820 + speedNorm * 620 + totalSlip * 260, now, 0.05);
      this.asphaltGain?.gain.setTargetAtTime(squealLevel, now, 0.045);
      this.dirtGain?.gain.setTargetAtTime(0, now, 0.045);
    }
  }

  private playShiftClick(isUpshift: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Crisp paddle-shifter mechanical click transient
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(isUpshift ? 1850 : 1220, now);
    osc.frequency.exponentialRampToValueAtTime(isUpshift ? 620 : 420, now + 0.022);

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = isUpshift ? 1600 : 1100;
    hp.Q.value = 3.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);

    // Subtle actuator latch snap
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'highpass';
    nFilter.frequency.value = 2400;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.12, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    src.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.022);
  }

  private playShiftPop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  public playBackfire(): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Punchy double exhaust crackle / pop on decel or boost release
    const offsets = [0, 0.065];
    offsets.forEach((delay, idx) => {
      if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
      const t = now + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(idx === 0 ? 540 : 680, t);
      filter.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(idx === 0 ? 0.34 : 0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.095);
    });
  }

  public playLandingThud(intensity = 0.7): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const lvl = Math.max(0.2, Math.min(1, intensity));

    // Suspension coil & chassis thud
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.32 * lvl, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    // Subtle scrape / pebble impact on hard landing
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.16 * lvl, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.14);
  }


  public playRampLaunch(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playCheckpoint(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playNearMiss(combo: number): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Doppler whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.26);
    filter.Q.value = 2.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.3);

    // Subtle rising harmonic chime scaled by combo
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const noteFreq = 440 * Math.pow(1.12, Math.min(combo, 5));
    osc.frequency.setValueAtTime(noteFreq, now);
    osc.frequency.exponentialRampToValueAtTime(noteFreq * 1.25, now + 0.12);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.11, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playDriftReward(combo: number): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const root = 520 * Math.pow(1.08, Math.min(combo, 5));
    osc.frequency.setValueAtTime(root, now);
    osc.frequency.exponentialRampToValueAtTime(root * 1.48, now + 0.14);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.12, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playCrash(): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Low thump impact
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.32);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.65, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);

    // Crunch noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.42);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.48);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
