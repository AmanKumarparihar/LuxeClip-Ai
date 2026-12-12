import { SourceVideoMeta } from '../types';

/**
 * Generates a real playable 36-second 1280x720 WebM sample video in-browser
 * with 4 distinct luxury/creator scenes so users can test clipping & export immediately.
 */
export async function generateSampleVideo(): Promise<SourceVideoMeta> {
  const width = 1280;
  const height = 720;
  const durationSec = 36;
  const fps = 30;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const stream = canvas.captureStream(fps);

  // Add subtle ambient synth audio so exported clips have an audio track
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 110;
  gain.gain.value = 0.03;
  osc.connect(gain);
  gain.connect(dest);
  osc.start();

  const combinedStream = new MediaStream([
    ...stream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 2_500_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const scenes = [
    { title: 'SCENE 01 — THE HOOK', subtitle: 'Why 99% of creators miss the golden frame', bg1: '#0F1016', bg2: '#2B210B', accent: '#D4AF37' },
    { title: 'SCENE 02 — PLOT TWIST', subtitle: 'Then the algorithm changed everything overnight', bg1: '#140B1A', bg2: '#3B112B', accent: '#F472B6' },
    { title: 'SCENE 03 — THE PROOF', subtitle: '3.4M views in 48 hours with one cut', bg1: '#071B18', bg2: '#0D3B2E', accent: '#34D399' },
    { title: 'SCENE 04 — MIC DROP', subtitle: 'Save this workflow before it goes viral', bg1: '#0B1324', bg2: '#1E293B', accent: '#38BDF8' },
  ];

  return new Promise((resolve) => {
    recorder.onstop = () => {
      osc.stop();
      audioCtx.close().catch(() => {});
      const blob = new Blob(chunks, { type: 'video/webm' });
      const file = new File([blob], 'luxeclip-atelier-sample.webm', { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      resolve({
        file,
        url,
        name: file.name,
        duration: durationSec,
        width,
        height,
        sizeMB: Number((blob.size / (1024 * 1024)).toFixed(2)),
        isSample: true,
      });
    };

    recorder.start(200);
    const startTime = performance.now();

    const drawFrame = () => {
      const elapsed = (performance.now() - startTime) / 1000;
      if (elapsed >= durationSec) {
        recorder.stop();
        return;
      }

      const sceneIdx = Math.min(scenes.length - 1, Math.floor((elapsed / durationSec) * scenes.length));
      const scene = scenes[sceneIdx];

      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, scene.bg1);
      grad.addColorStop(1, scene.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Animated luxury geometric rings
      for (let i = 0; i < 5; i++) {
        const radius = 120 + i * 70 + Math.sin(elapsed * 2 + i) * 18;
        ctx.beginPath();
        ctx.arc(width / 2 + Math.cos(elapsed + i) * 60, height / 2 + Math.sin(elapsed * 0.8 + i) * 35, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `${scene.accent}33`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Center speaker silhouette / focal subject card
      ctx.fillStyle = 'rgba(10, 10, 14, 0.65)';
      ctx.strokeStyle = scene.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(width / 2 - 340, height / 2 - 150, 680, 300, 28);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = scene.accent;
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(scene.title, width / 2, height / 2 - 65);

      ctx.fillStyle = '#F5F2EB';
      ctx.font = '700 40px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(scene.subtitle, width / 2, height / 2 + 10, 620);

      ctx.fillStyle = '#9A9589';
      ctx.font = '500 20px "JetBrains Mono", monospace';
      ctx.fillText(`TIMECODE 00:${String(Math.floor(elapsed)).padStart(2, '0')} / 00:${durationSec}`, width / 2, height / 2 + 88);

      requestAnimationFrame(drawFrame);
    };

    requestAnimationFrame(drawFrame);
  });
}
