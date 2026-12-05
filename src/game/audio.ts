import type { HeroClass } from './types';

class AudioEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public hapticsEnabled = true;

  private ensure(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx && typeof window.AudioContext === 'function') {
      this.ctx = new window.AudioContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported devices
      }
    }
  }

  public tone(
    freq: number,
    dur = 0.08,
    type: OscillatorType = 'square',
    vol = 0.075,
    sweep: number | null = null
  ): void {
    const c = this.ensure();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (sweep !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, sweep), now + dur);
    }
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  public click(): void {
    this.tone(540, 0.045, 'square', 0.045);
    this.vibrate(8);
  }

  public step(): void {
    this.tone(130, 0.03, 'triangle', 0.03, 90);
    this.vibrate(4);
  }

  public dash(): void {
    this.tone(220, 0.12, 'triangle', 0.06, 480);
    this.vibrate(10);
  }

  public cast(): void {
    this.tone(360, 0.18, 'sine', 0.065, 760);
    setTimeout(() => this.tone(540, 0.16, 'triangle', 0.05, 980), 90);
    this.vibrate([8, 25, 10]);
  }

  public load(weaponType = ''): void {
    if (/gun|rifle|pistol/i.test(weaponType)) {
      this.tone(420, 0.04, 'square', 0.05, 240);
      setTimeout(() => this.tone(680, 0.05, 'square', 0.055, 520), 95);
    } else if (/crossbow/i.test(weaponType)) {
      [260, 340, 420].forEach((f, i) =>
        setTimeout(() => this.tone(f, 0.035, 'square', 0.04), i * 55)
      );
    } else if (/knives|dagger/i.test(weaponType)) {
      this.tone(860, 0.07, 'triangle', 0.05, 1280);
    } else {
      // Bowstring draw
      this.tone(180, 0.18, 'triangle', 0.055, 360);
    }
    this.vibrate(10);
  }

  public attack(cls: HeroClass, weaponType = ''): void {
    if (/gun|rifle|pistol/i.test(weaponType)) {
      this.tone(160, 0.09, 'sawtooth', 0.11, 45);
      setTimeout(() => this.tone(90, 0.08, 'square', 0.075, 40), 25);
    } else if (cls === 'melee') {
      this.tone(240, 0.11, 'sawtooth', 0.085, 80);
    } else if (cls === 'ranged') {
      this.tone(720, 0.12, 'triangle', 0.075, 280);
    } else {
      this.tone(420, 0.18, 'sine', 0.085, 860);
    }
    this.vibrate(14);
  }

  public hit(crit = false): void {
    if (crit) {
      this.tone(180, 0.14, 'sawtooth', 0.11, 60);
      setTimeout(() => this.tone(660, 0.12, 'square', 0.085, 980), 40);
      this.vibrate([25, 20, 40]);
    } else {
      this.tone(140, 0.1, 'square', 0.085, 55);
      this.vibrate(18);
    }
  }

  public reaction(): void {
    [620, 930].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.09, 'sine', 0.065, f * 1.25), i * 45)
    );
  }

  public resist(): void {
    this.tone(480, 0.07, 'sine', 0.05, 320);
  }

  public heal(): void {
    [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 0.11, 'sine', 0.075), i * 70));
    this.vibrate([12, 35, 16]);
  }

  public upgrade(): void {
    [440, 554, 659, 880].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.1, 'triangle', 0.08), i * 65)
    );
    this.vibrate([15, 25, 35]);
  }

  public levelUp(): void {
    [523, 659, 784, 1046].forEach((n, i) =>
      setTimeout(() => this.tone(n, 0.14, 'square', 0.075), i * 85)
    );
    this.vibrate([18, 30, 18, 30, 45]);
  }

  public loot(): void {
    [587, 880].forEach((n, i) => setTimeout(() => this.tone(n, 0.1, 'triangle', 0.075), i * 70));
    this.vibrate([10, 25, 15]);
  }
}

export const AudioFX = new AudioEngine();
