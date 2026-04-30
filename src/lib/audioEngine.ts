import { OscillatorType } from './audioEngine';

export type { OscillatorType };

export interface SoundPreset {
  id: string;
  name: string;
  type: OscillatorType;
  lfoType?: OscillatorType;
  baseFreq: number;
  lfoFreq: number;
  lfoDepth: number;
  envAttack: number;
  envRelease: number;
  isDrop?: boolean;
}

export const PRESETS: SoundPreset[] = [
  { id: 'siren1', name: 'ROOT SIREN', type: 'sine', lfoType: 'square', baseFreq: 400, lfoFreq: 6, lfoDepth: 180, envAttack: 0.1, envRelease: 0.5 },
  { id: 'siren2', name: 'STEPPER', type: 'square', lfoType: 'sine', baseFreq: 300, lfoFreq: 2.5, lfoDepth: 250, envAttack: 0.1, envRelease: 0.8 },
  { id: 'alarm', name: 'UK WARNING', type: 'square', lfoType: 'square', baseFreq: 650, lfoFreq: 4.5, lfoDepth: 200, envAttack: 0.05, envRelease: 0.4 },
  { id: 'lazer', name: 'LAZER DROP', type: 'sawtooth', lfoType: 'sine', baseFreq: 1200, lfoFreq: 0, lfoDepth: 0, envAttack: 0.01, envRelease: 0.6, isDrop: true },
  { id: 'sub', name: 'SUB DROP', type: 'sine', lfoType: 'sine', baseFreq: 120, lfoFreq: 0, lfoDepth: 0, envAttack: 0.1, envRelease: 2.5, isDrop: true },
  { id: 'bleep', name: 'TELEPHONE', type: 'square', lfoType: 'sine', baseFreq: 900, lfoFreq: 18, lfoDepth: 150, envAttack: 0.01, envRelease: 0.2 },
  { id: 'ufo', name: 'UFO WOBBLE', type: 'triangle', lfoType: 'sine', baseFreq: 350, lfoFreq: 9, lfoDepth: 350, envAttack: 0.4, envRelease: 1.5 },
  { id: 'noise', name: 'SPRING NOISE', type: 'noise', lfoType: 'sine', baseFreq: 1500, lfoFreq: 1, lfoDepth: 1000, envAttack: 0.1, envRelease: 1.2 },
];

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
const activeVoices = new Set<Voice>();

export const initAudio = () => {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  
  // Hardware-style compression to add "glue" and punch to the sounds
  const comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -30;
  comp.knee.value = 20;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.25;

  masterGain = audioCtx.createGain();
  masterGain.gain.value = 0.8;

  masterGain.connect(comp);
  comp.connect(audioCtx.destination);

  // Generate white noise buffer for the noise synth
  const bufferSize = audioCtx.sampleRate * 2;
  noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return audioCtx;
};

export class Voice {
  ctx: AudioContext;
  vca: GainNode;
  osc?: OscillatorNode;
  noise?: AudioBufferSourceNode;
  lfo?: OscillatorNode;
  filter?: BiquadFilterNode;
  preset: SoundPreset;
  onEnded?: () => void;

  constructor(preset: SoundPreset, modRateMult: number = 1, pitchMult: number = 1, onEnded?: () => void) {
    initAudio();
    this.ctx = audioCtx!;
    this.preset = preset;
    this.onEnded = onEnded;

    this.vca = this.ctx.createGain();
    this.vca.gain.value = 0;
    this.vca.connect(masterGain!);

    let targetParam: AudioParam | undefined;

    if (preset.type === 'noise') {
      this.noise = this.ctx.createBufferSource();
      this.noise.buffer = noiseBuffer;
      this.noise.loop = true;

      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'bandpass';
      this.filter.Q.value = 4;
      this.filter.frequency.value = Math.max(20, Math.min(20000, preset.baseFreq * pitchMult));

      this.noise.connect(this.filter);
      this.filter.connect(this.vca);
      this.noise.start();

      targetParam = this.filter.frequency;
    } else {
      this.osc = this.ctx.createOscillator();
      this.osc.type = preset.type as OscillatorType;
      this.osc.frequency.value = Math.max(20, Math.min(20000, preset.baseFreq * pitchMult));
      this.osc.connect(this.vca);
      this.osc.start();

      targetParam = this.osc.frequency;

      if (preset.isDrop) {
         this.osc.frequency.setValueAtTime(this.osc.frequency.value, this.ctx.currentTime);
         // Drop rapidly to simulate lazers and sub bass impacts
         this.osc.frequency.exponentialRampToValueAtTime(10, this.ctx.currentTime + preset.envRelease);
      }
    }

    // Connect LFO (Modulator) if applicable
    if (preset.lfoType && preset.lfoDepth > 0) {
      this.lfo = this.ctx.createOscillator();
      this.lfo.type = preset.lfoType;
      let initLfoFreq = preset.lfoFreq * modRateMult;
      if (initLfoFreq < 0.1) initLfoFreq = 0.1; // Minimum LFO frequency
      this.lfo.frequency.value = initLfoFreq;

      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = preset.lfoDepth;

      this.lfo.connect(lfoGain);
      if (targetParam && !preset.isDrop) {
         lfoGain.connect(targetParam);
      }
      this.lfo.start();
    }

    // Apply Envelope Attack
    this.vca.gain.setValueAtTime(0, this.ctx.currentTime);
    this.vca.gain.linearRampToValueAtTime(1, this.ctx.currentTime + preset.envAttack);

    activeVoices.add(this);
  }

  update(modRateMult: number, pitchMult: number) {
    if (this.lfo) {
       this.lfo.frequency.setTargetAtTime(Math.max(0.1, this.preset.lfoFreq * modRateMult), this.ctx.currentTime, 0.05);
    }
    if (this.osc && !this.preset.isDrop) {
       this.osc.frequency.setTargetAtTime(Math.max(20, Math.min(20000, this.preset.baseFreq * pitchMult)), this.ctx.currentTime, 0.05);
    }
    if (this.filter && this.preset.type === 'noise') {
       this.filter.frequency.setTargetAtTime(Math.max(20, Math.min(20000, this.preset.baseFreq * pitchMult)), this.ctx.currentTime, 0.05);
    }
  }

  stop() {
    this.vca.gain.cancelScheduledValues(this.ctx.currentTime);
    this.vca.gain.setValueAtTime(this.vca.gain.value, this.ctx.currentTime);
    this.vca.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + this.preset.envRelease);

    setTimeout(() => {
      try {
         this.osc?.stop();
         this.lfo?.stop();
         this.noise?.stop();
         this.vca.disconnect();
      } catch(e) {}
      activeVoices.delete(this);
      if (this.onEnded) this.onEnded();
    }, this.preset.envRelease * 1000 + 100);
  }
}

export const setMasterVolume = (vol: number) => {
  if (masterGain) {
     masterGain.gain.setTargetAtTime(vol, audioCtx!.currentTime, 0.05);
  }
}

export const stopAllVoices = () => {
  activeVoices.forEach(v => v.stop());
}
