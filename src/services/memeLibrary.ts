import { MemeGifCue, MemeGifId } from '../types';

export interface MemeGifMeta {
  id: MemeGifId;
  label: string;
  emoji: string;
  tagline: string;
  accentColor: string;
  bgGradient: [string, string];
}

export const MEME_GIFS: MemeGifMeta[] = [
  {
    id: 'mind-blown',
    label: 'Mind Blown',
    emoji: '🤯',
    tagline: 'BRAIN = GONE',
    accentColor: '#F59E0B',
    bgGradient: ['#451A03', '#B45309'],
  },
  {
    id: 'emotional-damage',
    label: 'Emotional Damage',
    emoji: '💔',
    tagline: 'EMOTIONAL DAMAGE',
    accentColor: '#EF4444',
    bgGradient: ['#450A0A', '#B91C1C'],
  },
  {
    id: 'stonks',
    label: 'Stonks Up',
    emoji: '📈',
    tagline: 'STONKS ONLY UP',
    accentColor: '#10B981',
    bgGradient: ['#064E3B', '#047857'],
  },
  {
    id: 'wait-what',
    label: 'Wait What?!',
    emoji: '🧐',
    tagline: 'HOLD UP... WHAT?',
    accentColor: '#A855F7',
    bgGradient: ['#3B0764', '#7E22CE'],
  },
  {
    id: 'laughing-skull',
    label: 'I’m Dead',
    emoji: '💀',
    tagline: 'BRO REALLY SAID THAT',
    accentColor: '#E5E7EB',
    bgGradient: ['#18181B', '#3F3F46'],
  },
  {
    id: 'chefs-kiss',
    label: 'Chef’s Kiss',
    emoji: '🤌',
    tagline: 'PURE PERFECTION',
    accentColor: '#D4AF37',
    bgGradient: ['#2E230B', '#8A6D1B'],
  },
  {
    id: 'fire-hype',
    label: 'Straight Fire',
    emoji: '🔥',
    tagline: 'ABSOLUTE BANGER',
    accentColor: '#F97316',
    bgGradient: ['#431407', '#C2410C'],
  },
  {
    id: 'mic-drop',
    label: 'Mic Drop',
    emoji: '🎤',
    tagline: 'CASE CLOSED',
    accentColor: '#38BDF8',
    bgGradient: ['#082F49', '#0369A1'],
  },
];

export function drawMemeGifOnCanvas(
  ctx: CanvasRenderingContext2D,
  cue: MemeGifCue,
  clipTime: number,
  canvasW: number,
  canvasH: number
): void {
  if (clipTime < cue.startOffset || clipTime > cue.endOffset) return;

  const meta = MEME_GIFS.find((m) => m.id === cue.gifId) ?? MEME_GIFS[0];
  const progress = (clipTime - cue.startOffset) / Math.max(0.1, cue.endOffset - cue.startOffset);

  // Spring pop-in & bounce animation (simulates animated GIF loop)
  const popIn = Math.min(1, progress * 6);
  const popOut = progress > 0.85 ? Math.max(0, (1 - progress) / 0.15) : 1;
  const bounce = 1 + Math.sin(clipTime * 14) * 0.06;
  const wobble = Math.sin(clipTime * 9) * 0.05;

  const baseSize = Math.min(canvasW, canvasH) * 0.28 * cue.scale;
  const cx = (cue.xPercent / 100) * canvasW;
  const cy = (cue.yPercent / 100) * canvasH;

  ctx.save();
  ctx.globalAlpha = popIn * popOut;
  ctx.translate(cx, cy);
  ctx.rotate(wobble);
  ctx.scale(popIn * bounce, popIn * bounce);

  // Outer glow
  ctx.shadowColor = meta.accentColor;
  ctx.shadowBlur = 24;

  // Rounded pill sticker card
  const cardW = baseSize * 1.45;
  const cardH = baseSize * 0.86;
  const r = 22;

  const grad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  grad.addColorStop(0, meta.bgGradient[0]);
  grad.addColorStop(1, meta.bgGradient[1]);

  ctx.beginPath();
  ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, r);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = meta.accentColor;
  ctx.stroke();

  // Animated orbiting sparkle particles
  ctx.shadowBlur = 0;
  for (let i = 0; i < 4; i++) {
    const angle = clipTime * 4 + (i * Math.PI) / 2;
    const px = Math.cos(angle) * (cardW * 0.56);
    const py = Math.sin(angle) * (cardH * 0.58);
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#F8E7A6';
    ctx.fill();
  }

  // Emoji bounce
  const emojiScale = 1 + Math.abs(Math.sin(clipTime * 10)) * 0.16;
  ctx.save();
  ctx.translate(0, -cardH * 0.12);
  ctx.scale(emojiScale, emojiScale);
  ctx.font = `${Math.round(baseSize * 0.42)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.emoji, 0, 0);
  ctx.restore();

  // Meme tagline
  ctx.font = `800 ${Math.max(12, Math.round(baseSize * 0.14))}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(meta.tagline, 0, cardH * 0.27, cardW * 0.9);

  ctx.restore();
}
