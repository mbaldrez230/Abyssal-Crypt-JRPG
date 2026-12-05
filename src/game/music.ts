/**
 * 100% Offline Procedural Web Audio Background Music Engine.
 * Generates theme-appropriate looping fantasy melodies, arpeggios, pads, and bass
 * for all 11 story dungeons + Ouroboros Palace, plus gentle hero-specific hub
 * variations derived from the active character's home dungeon theme.
 */

export type MusicMode = 'hub' | 'dungeon' | 'combat' | 'ouroboros';

interface ThemeComposition {
  bpm: number;
  rootMidi: number;
  leadWave: OscillatorType;
  arpWave: OscillatorType;
  bassWave: OscillatorType;
  cutoff: number;
  /** 16-step melody in semitone offsets from rootMidi (-99 = rest) */
  melody: number[];
  /** 16-step arpeggio/accompaniment in semitones (-99 = rest) */
  arp: number[];
  /** 8-step bassline (each step = 2 eighth notes) */
  bass: number[];
}

const midiToFreq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

const COMPOSITIONS: Record<string, ThemeComposition> = {
  city: {
    bpm: 108,
    rootMidi: 57, // A minor tavern/street mystery
    leadWave: 'triangle',
    arpWave: 'sine',
    bassWave: 'triangle',
    cutoff: 1450,
    melody: [12, -99, 15, 14, 12, -99, 10, 7, 12, 14, 15, -99, 19, 17, 15, 14],
    arp: [0, 3, 7, 12, 0, 3, 7, 10, -2, 2, 5, 10, 0, 4, 7, 11],
    bass: [0, 0, -2, -2, -4, -4, -5, -2],
  },
  crypt: {
    bpm: 88,
    rootMidi: 50, // D minor gothic crypt
    leadWave: 'triangle',
    arpWave: 'triangle',
    bassWave: 'sawtooth',
    cutoff: 1050,
    melody: [12, -99, 13, -99, 15, 13, 12, 10, 7, -99, 10, 12, 8, -99, 7, -99],
    arp: [0, 3, 7, 3, 1, 5, 8, 5, 0, 3, 7, 10, -1, 3, 7, 3],
    bass: [0, -99, 1, -99, -2, -99, -5, -1],
  },
  forest: {
    bpm: 102,
    rootMidi: 52, // E Dorian mystic woodland
    leadWave: 'sine',
    arpWave: 'triangle',
    bassWave: 'triangle',
    cutoff: 1700,
    melody: [12, 14, 15, 19, 17, -99, 14, 12, 9, 12, 14, 15, 14, -99, 12, -99],
    arp: [0, 7, 12, 15, 2, 9, 14, 17, -3, 4, 9, 12, -2, 5, 9, 14],
    bass: [0, 0, 2, 2, -3, -3, -2, -5],
  },
  swamp: {
    bpm: 82,
    rootMidi: 48, // C Phrygian murky mire
    leadWave: 'sine',
    arpWave: 'sine',
    bassWave: 'triangle',
    cutoff: 900,
    melody: [12, -99, 13, 12, 10, -99, 7, -99, 8, -99, 7, 6, 7, -99, 1, -99],
    arp: [0, 1, 7, 10, -99, 1, 5, 8, 0, 3, 6, 10, -99, 1, 7, 1],
    bass: [0, -99, 1, -99, -2, -99, 1, -5],
  },
  cemetery: {
    bpm: 80,
    rootMidi: 55, // G harmonic minor haunted bells
    leadWave: 'sine',
    arpWave: 'triangle',
    bassWave: 'triangle',
    cutoff: 1200,
    melody: [12, -99, 15, 14, 11, -99, 12, -99, 19, -99, 18, 15, 14, -99, 11, -99],
    arp: [0, 3, 7, 11, 0, 3, 7, 12, -4, 0, 3, 8, -5, -1, 2, 7],
    bass: [0, -99, 0, -99, -4, -99, -5, -1],
  },
  castle: {
    bpm: 112,
    rootMidi: 53, // F minor noble citadel march
    leadWave: 'sawtooth',
    arpWave: 'triangle',
    bassWave: 'sawtooth',
    cutoff: 1350,
    melody: [12, 12, 15, 19, 17, 15, 14, -99, 15, 15, 19, 24, 22, 19, 17, 15],
    arp: [0, 7, 12, 7, 3, 10, 15, 10, -4, 3, 8, 12, -5, 2, 7, 11],
    bass: [0, 0, 3, 3, -4, -4, -5, -5],
  },
  lab: {
    bpm: 118,
    rootMidi: 57, // A clockwork / synthetic arpeggio
    leadWave: 'square',
    arpWave: 'triangle',
    bassWave: 'square',
    cutoff: 1250,
    melody: [12, 16, 19, 16, 18, 15, 12, -99, 14, 17, 21, 17, 19, 16, 15, 14],
    arp: [0, 7, 12, 16, 0, 6, 12, 15, 2, 9, 14, 17, 4, 7, 11, 16],
    bass: [0, 7, 0, 6, 2, 9, 4, 7],
  },
  sea: {
    bpm: 90,
    rootMidi: 52, // E Lydian/minor flowing abyssal waves
    leadWave: 'sine',
    arpWave: 'sine',
    bassWave: 'triangle',
    cutoff: 1500,
    melody: [12, -99, 16, 19, 23, 19, 16, -99, 14, -99, 17, 21, 19, 16, 14, -99],
    arp: [0, 7, 12, 16, 19, 16, 12, 7, -3, 4, 9, 14, 17, 14, 9, 4],
    bass: [0, -99, -5, -99, -3, -99, -7, -5],
  },
  ruins: {
    bpm: 96,
    rootMidi: 50, // D Hijaz desert temple
    leadWave: 'triangle',
    arpWave: 'triangle',
    bassWave: 'triangle',
    cutoff: 1350,
    melody: [12, 13, 16, 17, 16, 13, 12, -99, 19, 17, 16, 13, 16, 13, 12, -99],
    arp: [0, 4, 7, 12, 1, 5, 8, 13, 0, 4, 7, 10, 1, 4, 7, 12],
    bass: [0, 0, 1, 1, 0, -2, 1, 0],
  },
  hell: {
    bpm: 120,
    rootMidi: 45, // A low infernal minor
    leadWave: 'sawtooth',
    arpWave: 'sawtooth',
    bassWave: 'sawtooth',
    cutoff: 1020,
    melody: [12, 13, 12, 18, 17, 13, 12, -99, 15, 18, 17, 15, 13, 12, 11, -99],
    arp: [0, 6, 7, 12, 1, 7, 8, 13, 0, 6, 10, 12, -1, 5, 7, 11],
    bass: [0, 0, 1, 0, 6, 5, 1, -1],
  },
  heaven: {
    bpm: 96,
    rootMidi: 60, // C major celestial choir/harp
    leadWave: 'sine',
    arpWave: 'triangle',
    bassWave: 'sine',
    cutoff: 2000,
    melody: [12, -99, 16, 19, 24, 23, 19, 16, 14, 16, 19, 21, 19, -99, 16, -99],
    arp: [0, 4, 7, 12, 16, 12, 7, 4, -3, 0, 4, 9, -5, -1, 2, 7],
    bass: [0, -99, -5, -99, -3, -99, -5, -7],
  },
  ouroboros: {
    bpm: 126,
    rootMidi: 48, // C dramatic timeless coil
    leadWave: 'sawtooth',
    arpWave: 'square',
    bassWave: 'sawtooth',
    cutoff: 1450,
    melody: [12, 15, 19, 20, 19, 15, 14, 11, 12, 15, 19, 24, 23, 20, 19, 14],
    arp: [0, 3, 7, 12, 8, 12, 15, 19, 5, 8, 12, 17, 7, 11, 14, 19],
    bass: [0, 0, -4, -4, -7, -7, -5, -1],
  },
};

