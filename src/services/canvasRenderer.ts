import {
  AIEnhanceSettings,
  AspectRatioPreset,
  ColorGradeId,
  SubtitleCue,
  SubtitleStyleId,
  TargetResolutionId,
  TransitionCue,
  VideoClip,
} from '../types';
import { drawMemeGifOnCanvas } from './memeLibrary';

export function getTargetDimensions(
  preset: AspectRatioPreset,
  targetResolution: TargetResolutionId,
  sourceWidth = 1280,
  sourceHeight = 720
): { width: number; height: number; label: string } {
  const aspect = preset.width / preset.height;
  if (targetResolution === 'source') {
    const base = Math.max(720, Math.min(sourceWidth, sourceHeight));
    const w = aspect >= 1 ? Math.round(base * aspect) : base;
    const h = aspect >= 1 ? base : Math.round(base / aspect);
    return { width: w, height: h, label: `${w}×${h}` };
  }
  const shortSide =
    targetResolution === '4k' ? 2160 : targetResolution === '2k' ? 1440 : 1080;
  const width = aspect >= 1 ? Math.round(shortSide * aspect) : shortSide;
  const height = aspect >= 1 ? shortSide : Math.round(shortSide / aspect);
  return { width, height, label: `${width}×${height}` };
}

function buildFilterString(
  grade: ColorGradeId,
  aiEnhance?: AIEnhanceSettings,
  bypassEnhance = false
): string {
  const parts: string[] = [];

  switch (grade) {
    case 'luxury-warm':
      parts.push('contrast(1.08)', 'saturate(1.12)', 'sepia(0.12)', 'brightness(1.02)');
      break;
    case 'obsidian-noir':
      parts.push('contrast(1.24)', 'saturate(0.72)', 'brightness(0.95)');
      break;
    case 'vivid-cinema':
      parts.push('contrast(1.14)', 'saturate(1.28)', 'brightness(1.03)');
      break;
    default:
      break;
  }

  if (aiEnhance?.enabled && !bypassEnhance) {
    const sharpContrast = 1 + (aiEnhance.sharpness / 100) * 0.14;
    const hdrSat = 1 + (aiEnhance.hdrToneBoost / 100) * 0.18;
    const hdrBright = 1 + (aiEnhance.hdrToneBoost / 100) * 0.04;
    const denoiseBlur = aiEnhance.denoise > 65 ? ((aiEnhance.denoise - 65) / 35) * 0.35 : 0;

    parts.push(`contrast(${sharpContrast.toFixed(3)})`);
    parts.push(`saturate(${hdrSat.toFixed(3)})`);
    parts.push(`brightness(${hdrBright.toFixed(3)})`);
    if (denoiseBlur > 0.05) {
      parts.push(`blur(${denoiseBlur.toFixed(2)}px)`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

function drawProTransitions(
  ctx: CanvasRenderingContext2D,
  transitions: TransitionCue[],
  clipTime: number,
  w: number,
  h: number
): { scaleBoost: number; offsetX: number; alpha: number } {
  let scaleBoost = 1;
  let offsetX = 0;
  let alpha = 1;

  for (const tr of transitions) {
    const dt = clipTime - tr.atOffset;
    if (dt < 0 || dt > tr.duration) continue;

    const p = dt / tr.duration; // 0..1
    const bell = Math.sin(p * Math.PI); // peaks at 0.5

    switch (tr.type) {
      case 'zoom-punch': {
        scaleBoost = 1 + bell * 0.24;
        break;
      }
      case 'whip-pan': {
        offsetX = Math.sin(p * Math.PI * 2) * w * 0.14 * (1 - p);
        break;
      }
      case 'cross-dissolve': {
        alpha = 1 - bell * 0.55;
        break;
      }
      case 'gold-light-leak': {
        ctx.save();
        const grad = ctx.createRadialGradient(w * p, h * 0.35, 10, w * p, h * 0.35, w * 0.9);
        grad.addColorStop(0, `rgba(248, 231, 166, ${0.75 * bell})`);
        grad.addColorStop(0.45, `rgba(212, 175, 55, ${0.42 * bell})`);
        grad.addColorStop(1, 'rgba(212, 175, 55, 0)');
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }
      case 'film-burn': {
        ctx.save();
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, `rgba(249, 115, 22, ${0.65 * bell})`);
        grad.addColorStop(0.5, `rgba(239, 68, 68, ${0.4 * bell})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }
      case 'glitch-cut': {
        offsetX = (Math.random() - 0.5) * 28 * bell;
        ctx.save();
        ctx.fillStyle = `rgba(56, 189, 248, ${0.22 * bell})`;
        ctx.fillRect(0, h * (0.2 + p * 0.5), w, h * 0.08);
        ctx.fillStyle = `rgba(244, 63, 94, ${0.22 * bell})`;
        ctx.fillRect(0, h * (0.6 - p * 0.3), w, h * 0.06);
        ctx.restore();
        break;
      }
    }
  }

  return { scaleBoost, offsetX, alpha };
}

function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  cue: SubtitleCue,
  styleId: SubtitleStyleId,
  clipTime: number,
  w: number,
  h: number
): void {
  const words = cue.text.trim().split(/\s+/);
  if (words.length === 0) return;

  const progress = (clipTime - cue.startOffset) / Math.max(0.1, cue.endOffset - cue.startOffset);
  const pop = Math.min(1, progress * 8);
  const fontSize = Math.round(Math.min(w, h) * 0.052);
  const yBase = h * 0.78;

  ctx.save();
  ctx.translate(w / 2, yBase);
  ctx.scale(0.92 + 0.08 * pop, 0.92 + 0.08 * pop);

  const fontFamily =
    styleId === 'editorial-serif'
      ? '"Cormorant Garamond", Georgia, serif'
      : '"Plus Jakarta Sans", sans-serif';

  ctx.font = `800 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Wrap into max 2 lines
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > w * 0.84 && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const lineHeight = fontSize * 1.28;
  const totalHeight = lines.length * lineHeight;

  // Background pill for champagne-gold or editorial-serif
  if (styleId === 'champagne-gold' || styleId === 'editorial-serif') {
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const padX = fontSize * 0.65;
    const padY = fontSize * 0.38;
    ctx.fillStyle = styleId === 'champagne-gold' ? 'rgba(10, 10, 15, 0.82)' : 'rgba(16, 17, 23, 0.72)';
    ctx.strokeStyle = styleId === 'champagne-gold' ? 'rgba(212, 175, 55, 0.65)' : 'rgba(245, 242, 235, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(
      -maxLineW / 2 - padX,
      -totalHeight / 2 - padY / 2,
      maxLineW + padX * 2,
      totalHeight + padY,
      16
    );
    ctx.fill();
    ctx.stroke();
  }

  lines.forEach((line, idx) => {
    const ly = -totalHeight / 2 + lineHeight * (idx + 0.5);

    if (styleId === 'viral-glow') {
      ctx.save();
      ctx.shadowColor = 'rgba(255, 255, 255, 0.72)';
      ctx.shadowBlur = Math.max(12, fontSize * 0.45);
      ctx.fillStyle =
        cue.highlightWord && line.toLowerCase().includes(cue.highlightWord.toLowerCase())
          ? '#F8E7A6'
          : '#FFFFFF';
      ctx.fillText(line.toUpperCase(), 0, ly);
      ctx.restore();
    } else if (styleId === 'hormozi-pop') {
      ctx.lineWidth = Math.max(5, fontSize * 0.18);
      ctx.strokeStyle = '#08080C';
      ctx.strokeText(line.toUpperCase(), 0, ly);
      ctx.fillStyle = cue.highlightWord && line.toLowerCase().includes(cue.highlightWord.toLowerCase())
        ? '#FDE047'
        : '#FFFFFF';
      ctx.fillText(line.toUpperCase(), 0, ly);
    } else if (styleId === 'neon-cyber') {
      ctx.shadowColor = '#38BDF8';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#E0F2FE';
      ctx.fillText(line, 0, ly);
    } else if (styleId === 'champagne-gold') {
      ctx.fillStyle = '#F8E7A6';
      ctx.fillText(line, 0, ly);
    } else {
      ctx.fillStyle = '#F5F2EB';
      ctx.fillText(line, 0, ly);
    }
  });

  ctx.restore();
}

function drawTopHookBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  w: number,
  h: number,
  isLetterbox: boolean
): void {
  const clean = text.trim();
  if (!clean) return;
  const fontSize = Math.round(Math.min(w, h) * 0.056);
  const yPos = isLetterbox ? h * 0.165 : h * 0.11;

  ctx.save();
  ctx.font = `italic 800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(clean.toUpperCase(), w / 2, yPos, w * 0.88);
  ctx.restore();
}

export function renderClipFrame(
  ctx: CanvasRenderingContext2D,
  videoEl: HTMLVideoElement,
  clip: VideoClip,
  preset: AspectRatioPreset,
  clipTime: number,
  renderW: number,
  renderH: number,
  bypassEnhance = false
): void {
  ctx.clearRect(0, 0, renderW, renderH);
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, renderW, renderH);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Compute post-transition transforms
  const trState = drawProTransitions(ctx, clip.transitions, clipTime, renderW, renderH);

  const vw = videoEl.videoWidth || 1280;
  const vh = videoEl.videoHeight || 720;
  const videoAspect = vw / vh;
  const targetAspect = preset.width / preset.height;
  const framingMode = clip.framingMode ?? 'podcast-letterbox';

  // If ambient-blur, draw blurred background first
  if (framingMode === 'ambient-blur' && videoEl.readyState >= 2) {
    let bgW = renderW;
    let bgH = renderH;
    if (videoAspect > targetAspect) {
      bgH = renderH;
      bgW = renderH * videoAspect;
    } else {
      bgW = renderW;
      bgH = renderW / videoAspect;
    }
    ctx.save();
    ctx.filter = 'blur(26px) brightness(0.55)';
    ctx.drawImage(videoEl, (renderW - bgW) / 2, (renderH - bgH) / 2, bgW, bgH);
    ctx.restore();
  }

  // Foreground framing calculation
  let drawW = renderW;
  let drawH = renderH;

  if (framingMode === 'podcast-letterbox' || framingMode === 'ambient-blur') {
    // Fit width cleanly so full podcast subject/hands/mic are preserved in center
    drawW = renderW;
    drawH = renderW / videoAspect;
    if (drawH > renderH * 0.64) {
      drawH = renderH * 0.64;
      drawW = drawH * videoAspect;
    }
  } else {
    // Full-bleed cover-crop
    if (videoAspect > targetAspect) {
      drawH = renderH;
      drawW = renderH * videoAspect;
    } else {
      drawW = renderW;
      drawH = renderW / videoAspect;
    }
  }

  const totalZoom = clip.zoomLevel * trState.scaleBoost;
  drawW *= totalZoom;
  drawH *= totalZoom;

  const panRange = Math.max(0, drawW - renderW);
  const dx = (renderW - drawW) / 2 - clip.cropOffsetX * panRange + trState.offsetX;
  const dy = (renderH - drawH) / 2;

  ctx.save();
  ctx.globalAlpha = trState.alpha;
  ctx.filter = buildFilterString(clip.colorGrade, clip.aiEnhance, bypassEnhance);
  if (videoEl.readyState >= 2) {
    if (framingMode === 'podcast-letterbox') {
      // Clip foreground inside clean central cinema window so top/bottom matte bars stay crisp black
      const boxH = Math.min(renderH * 0.56, drawH);
      const boxY = (renderH - boxH) / 2;
      ctx.beginPath();
      ctx.rect(0, boxY, renderW, boxH);
      ctx.clip();
    }
    ctx.drawImage(videoEl, dx, dy, drawW, drawH);

    // Subtle AI HDR micro-contrast & clarity pass
    if (clip.aiEnhance?.enabled && !bypassEnhance && clip.aiEnhance.hdrToneBoost > 20) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = Math.min(0.26, (clip.aiEnhance.hdrToneBoost / 100) * 0.24) * trState.alpha;
      ctx.drawImage(videoEl, dx, dy, drawW, drawH);
    }
  }
  ctx.restore();

  // Re-draw light leak / film burn / glitch overlays on top of video
  drawProTransitions(ctx, clip.transitions, clipTime, renderW, renderH);

  // Subtle luxury vignette (only on full-bleed)
  if (framingMode === 'full-bleed') {
    const vig = ctx.createRadialGradient(
      renderW / 2,
      renderH / 2,
      renderW * 0.3,
      renderW / 2,
      renderH / 2,
      Math.max(renderW, renderH) * 0.78
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, renderW, renderH);
  }

  // Top Hook Banner ("WAIT FOR END" style)
  if (clip.showTopBanner && clip.topBannerText) {
    drawTopHookBanner(ctx, clip.topBannerText, renderW, renderH, framingMode === 'podcast-letterbox');
  }

  // Draw Meme GIFs
  for (const gif of clip.memeGifs) {
    drawMemeGifOnCanvas(ctx, gif, clipTime, renderW, renderH);
  }

  // Draw Active Subtitle
  const activeSub = clip.subtitles.find(
    (s) => clipTime >= s.startOffset && clipTime <= s.endOffset
  );
  if (activeSub) {
    drawSubtitle(ctx, activeSub, clip.subtitleStyle, clipTime, renderW, renderH);
  }
}
