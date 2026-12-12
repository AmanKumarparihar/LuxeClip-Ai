import { AspectRatioPreset, VideoClip } from '../types';
import { getTargetDimensions, renderClipFrame } from './canvasRenderer';
import { playMemeSound } from './soundEffects';

function pickSupportedMimeType(): { mimeType?: string; ext: 'webm' | 'mp4' } {
  const candidates: Array<{ mime: string; ext: 'webm' | 'mp4' }> = [
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, ext: c.ext };
    }
  }
  return { mimeType: undefined, ext: 'webm' };
}

export async function exportClipToVideo(
  sourceUrl: string,
  clip: VideoClip,
  preset: AspectRatioPreset,
  onProgress: (pct: number) => void
): Promise<{ blob: Blob; ext: 'webm' | 'mp4' }> {
  const targetRes = clip.aiEnhance?.enabled ? clip.aiEnhance.targetResolution : '1080p';
  const dims = getTargetDimensions(preset, targetRes);
  const exportW = dims.width;
  const exportH = dims.height;

  const bitrate =
    targetRes === '4k' ? 16_000_000 : targetRes === '2k' ? 10_000_000 : 5_500_000;

  const canvas = document.createElement('canvas');
  canvas.width = exportW;
  canvas.height = exportH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for video export.');
  }

  const videoEl = document.createElement('video');
  videoEl.src = sourceUrl;
  videoEl.crossOrigin = 'anonymous';
  videoEl.playsInline = true;
  videoEl.muted = false;
  videoEl.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    if (videoEl.readyState >= 1) {
      resolve();
      return;
    }
    videoEl.onloadedmetadata = () => resolve();
    videoEl.onerror = () => reject(new Error('Failed to load source video for export.'));
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }
  const dest = audioCtx.createMediaStreamDestination();

  try {
    const mediaSource = audioCtx.createMediaElementSource(videoEl);
    mediaSource.connect(dest);
  } catch {
    // Some codecs/environments may not expose audio track
  }

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const { mimeType, ext } = pickSupportedMimeType();
  const recorderOptions: MediaRecorderOptions = mimeType
    ? { mimeType, videoBitsPerSecond: bitrate }
    : { videoBitsPerSecond: bitrate };

  const recorder = new MediaRecorder(combinedStream, recorderOptions);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const clipDur = Math.max(1, clip.endTime - clip.startTime);
  const triggeredSounds = new Set<string>();

  // Seek to startTime safely (if already at 0, onseeked won't fire in some browsers)
  if (Math.abs(videoEl.currentTime - clip.startTime) > 0.05) {
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => resolve(), 2000);
      videoEl.onseeked = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      videoEl.currentTime = clip.startTime;
    });
  }

  // Draw initial frame before starting recorder
  renderClipFrame(ctx, videoEl, clip, preset, 0, exportW, exportH);

  return new Promise<{ blob: Blob; ext: 'webm' | 'mp4' }>((resolve, reject) => {
    let timerId = 0;
    let finished = false;

    recorder.onerror = () => {
      if (timerId) window.clearInterval(timerId);
      videoEl.pause();
      audioCtx.close().catch(() => {});
      reject(new Error('MediaRecorder failed while encoding this clip.'));
    };

    recorder.onstop = () => {
      if (timerId) window.clearInterval(timerId);
      videoEl.pause();
      audioCtx.close().catch(() => {});
      onProgress(100);
      const finalMime = recorder.mimeType || mimeType || `video/${ext}`;
      resolve({ blob: new Blob(chunks, { type: finalMime }), ext });
    };

    recorder.start(200);
    videoEl.play().catch(() => {
      // Fallback: mute if browser blocks unmuted programmatic play
      videoEl.muted = true;
      videoEl.play().catch(() => {});
    });

    // Use setInterval (~30fps) instead of requestAnimationFrame so rendering
    // does not freeze if the tab is backgrounded or screen is locked.
    timerId = window.setInterval(() => {
      if (finished) return;
      const clipTime = videoEl.currentTime - clip.startTime;
      if (clipTime >= clipDur || videoEl.ended) {
        finished = true;
        window.clearInterval(timerId);
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      // Trigger meme sound effects into the export audio mix
      for (const sfx of clip.memeSounds) {
        if (!triggeredSounds.has(sfx.id) && clipTime >= sfx.atOffset) {
          triggeredSounds.add(sfx.id);
          playMemeSound(sfx.soundId, sfx.volume, audioCtx, dest);
        }
      }

      renderClipFrame(ctx, videoEl, clip, preset, Math.max(0, clipTime), exportW, exportH);
      onProgress(Math.min(99, Math.round((clipTime / clipDur) * 100)));
    }, 33);
  });
}