/** Resolve which dungeon theme matches a hero (for their unique Camp/Start Screen variation) */
export function getHeroHomeTheme(heroSprite?: string | null, heroClass?: string): string {
  switch (heroSprite) {
    case 'hero_city':
      return 'city';
    case 'hero_crypt':
      return 'crypt';
    case 'hero_forest':
      return 'forest';
    case 'hero_swamp':
      return 'swamp';
    case 'hero_cem':
      return 'cemetery';
    case 'hero_castle':
      return 'castle';
    case 'hero_lab':
      return 'lab';
    case 'hero_sea':
      return 'sea';
    case 'hero_ruins':
      return 'ruins';
    case 'hero_hell':
      return 'hell';
    case 'hero_heaven':
      return 'heaven';
    default:
      if (heroClass === 'ranged') return 'forest';
      if (heroClass === 'magic') return 'ruins';
      return 'crypt';
  }
}

class MusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private timer: number | null = null;
  private step = 0;

  private enabled = true;
  private volume = 0.28;
  private currentTheme = 'crypt';
  private currentMode: MusicMode = 'hub';
  private unlocked = false;

  public unlock(): void {
    this.unlocked = true;
    if (this.enabled) {
      this.ensureCtx();
      this.startLoop();
    }
  }

  public setConfig(enabled: boolean, volume = 0.28): void {
    this.enabled = enabled;
    this.volume = Math.max(0.05, Math.min(0.65, volume));
    if (this.masterGain && this.ctx) {
      const target = enabled ? this.volume * 0.22 : 0.0001;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
    if (!enabled) {
      this.stopLoop();
    } else if (this.unlocked) {
      this.ensureCtx();
      this.startLoop();
    }
  }

  public setTrack(theme: string, mode: MusicMode): void {
    const clean = COMPOSITIONS[theme] ? theme : 'crypt';
    if (clean === this.currentTheme && mode === this.currentMode) return;
    const themeChanged = clean !== this.currentTheme;
    this.currentTheme = clean;
    this.currentMode = mode;
    if (themeChanged) this.step = 0;
    if (this.enabled && this.unlocked) {
      this.restartLoop();
    }
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx && typeof window.AudioContext === 'function') {
      this.ctx = new window.AudioContext();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 1200;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume * 0.22 : 0.0001;
      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playVoice(
    freq: number,
    dur: number,
    wave: OscillatorType,
    gainAmt: number,
    attack = 0.015,
    detune = 0
  ): void {
    if (!this.ctx || !this.filter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    if (detune) osc.detune.setValueAtTime(detune, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainAmt, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.filter);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private tickStep(): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const comp = COMPOSITIONS[this.currentTheme] || COMPOSITIONS.crypt;
    const isHub = this.currentMode === 'hub';
    const isCombat = this.currentMode === 'combat';
    const isOuro = this.currentMode === 'ouroboros';

    if (this.filter) {
      const targetCutoff = isHub
        ? Math.min(1150, comp.cutoff * 0.78)
        : isCombat || isOuro
          ? comp.cutoff * 1.25
          : comp.cutoff;
      this.filter.frequency.setTargetAtTime(targetCutoff, this.ctx.currentTime, 0.12);
    }

    const i = this.step % 16;
    const phrase = Math.floor(this.step / 16) % 2;
    const stepDur = this.getStepMs() / 1000;

    // Hub variation: warm, slower harp/music-box octave lift of the character's dungeon motif
    const mNote = comp.melody[i];
    if (mNote !== -99) {
      const transpose = isHub ? (phrase === 1 && i % 4 === 0 ? 12 : 7 * 0) : phrase === 1 && i >= 12 ? 2 : 0;
      const freq = midiToFreq(comp.rootMidi + mNote + transpose);
      if (isHub) {
        // Gentle camp/start-screen music-box variation (sine + soft triangle shimmer)
        if (i % 2 === 0 || i === 15) {
          this.playVoice(freq, stepDur * 2.1, 'sine', 0.28, 0.03);
          this.playVoice(freq * 2, stepDur * 1.2, 'sine', 0.06, 0.04);
        }
      } else {
        this.playVoice(
          freq,
          stepDur * (isCombat ? 1.15 : 1.55),
          comp.leadWave,
          isCombat ? 0.24 : 0.2,
          0.012
        );
      }
    }

    // Arpeggio / accompaniment
    const aNote = comp.arp[i];
    if (aNote !== -99) {
      const freq = midiToFreq(comp.rootMidi + aNote);
      this.playVoice(
        freq,
        stepDur * (isHub ? 1.8 : 0.95),
        isHub ? 'triangle' : comp.arpWave,
        isHub ? 0.12 : isCombat ? 0.14 : 0.11,
        isHub ? 0.025 : 0.008,
        isHub ? 4 : 0
      );
    }

    // Bass / warm pad foundation
    if (i % 2 === 0) {
      const bNote = comp.bass[(i / 2) % comp.bass.length];
      if (bNote !== -99) {
        const bFreq = midiToFreq(comp.rootMidi - 12 + bNote);
        this.playVoice(
          bFreq,
          stepDur * (isHub ? 3.2 : isCombat ? 1.5 : 2.1),
          isHub ? 'sine' : comp.bassWave,
          isHub ? 0.24 : isCombat ? 0.26 : 0.2,
          isHub ? 0.06 : 0.01
        );
      }
    }

    // Subtle soft percussion pulse in combat & Ouroboros
    if ((isCombat || isOuro) && (i % 4 === 0 || i % 4 === 2)) {
      const kick = i % 4 === 0;
      this.playVoice(kick ? 82 : 165, kick ? 0.09 : 0.04, 'triangle', kick ? 0.2 : 0.07, 0.003);
    }

    this.step = (this.step + 1) % 64;
  }

  private getStepMs(): number {
    const comp = COMPOSITIONS[this.currentTheme] || COMPOSITIONS.crypt;
    const mult =
      this.currentMode === 'hub'
        ? 0.72 // relaxed camp/title variation
        : this.currentMode === 'combat'
          ? 1.18 // energized battle pace
          : this.currentMode === 'ouroboros'
            ? 1.05
            : 1.0;
    const bpm = comp.bpm * mult;
    return Math.round((60 / bpm / 2) * 1000); // 8th-note steps
  }

  private startLoop(): void {
    if (this.timer !== null) return;
    this.tickStep();
    this.timer = window.setInterval(() => this.tickStep(), this.getStepMs());
  }

  private stopLoop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private restartLoop(): void {
    this.stopLoop();
    this.startLoop();
  }
}

export const MusicFX = new MusicEngine();
