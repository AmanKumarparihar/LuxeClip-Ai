import { MemeSoundId } from '../types';

export interface MemeSoundMeta {
  id: MemeSoundId;
  label: string;
  emoji: string;
  description: string;
  duration: number;
}

export const MEME_SOUNDS: MemeSoundMeta[] = [
  { id: 'vine-boom', label: 'Vine Boom', emoji: '💥', description: 'Dramatic bass impact', duration: 0.9 },
  { id: 'airhorn', label: 'MLG Airhorn', emoji: '📢', description: 'Hype triple-horn blast', duration: 0.85 },
  { id: 'record-scratch', label: 'Record Scratch', emoji: '💿', description: 'Freeze-frame comedic stop', duration: 0.55 },
  { id: 'sad-violin', label: 'Sad Violin', emoji: '🎻', description: 'Melodramatic fail cue', duration: 1.4 },
  { id: 'rimshot', label: 'Ba-Dum-Tss', emoji: '🥁', description: 'Classic punchline hit', duration: 0.8 },
  { id: 'whoosh', label: 'Cinematic Whoosh', emoji: '💨', description: 'Pro transition swoosh', duration: 0.45 },
  { id: 'pop-bruh', label: 'Cartoon Pop', emoji: '🫧', description: 'Bouncy meme pop', duration: 0.35 },
  { id: 'cash-register', label: 'Cha-Ching!', emoji: '💸', description: 'Money / win chime', duration: 0.75 },
];

let sharedCtx: AudioContext | null = null;

function getSharedContext(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playMemeSound(
  soundId: MemeSoundId,
  volume = 0.85,
  targetCtx?: AudioContext,
  destination?: AudioNode
): void {
  const ctx = targetCtx ?? getSharedContext();
  const dest = destination ?? ctx.destination;
  const now = ctx.currentTime;

  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.05, Math.min(1, volume)), now);
  master.connect(dest);

  switch (soundId) {
    case 'vine-boom': {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.55);
      gain.gain.setValueAtTime(1.0, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.88);
      break;
    }

    case 'airhorn': {
      const freqs = [466.16, 554.37, 622.25];
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.setValueAtTime(f * 1.02, now + 0.12);
        osc.frequency.setValueAtTime(f, now + 0.25);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.setValueAtTime(0.22, now + 0.55);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.82);
      });
      break;
    }

    case 'record-scratch': {
      const bufferSize = Math.floor(ctx.sampleRate * 0.45);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 5;
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.22);
      filter.frequency.exponentialRampToValueAtTime(1800, now + 0.42);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.8, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      noise.start(now);
      break;
    }

    case 'sad-violin': {
      const notes = [392.0, 369.99, 349.23, 329.63];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.32;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.linearRampToValueAtTime(freq * 0.985, start + 0.3);
        gain.gain.setValueAtTime(0.01, start);
        gain.gain.linearRampToValueAtTime(0.35, start + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        osc.connect(gain);
        gain.connect(master);
        osc.start(start);
        osc.stop(start + 0.36);
      });
      break;
    }

    case 'rimshot': {
      // Two quick snare hits + cymbal crash
      [0, 0.14].forEach((offset) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, now + offset);
        osc.frequency.exponentialRampToValueAtTime(90, now + offset + 0.08);
        g.gain.setValueAtTime(0.65, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
        osc.connect(g);
        g.connect(master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.12);
      });
      const bufLen = Math.floor(ctx.sampleRate * 0.45);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4500;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.45, now + 0.28);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      noise.connect(hp);
      hp.connect(cg);
      cg.connect(master);
      noise.start(now + 0.28);
      break;
    }

    case 'whoosh': {
      const bufLen = Math.floor(ctx.sampleRate * 0.42);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(220, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.2);
      bp.frequency.exponentialRampToValueAtTime(300, now + 0.42);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, now);
      g.gain.linearRampToValueAtTime(0.7, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      noise.connect(bp);
      bp.connect(g);
      g.connect(master);
      noise.start(now);
      break;
    }

    case 'pop-bruh': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.22);
      g.gain.setValueAtTime(0.7, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.28);
      break;
    }

    case 'cash-register': {
      [1318.5, 1760.0].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const t = now + i * 0.09;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.45, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.58);
      });
      break;
    }
  }
}
