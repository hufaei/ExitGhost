const KEY = 'exitghost.muted';

/** Synthesised sound: a midnight bell and a drone that swells with the crush. Created on first user gesture. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneNodes: OscillatorNode[] = [];
  muted: boolean;

  constructor() {
    try {
      this.muted = localStorage.getItem(KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  /** Call from a click or key handler. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem(KEY, m ? '1' : '0');
    } catch {
      // Storage may be unavailable; the setting then lasts for this visit only.
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  /** Twelve strokes of a bell. */
  bell(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const base = 130.81;
    const partials: [number, number][] = [
      [1, 0.5],
      [2.01, 0.26],
      [2.99, 0.17],
      [4.52, 0.09],
    ];
    for (let k = 0; k < 12; k++) {
      const t0 = ctx.currentTime + 0.05 + k * 0.34;
      const strike = ctx.createGain();
      strike.gain.value = 0.55 * (1 - k * 0.03);
      strike.connect(master);
      for (const [mult, amp] of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = base * mult * (1 + (k % 2) * 0.002);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(amp, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4 / mult ** 0.35);
        osc.connect(g).connect(strike);
        osc.start(t0);
        osc.stop(t0 + 2.6);
      }
    }
  }

  startDrone(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.droneGain) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 170;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain).connect(master);
    for (const f of [55, 55.6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.connect(filter);
      osc.start();
      this.droneNodes.push(osc);
    }
    this.droneGain = gain;
  }

  /** level in 0..1, where 1 is a severe jam. */
  setDrone(level: number): void {
    if (!this.ctx || !this.droneGain) return;
    this.droneGain.gain.setTargetAtTime(Math.min(1, Math.max(0, level)) * 0.14, this.ctx.currentTime, 0.3);
  }

  stopDrone(): void {
    if (!this.ctx || !this.droneGain) return;
    const gain = this.droneGain;
    const nodes = this.droneNodes;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    window.setTimeout(() => {
      for (const n of nodes) n.stop();
      gain.disconnect();
    }, 800);
    this.droneGain = null;
    this.droneNodes = [];
  }
}
