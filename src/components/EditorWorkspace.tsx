import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Smile,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Volume2,
  Wand2,
  Youtube,
  Zap,
  ScanFace,
} from 'lucide-react';
import {
  ASPECT_RATIO_PRESETS,
  AspectRatioId,
  ColorGradeId,
  FramingModeId,
  SourceVideoMeta,
  SubtitleStyleId,
  TargetResolutionId,
  TransitionType,
  VideoClip,
} from '../types';
import {
  getTargetDimensions,
  renderClipFrame,
} from '../services/canvasRenderer';
import { autoReframeFaceWithGemini } from '../services/faceTracker';
import { autoTune4KEnhanceWithGemini } from '../services/geminiService';
import { MEME_GIFS } from '../services/memeLibrary';
import {
  deleteExportedClip,
  loadExportedClips,
  saveExportedClip,
} from '../services/projectStorage';
import { MEME_SOUNDS, playMemeSound } from '../services/soundEffects';
import { exportClipToVideo } from '../services/videoExporter';
import { acquireWakeLock } from '../services/wakeLock';
import {
  uploadVideoToYouTube,
  YouTubeChannelProfile,
} from '../services/youtubeUploadService';

interface EditorWorkspaceProps {
  video: SourceVideoMeta;
  clips: VideoClip[];
  activeClipId: string;
  aspectRatioId: AspectRatioId;
  apiKey: string;
  selectedModel: string;
  youtubeChannel: YouTubeChannelProfile | null;
  ytPrivacy: 'private' | 'unlisted' | 'public';
  onOpenYouTubeConnect: () => void;
  onSelectClip: (id: string) => void;
  onUpdateClip: (updated: VideoClip) => void;
  onChangeAspectRatio: (id: AspectRatioId) => void;
}

interface ExportedClipItem {
  id: string;
  clipId: string;
  title: string;
  blob: Blob;
  url: string;
  filename: string;
  sizeMB: number;
  resolutionLabel: string;
  ratioLabel: string;
  durationSec: number;
  uploadedYoutubeUrl?: string;
}

type InspectorTab = 'subtitles' | 'transitions' | 'memes' | 'sfx' | 'enhance' | 'export';

const TRANSITION_OPTIONS: { type: TransitionType; label: string; desc: string }[] = [
  { type: 'gold-light-leak', label: 'Gold Light Leak', desc: 'Luxury champagne flare' },
  { type: 'zoom-punch', label: 'Zoom Punch', desc: 'High-energy impact zoom' },
  { type: 'whip-pan', label: 'Whip Pan', desc: 'Fast horizontal camera whip' },
  { type: 'glitch-cut', label: 'Glitch Cut', desc: 'RGB cyber distortion' },
  { type: 'film-burn', label: 'Film Burn', desc: 'Warm analog 35mm flash' },
  { type: 'cross-dissolve', label: 'Cross Dissolve', desc: 'Smooth cinematic fade' },
];

export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  video,
  clips,
  activeClipId,
  aspectRatioId,
  apiKey,
  selectedModel,
  youtubeChannel,
  ytPrivacy,
  onOpenYouTubeConnect,
  onSelectClip,
  onUpdateClip,
  onChangeAspectRatio,
}) => {
  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0],
    [clips, activeClipId]
  );
  const preset = useMemo(
    () => ASPECT_RATIO_PRESETS.find((p) => p.id === aspectRatioId) ?? ASPECT_RATIO_PRESETS[0],
    [aspectRatioId]
  );

  const [tab, setTab] = useState<InspectorTab>('subtitles');
  const [isPlaying, setIsPlaying] = useState(false);
  const [clipTime, setClipTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportingTitle, setExportingTitle] = useState<string>('');
  const [exportedClips, setExportedClips] = useState<ExportedClipItem[]>([]);
  const [workspaceView, setWorkspaceView] = useState<'editor' | 'vault'>('editor');
  const [bypassEnhance, setBypassEnhance] = useState(false);
  const [isAutoTuning4K, setIsAutoTuning4K] = useState(false);
  const [isReframingFace, setIsReframingFace] = useState(false);
  const [faceTrackNote, setFaceTrackNote] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const lastClipTimeRef = useRef<number>(0);
  const triggeredSfxRef = useRef<Set<string>>(new Set());

  const clipDuration = Math.max(1, activeClip.endTime - activeClip.startTime);

  // Canvas internal resolution scaled to keep 60fps crisp preview
  const previewScale = preset.width > 1200 ? 0.45 : 0.5;
  const renderW = Math.round(preset.width * previewScale);
  const renderH = Math.round(preset.height * previewScale);

  // Restore exported clips from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadExportedClips()
      .then((items) => {
        if (!active) return;
        const hydrated: ExportedClipItem[] = items.map((it) => ({
          id: it.id,
          clipId: it.clipId,
          title: it.title,
          blob: it.blob,
          url: URL.createObjectURL(it.blob),
          filename: it.filename,
          sizeMB: it.sizeMB,
          resolutionLabel: it.resolutionLabel,
          ratioLabel: it.ratioLabel,
          durationSec: it.durationSec,
        }));
        setExportedClips(hydrated);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Reset playback when switching clips
  useEffect(() => {
    setIsPlaying(false);
    setClipTime(0);
    lastClipTimeRef.current = 0;
    triggeredSfxRef.current.clear();
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = activeClip.startTime;
    }
  }, [activeClip.id, activeClip.startTime]);

  // Animation loop for live canvas rendering & synchronized SFX
  useEffect(() => {
    let rafId = 0;
    const renderLoop = () => {
      const vid = videoRef.current;
      const cvs = canvasRef.current;
      if (vid && cvs) {
        const ctx = cvs.getContext('2d');
        if (ctx) {
          let currentOffset = vid.currentTime - activeClip.startTime;
          if (isPlaying) {
            if (currentOffset >= clipDuration || vid.ended) {
              vid.currentTime = activeClip.startTime;
              currentOffset = 0;
              triggeredSfxRef.current.clear();
            }
            setClipTime(Math.max(0, currentOffset));

            for (const sfx of activeClip.memeSounds) {
              if (
                !triggeredSfxRef.current.has(sfx.id) &&
                currentOffset >= sfx.atOffset &&
                lastClipTimeRef.current <= sfx.atOffset + 0.2
              ) {
                triggeredSfxRef.current.add(sfx.id);
                playMemeSound(sfx.soundId, sfx.volume);
              }
            }
            lastClipTimeRef.current = currentOffset;
          }
          renderClipFrame(
            ctx,
            vid,
            activeClip,
            preset,
            Math.max(0, currentOffset),
            renderW,
            renderH,
            bypassEnhance
          );
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [activeClip, bypassEnhance, clipDuration, isPlaying, preset, renderH, renderW]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isPlaying) {
      vid.pause();
      setIsPlaying(false);
    } else {
      if (vid.currentTime < activeClip.startTime || vid.currentTime >= activeClip.endTime) {
        vid.currentTime = activeClip.startTime;
        triggeredSfxRef.current.clear();
      }
      vid.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const seekToOffset = (offset: number) => {
    const clamped = Math.max(0, Math.min(clipDuration, offset));
    setClipTime(clamped);
    lastClipTimeRef.current = clamped;
    triggeredSfxRef.current.clear();
    if (videoRef.current) {
      videoRef.current.currentTime = activeClip.startTime + clamped;
    }
  };

  const renderAndStoreClip = async (targetClip: VideoClip, labelPrefix = '') => {
    setExportingTitle(labelPrefix ? `${labelPrefix} ${targetClip.title}` : targetClip.title);
    setExportProgress(0);

    const { blob, ext } = await exportClipToVideo(video.url, targetClip, preset, setExportProgress);
    const url = URL.createObjectURL(blob);
    const safeTitle = targetClip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const targetRes = targetClip.aiEnhance?.enabled ? targetClip.aiEnhance.targetResolution : '1080p';
    const dims = getTargetDimensions(preset, targetRes, video.width, video.height);
    const filename = `luxeclip-${safeTitle}-${preset.ratioLabel.replace(':', 'x')}-${targetRes}.${ext}`;

    const item: ExportedClipItem = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clipId: targetClip.id,
      title: targetClip.title,
      blob,
      url,
      filename,
      sizeMB: Number((blob.size / (1024 * 1024)).toFixed(2)),
      resolutionLabel: `${targetRes.toUpperCase()} (${dims.label})`,
      ratioLabel: preset.ratioLabel,
      durationSec: Number((targetClip.endTime - targetClip.startTime).toFixed(1)),
    };

    setExportedClips((prev) => [item, ...prev]);
    void saveExportedClip({
      id: item.id,
      clipId: item.clipId,
      title: item.title,
      blob,
      filename: item.filename,
      sizeMB: item.sizeMB,
      resolutionLabel: item.resolutionLabel,
      ratioLabel: item.ratioLabel,
      durationSec: item.durationSec,
    }).catch(() => {});
  };

  const handleExport = async () => {
    if (isExporting) return;
    setUploadError(null);
    setIsPlaying(false);
    videoRef.current?.pause();
    setIsExporting(true);
    const releaseWakeLock = await acquireWakeLock();
    try {
      await renderAndStoreClip(activeClip);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to render clip.');
    } finally {
      releaseWakeLock();
      setIsExporting(false);
      setExportingTitle('');
    }
  };

  const handleExportAll = async () => {
    if (isExporting || clips.length === 0) return;
    setUploadError(null);
    setIsPlaying(false);
    videoRef.current?.pause();
    setIsExporting(true);
    const releaseWakeLock = await acquireWakeLock();
    try {
      for (let i = 0; i < clips.length; i++) {
        await renderAndStoreClip(clips[i], `[${i + 1}/${clips.length}]`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to render clips.');
    } finally {
      releaseWakeLock();
      setIsExporting(false);
      setExportingTitle('');
    }
  };

  const handleRemoveExported = (item: ExportedClipItem) => {
    URL.revokeObjectURL(item.url);
    setExportedClips((prev) => prev.filter((x) => x.id !== item.id));
    void deleteExportedClip(item.id).catch(() => {});
  };

  const handleUploadToYouTube = async (item: ExportedClipItem) => {
    const sourceClip = clips.find((c) => c.id === item.clipId) ?? activeClip;
    const isShort = item.ratioLabel === '9:16';
    const title = isShort ? `${item.title} #Shorts` : item.title;
    const description = `${sourceClip.hook}\n\n${sourceClip.aiReason}\n\nEdited with LuxeClip AI`;

    // Zero-setup 1-click YouTube Studio flow when no OAuth Client ID is connected
    if (!youtubeChannel) {
      setUploadError(null);
      const a = document.createElement('a');
      a.href = item.url;
      a.download = item.filename;
      a.click();

      const clipboardText = `${title}\n\n${description}`;
      void navigator.clipboard?.writeText(clipboardText).catch(() => {});
      window.open('https://www.youtube.com/upload', '_blank', 'noopener,noreferrer');

      setStudioNotice(
        `Clip "${item.filename}" downloaded & Title/Description copied! Drop the file into your YouTube Studio upload page.`
      );
      setTimeout(() => setStudioNotice(null), 9000);
      return;
    }

    if (uploadingItemId) return;
    setUploadError(null);
    setStudioNotice(null);
    setUploadingItemId(item.id);
    setUploadProgress(0);
    const releaseWakeLock = await acquireWakeLock();
    try {
      const res = await uploadVideoToYouTube(
        item.blob,
        youtubeChannel.accessToken,
        {
          title,
          description,
          privacyStatus: ytPrivacy,
          tags: isShort ? ['Shorts', 'LuxeClipAI'] : ['LuxeClipAI'],
        },
        setUploadProgress
      );
      setExportedClips((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, uploadedYoutubeUrl: res.watchUrl } : x))
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'YouTube upload failed.');
    } finally {
      releaseWakeLock();
      setUploadingItemId(null);
    }
  };

  const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4">
      {/* Hidden source video element */}
      <video
        ref={videoRef}
        src={video.url}
        playsInline
        crossOrigin="anonymous"
        className="hidden"
      />

      {/* TOP WORKSPACE BAR: Switch between Editor & Clipped Videos Vault + Render Actions */}
      <div className="luxe-panel mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setWorkspaceView('editor')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              workspaceView === 'editor'
                ? 'bg-[#D4AF37] text-[#08080C]'
                : 'border border-white/10 bg-white/5 text-[#9A9589] hover:text-white'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            Pro Studio Editor
          </button>
          <button
            onClick={() => setWorkspaceView('vault')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              workspaceView === 'vault'
                ? 'bg-[#D4AF37] text-[#08080C]'
                : 'border border-[#D4AF37]/35 bg-[#D4AF37]/10 text-[#F8E7A6] hover:bg-[#D4AF37]/20'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Clipped Videos &amp; Downloads
            <span className="rounded-full bg-black/30 px-2 py-0.5 font-mono-code text-[10px]">
              {exportedClips.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExport}
            disabled={isExporting}
            className="gold-button flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wider disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            Render Active Clip
          </button>
          {clips.length > 1 && (
            <button
              onClick={handleExportAll}
              disabled={isExporting}
              className="flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F8E7A6] transition hover:bg-[#D4AF37]/20 disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Render All {clips.length} Clips
            </button>
          )}
        </div>
      </div>

      {/* LIVE % COMPLETION BANNER (Always visible at top while rendering) */}
      {isExporting && (
        <div className="mb-4 rounded-2xl border border-[#D4AF37]/50 bg-gradient-to-r from-[#1E190D] via-[#12131B] to-[#1E190D] p-4 shadow-[0_0_30px_rgba(212,175,55,0.16)]">
          <div className="mb-2 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D4AF37]/20 text-[#F3D578]">
                <Film className="h-4.5 w-4.5 animate-pulse" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#F8E7A6]">
                  Generating Clipped Video: {exportingTitle || activeClip.title}
                </div>
                <div className="text-[11px] text-[#9A9589]">
                  Rendering frames, subtitles, transitions, meme overlays &amp; audio mix...
                </div>
              </div>
            </div>
            <div className="font-mono-code text-2xl font-extrabold gold-gradient-text">
              {exportProgress}%
            </div>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#B58D22] via-[#F8E7A6] to-[#D4AF37] transition-all duration-150"
              style={{ width: `${exportProgress}%` }}
            />
          </div>
        </div>
      )}

      {workspaceView === 'editor' && (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT: AI-Discovered Clips */}
        <aside className="luxe-panel flex max-h-[780px] flex-col rounded-3xl p-4 lg:col-span-3">
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#F3D578]">
              <Sparkles className="h-3.5 w-3.5" />
              AI Best Moments ({clips.length})
            </h2>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
            {clips.map((clip, idx) => {
              const selected = clip.id === activeClip.id;
              const dur = (clip.endTime - clip.startTime).toFixed(1);
              return (
                <button
                  key={clip.id}
                  onClick={() => onSelectClip(clip.id)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'luxe-panel-gold'
                      : 'border-white/10 bg-[#0B0C11] hover:border-[#D4AF37]/35'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mono-code text-[10px] font-bold uppercase tracking-wider text-[#9A9589]">
                      Clip #{idx + 1} • {dur}s
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono-code text-[10px] font-bold text-emerald-300">
                      {clip.viralityScore} Viral
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#F5F2EB]">{clip.title}</div>
                  <p className="mt-1 line-clamp-2 text-xs italic text-[#F8E7A6]/80">
                    “{clip.hook}”
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-[11px] text-[#9A9589]">
                    {clip.aiReason}
                  </p>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTER: Live Canvas Preview + Timeline */}
        <section className="flex flex-col gap-4 lg:col-span-5">
          <div className="luxe-panel flex flex-col items-center rounded-3xl p-5">
            <div className="mb-3 flex w-full items-center justify-between gap-2">
              <span className="font-mono-code rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-1 text-[11px] font-semibold text-[#F3D578]">
                {preset.label} ({preset.ratioLabel})
              </span>
              {activeClip.aiEnhance?.enabled && (
                <button
                  onClick={() => setBypassEnhance((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                    bypassEnhance
                      ? 'border-white/20 bg-white/5 text-[#9A9589]'
                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                  title="Toggle Original vs AI 4K Enhanced Preview"
                >
                  <Eye className="h-3 w-3" />
                  {bypassEnhance ? 'Original' : `AI ${activeClip.aiEnhance.targetResolution.toUpperCase()}`}
                </button>
              )}
              <span className="font-mono-code text-xs text-[#9A9589]">
                {clipTime.toFixed(1)}s / {clipDuration.toFixed(1)}s
              </span>
            </div>

            {/* Canvas Stage */}
            <div className="flex max-h-[470px] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#D4AF37]/25 bg-[#050508] p-2">
              <canvas
                ref={canvasRef}
                width={renderW}
                height={renderH}
                className="max-h-[450px] w-auto rounded-xl object-contain shadow-2xl"
              />
            </div>

            {/* Playback Controls */}
            <div className="mt-4 flex w-full items-center gap-3">
              <button
                onClick={togglePlay}
                className="gold-button flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </button>
              <button
                onClick={() => seekToOffset(0)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#9A9589] hover:text-white"
                title="Restart Clip"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={clipDuration}
                step={0.05}
                value={clipTime}
                onChange={(e) => seekToOffset(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
            </div>
          </div>

          {/* Multi-Track Timeline */}
          <div className="luxe-panel rounded-3xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-[#F3D578]">
                Pro Timeline &amp; Trim
              </span>
              <span className="font-mono-code text-[11px] text-[#9A9589]">
                Source: {activeClip.startTime.toFixed(1)}s → {activeClip.endTime.toFixed(1)}s
              </span>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-[#9A9589]">
                  Start ({activeClip.startTime.toFixed(1)}s)
                </label>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, activeClip.endTime - 2)}
                  step={0.1}
                  value={activeClip.startTime}
                  onChange={(e) =>
                    onUpdateClip({ ...activeClip, startTime: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-[#9A9589]">
                  End ({activeClip.endTime.toFixed(1)}s)
                </label>
                <input
                  type="range"
                  min={Math.min(video.duration, activeClip.startTime + 2)}
                  max={video.duration}
                  step={0.1}
                  value={activeClip.endTime}
                  onChange={(e) =>
                    onUpdateClip({ ...activeClip, endTime: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            </div>

            {/* Visual Track Lanes */}
            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#08080C] p-2.5 text-[10px]">
              {/* Subtitles Lane */}
              <div className="relative h-6 overflow-hidden rounded-lg bg-white/[0.03]">
                <span className="absolute left-2 top-1 z-10 font-semibold text-[#9A9589]">
                  SUBS
                </span>
                {activeClip.subtitles.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => seekToOffset(s.startOffset)}
                    style={{
                      left: `${(s.startOffset / clipDuration) * 100}%`,
                      width: `${Math.max(4, ((s.endOffset - s.startOffset) / clipDuration) * 100)}%`,
                    }}
                    className="absolute top-1 h-4 cursor-pointer truncate rounded bg-[#D4AF37]/40 px-1 text-[9px] leading-4 text-[#FFF3C4]"
                  >
                    {s.text}
                  </div>
                ))}
              </div>

              {/* Transitions + Memes Lane */}
              <div className="relative h-6 overflow-hidden rounded-lg bg-white/[0.03]">
                <span className="absolute left-2 top-1 z-10 font-semibold text-[#9A9589]">
                  FX / MEME
                </span>
                {activeClip.transitions.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => seekToOffset(t.atOffset)}
                    title={t.label}
                    style={{ left: `${(t.atOffset / clipDuration) * 100}%` }}
                    className="absolute top-1 h-4 w-2 -translate-x-1/2 cursor-pointer rounded-sm bg-amber-400"
                  />
                ))}
                {activeClip.memeGifs.map((g) => (
                  <div
                    key={g.id}
                    onClick={() => seekToOffset(g.startOffset)}
                    style={{
                      left: `${(g.startOffset / clipDuration) * 100}%`,
                      width: `${Math.max(5, ((g.endOffset - g.startOffset) / clipDuration) * 100)}%`,
                    }}
                    className="absolute top-1 h-4 cursor-pointer truncate rounded bg-purple-500/45 px-1 text-[9px] leading-4 text-purple-100"
                  >
                    {g.label}
                  </div>
                ))}
                {activeClip.memeSounds.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      seekToOffset(s.atOffset);
                      playMemeSound(s.soundId, s.volume);
                    }}
                    title={`SFX: ${s.label}`}
                    style={{ left: `${(s.atOffset / clipDuration) * 100}%` }}
                    className="absolute top-1 h-4 w-2 -translate-x-1/2 cursor-pointer rounded-full bg-emerald-400"
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT: Pro Inspector & Export */}
        <aside className="luxe-panel flex max-h-[780px] flex-col rounded-3xl p-4 lg:col-span-4">
          {/* Inspector Tabs */}
          <div className="mb-4 grid grid-cols-6 gap-1 rounded-2xl border border-white/10 bg-[#08080C] p-1">
            {(
              [
                { id: 'subtitles', label: 'Subs', icon: TypeIcon },
                { id: 'transitions', label: 'FX', icon: Flame },
                { id: 'memes', label: 'GIFs', icon: Smile },
                { id: 'sfx', label: 'SFX', icon: Volume2 },
                { id: 'enhance', label: 'AI 4K', icon: Zap },
                { id: 'export', label: 'Export', icon: Sliders },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-bold transition ${
                    active
                      ? 'bg-[#D4AF37] text-[#08080C]'
                      : 'text-[#9A9589] hover:text-[#F5F2EB]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto pr-1">
            {/* SUBTITLES TAB */}
            {tab === 'subtitles' && (
              <div className="space-y-4">
                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Caption Style
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'viral-glow', label: 'Viral Glow' },
                        { id: 'champagne-gold', label: 'Champagne Gold' },
                        { id: 'hormozi-pop', label: 'Viral Pop' },
                        { id: 'editorial-serif', label: 'Editorial Serif' },
                        { id: 'neon-cyber', label: 'Neon Pulse' },
                      ] as { id: SubtitleStyleId; label: string }[]
                    ).map((st) => (
                      <button
                        key={st.id}
                        onClick={() =>
                          onUpdateClip({ ...activeClip, subtitleStyle: st.id })
                        }
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          activeClip.subtitleStyle === st.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                            : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Top Hook Banner (Podcast Shorts style) */}
                <div className="rounded-2xl border border-white/10 bg-[#0B0C11] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                      Top Hook Banner
                    </span>
                    <button
                      onClick={() =>
                        onUpdateClip({ ...activeClip, showTopBanner: !activeClip.showTopBanner })
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        activeClip.showTopBanner
                          ? 'bg-[#D4AF37] text-[#08080C]'
                          : 'bg-white/10 text-[#9A9589]'
                      }`}
                    >
                      {activeClip.showTopBanner ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={activeClip.topBannerText}
                    placeholder="WAIT FOR END"
                    onChange={(e) =>
                      onUpdateClip({ ...activeClip, topBannerText: e.target.value })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#08080C] px-2.5 py-1.5 text-xs font-bold uppercase text-[#F5F2EB] outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Subtitle Cues ({activeClip.subtitles.length})
                  </span>
                  <button
                    onClick={() =>
                      onUpdateClip({
                        ...activeClip,
                        subtitles: [
                          ...activeClip.subtitles,
                          {
                            id: uid('sub'),
                            startOffset: Number(clipTime.toFixed(1)),
                            endOffset: Number(Math.min(clipDuration, clipTime + 2.2).toFixed(1)),
                            text: 'New viral caption here',
                            highlightWord: 'viral',
                          },
                        ],
                      })
                    }
                    className="flex items-center gap-1 rounded-lg bg-[#D4AF37]/15 px-2.5 py-1 text-[11px] font-semibold text-[#F3D578] hover:bg-[#D4AF37]/25"
                  >
                    <Plus className="h-3 w-3" /> Add at {clipTime.toFixed(1)}s
                  </button>
                </div>

                <div className="space-y-2.5">
                  {activeClip.subtitles.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-2xl border border-white/10 bg-[#0B0C11] p-3"
                    >
                      <div className="mb-2 flex items-center justify-between text-[10px] text-[#9A9589]">
                        <span className="font-mono-code text-[#F3D578]">
                          {sub.startOffset.toFixed(1)}s – {sub.endOffset.toFixed(1)}s
                        </span>
                        <button
                          onClick={() =>
                            onUpdateClip({
                              ...activeClip,
                              subtitles: activeClip.subtitles.filter((x) => x.id !== sub.id),
                            })
                          }
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={sub.text}
                        onChange={(e) =>
                          onUpdateClip({
                            ...activeClip,
                            subtitles: activeClip.subtitles.map((x) =>
                              x.id === sub.id ? { ...x, text: e.target.value } : x
                            ),
                          })
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#08080C] px-2.5 py-1.5 text-xs text-[#F5F2EB] outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TRANSITIONS TAB */}
            {tab === 'transitions' && (
              <div className="space-y-4">
                <p className="text-xs text-[#9A9589]">
                  Click any pro transition to drop it at the current playhead (
                  <span className="font-mono-code text-[#F3D578]">{clipTime.toFixed(1)}s</span>).
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {TRANSITION_OPTIONS.map((tr) => (
                    <button
                      key={tr.type}
                      onClick={() =>
                        onUpdateClip({
                          ...activeClip,
                          transitions: [
                            ...activeClip.transitions,
                            {
                              id: uid('tr'),
                              atOffset: Number(clipTime.toFixed(1)),
                              duration: 0.55,
                              type: tr.type,
                              label: tr.label,
                            },
                          ],
                        })
                      }
                      className="rounded-2xl border border-white/10 bg-[#0B0C11] p-3 text-left transition hover:border-[#D4AF37]/50 hover:bg-[#17150E]"
                    >
                      {/* Top Hook Banner (Podcast Shorts style) */}
                <div className="rounded-2xl border border-white/10 bg-[#0B0C11] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                      Top Hook Banner
                    </span>
                    <button
                      onClick={() =>
                        onUpdateClip({ ...activeClip, showTopBanner: !activeClip.showTopBanner })
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        activeClip.showTopBanner
                          ? 'bg-[#D4AF37] text-[#08080C]'
                          : 'bg-white/10 text-[#9A9589]'
                      }`}
                    >
                      {activeClip.showTopBanner ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={activeClip.topBannerText}
                    placeholder="WAIT FOR END"
                    onChange={(e) =>
                      onUpdateClip({ ...activeClip, topBannerText: e.target.value })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#08080C] px-2.5 py-1.5 text-xs font-bold uppercase text-[#F5F2EB] outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#F5F2EB]">{tr.label}</span>
                        <Wand2 className="h-3.5 w-3.5 text-[#D4AF37]" />
                      </div>
                      <p className="mt-1 text-[10px] text-[#9A9589]">{tr.desc}</p>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 pt-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Active Transitions ({activeClip.transitions.length})
                  </div>
                  {activeClip.transitions.map((tr) => (
                    <div
                      key={tr.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B0C11] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#F5F2EB]">{tr.label}</span>
                        <span className="font-mono-code ml-2 text-[11px] text-[#F3D578]">
                          @{tr.atOffset.toFixed(1)}s
                        </span>
                      </div>
                      <button
                        onClick={() =>
                          onUpdateClip({
                            ...activeClip,
                            transitions: activeClip.transitions.filter((x) => x.id !== tr.id),
                          })
                        }
                        className="text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* MEME GIFS TAB */}
            {tab === 'memes' && (
              <div className="space-y-4">
                <p className="text-xs text-[#9A9589]">
                  Add animated meme reaction overlays at playhead (
                  <span className="font-mono-code text-[#F3D578]">{clipTime.toFixed(1)}s</span>).
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {MEME_GIFS.map((gif) => (
                    <button
                      key={gif.id}
                      onClick={() =>
                        onUpdateClip({
                          ...activeClip,
                          memeGifs: [
                            ...activeClip.memeGifs,
                            {
                              id: uid('gif'),
                              gifId: gif.id,
                              label: gif.label,
                              startOffset: Number(clipTime.toFixed(1)),
                              endOffset: Number(Math.min(clipDuration, clipTime + 2.5).toFixed(1)),
                              xPercent: 72,
                              yPercent: 22,
                              scale: 1,
                            },
                          ],
                        })
                      }
                      className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0B0C11] p-2.5 text-left transition hover:border-[#D4AF37]/50"
                    >
                      <span className="text-2xl">{gif.emoji}</span>
                      <div>
                        <div className="text-xs font-bold text-[#F5F2EB]">{gif.label}</div>
                        <div className="text-[10px] text-[#9A9589]">{gif.tagline}</div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 pt-1">
                  {activeClip.memeGifs.map((gif) => (
                    <div
                      key={gif.id}
                      className="rounded-2xl border border-white/10 bg-[#0B0C11] p-3 text-xs"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-bold text-[#F8E7A6]">
                          {gif.label} ({gif.startOffset.toFixed(1)}s–{gif.endOffset.toFixed(1)}s)
                        </span>
                        <button
                          onClick={() =>
                            onUpdateClip({
                              ...activeClip,
                              memeGifs: activeClip.memeGifs.filter((x) => x.id !== gif.id),
                            })
                          }
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[10px] text-[#9A9589]">
                        <label>
                          X ({gif.xPercent}%)
                          <input
                            type="range"
                            min={15}
                            max={85}
                            value={gif.xPercent}
                            onChange={(e) =>
                              onUpdateClip({
                                ...activeClip,
                                memeGifs: activeClip.memeGifs.map((x) =>
                                  x.id === gif.id ? { ...x, xPercent: Number(e.target.value) } : x
                                ),
                              })
                            }
                            className="w-full"
                          />
                        </label>
                        <label>
                          Y ({gif.yPercent}%)
                          <input
                            type="range"
                            min={15}
                            max={85}
                            value={gif.yPercent}
                            onChange={(e) =>
                              onUpdateClip({
                                ...activeClip,
                                memeGifs: activeClip.memeGifs.map((x) =>
                                  x.id === gif.id ? { ...x, yPercent: Number(e.target.value) } : x
                                ),
                              })
                            }
                            className="w-full"
                          />
                        </label>
                        <label>
                          Size ({gif.scale.toFixed(1)}x)
                          <input
                            type="range"
                            min={0.6}
                            max={1.6}
                            step={0.1}
                            value={gif.scale}
                            onChange={(e) =>
                              onUpdateClip({
                                ...activeClip,
                                memeGifs: activeClip.memeGifs.map((x) =>
                                  x.id === gif.id ? { ...x, scale: Number(e.target.value) } : x
                                ),
                              })
                            }
                            className="w-full"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* MEME SFX TAB */}
            {tab === 'sfx' && (
              <div className="space-y-4">
                <p className="text-xs text-[#9A9589]">
                  Click 🔊 to preview or <strong>+ Drop</strong> at playhead (
                  <span className="font-mono-code text-[#F3D578]">{clipTime.toFixed(1)}s</span>).
                </p>
                <div className="space-y-2">
                  {MEME_SOUNDS.map((sfx) => (
                    <div
                      key={sfx.id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0B0C11] px-3 py-2.5"
                    >
                      <button
                        onClick={() => playMemeSound(sfx.id, 0.85)}
                        className="flex items-center gap-2.5 text-left"
                      >
                        <span className="text-xl">{sfx.emoji}</span>
                        <div>
                          <div className="text-xs font-bold text-[#F5F2EB]">{sfx.label}</div>
                          <div className="text-[10px] text-[#9A9589]">{sfx.description}</div>
                        </div>
                      </button>
                      <button
                        onClick={() => {
                          playMemeSound(sfx.id, 0.85);
                          onUpdateClip({
                            ...activeClip,
                            memeSounds: [
                              ...activeClip.memeSounds,
                              {
                                id: uid('sfx'),
                                soundId: sfx.id,
                                label: sfx.label,
                                atOffset: Number(clipTime.toFixed(1)),
                                volume: 0.85,
                              },
                            ],
                          });
                        }}
                        className="rounded-lg bg-[#D4AF37]/15 px-2.5 py-1 text-[11px] font-bold text-[#F3D578] hover:bg-[#D4AF37]/25"
                      >
                        + Drop
                      </button>
                    </div>
                  ))}
                </div>

                {activeClip.memeSounds.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                      Timeline SFX ({activeClip.memeSounds.length})
                    </div>
                    {activeClip.memeSounds.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B0C11] px-3 py-2 text-xs"
                      >
                        <span>
                          {s.label}{' '}
                          <span className="font-mono-code text-[#F3D578]">
                            @{s.atOffset.toFixed(1)}s
                          </span>
                        </span>
                        <button
                          onClick={() =>
                            onUpdateClip({
                              ...activeClip,
                              memeSounds: activeClip.memeSounds.filter((x) => x.id !== s.id),
                            })
                          }
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* AI 4K ENHANCE TAB */}
            {tab === 'enhance' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-[#D4AF37]/30 bg-[#14120B] p-3.5">
                  <div>
                    <div className="text-xs font-bold text-[#F8E7A6]">
                      AI 4K Super-Resolution
                    </div>
                    <div className="text-[10px] text-[#9A9589]">
                      Upscale, sharpen edges &amp; boost HDR clarity
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateClip({
                        ...activeClip,
                        aiEnhance: {
                          ...activeClip.aiEnhance,
                          enabled: !activeClip.aiEnhance.enabled,
                        },
                      })
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      activeClip.aiEnhance.enabled
                        ? 'bg-[#D4AF37] text-[#08080C]'
                        : 'bg-white/10 text-[#9A9589]'
                    }`}
                  >
                    {activeClip.aiEnhance.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                <button
                  disabled={isAutoTuning4K}
                  onClick={async () => {
                    setIsAutoTuning4K(true);
                    try {
                      const tuned = await autoTune4KEnhanceWithGemini(
                        videoRef.current,
                        video,
                        apiKey,
                        selectedModel
                      );
                      onUpdateClip({ ...activeClip, aiEnhance: tuned });
                      setBypassEnhance(false);
                    } finally {
                      setIsAutoTuning4K(false);
                    }
                  }}
                  className="gold-button flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-extrabold uppercase tracking-wider disabled:opacity-50"
                >
                  <Sparkles className={`h-3.5 w-3.5 ${isAutoTuning4K ? 'animate-spin' : ''}`} />
                  {isAutoTuning4K ? 'Gemini Analyzing Frame...' : 'Auto-Enhance with Gemini AI'}
                </button>

                {activeClip.aiEnhance.aiDiagnosis && (
                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-[11px] text-emerald-200">
                    {activeClip.aiEnhance.aiDiagnosis}
                  </div>
                )}

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Target Output Resolution
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'source', label: 'Original' },
                        { id: '1080p', label: '1080p Full HD' },
                        { id: '2k', label: '2K QHD' },
                        { id: '4k', label: '4K Ultra HD' },
                      ] as { id: TargetResolutionId; label: string }[]
                    ).map((res) => {
                      const dims = getTargetDimensions(preset, res.id, video.width, video.height);
                      const active = activeClip.aiEnhance.targetResolution === res.id;
                      return (
                        <button
                          key={res.id}
                          onClick={() =>
                            onUpdateClip({
                              ...activeClip,
                              aiEnhance: {
                                ...activeClip.aiEnhance,
                                enabled: true,
                                targetResolution: res.id,
                              },
                            })
                          }
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                              : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                          }`}
                        >
                          <div className="font-bold">{res.label}</div>
                          <div className="font-mono-code text-[10px] opacity-75">
                            {dims.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Shorts Layout Framing
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'podcast-letterbox', label: 'Podcast Cinema', desc: 'Top/Bottom Matte' },
                        { id: 'full-bleed', label: 'Full Bleed', desc: 'Edge-to-Edge' },
                        { id: 'ambient-blur', label: 'Ambient Blur', desc: 'Blurred BG' },
                      ] as { id: FramingModeId; label: string; desc: string }[]
                    ).map((fm) => (
                      <button
                        key={fm.id}
                        onClick={() => onUpdateClip({ ...activeClip, framingMode: fm.id })}
                        className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                          activeClip.framingMode === fm.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                            : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                        }`}
                      >
                        <div className="font-bold">{fm.label}</div>
                        <div className="text-[10px] opacity-75">{fm.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0B0C11] p-3.5">
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9A9589]">
                      <span>AI Detail &amp; Edge Sharpness</span>
                      <span className="font-mono-code text-[#F3D578]">
                        {activeClip.aiEnhance.sharpness}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeClip.aiEnhance.sharpness}
                      onChange={(e) =>
                        onUpdateClip({
                          ...activeClip,
                          aiEnhance: {
                            ...activeClip.aiEnhance,
                            enabled: true,
                            sharpness: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9A9589]">
                      <span>De-Noise &amp; Compression Clean</span>
                      <span className="font-mono-code text-[#F3D578]">
                        {activeClip.aiEnhance.denoise}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeClip.aiEnhance.denoise}
                      onChange={(e) =>
                        onUpdateClip({
                          ...activeClip,
                          aiEnhance: {
                            ...activeClip.aiEnhance,
                            enabled: true,
                            denoise: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9A9589]">
                      <span>HDR Dynamic Range Boost</span>
                      <span className="font-mono-code text-[#F3D578]">
                        {activeClip.aiEnhance.hdrToneBoost}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeClip.aiEnhance.hdrToneBoost}
                      onChange={(e) =>
                        onUpdateClip({
                          ...activeClip,
                          aiEnhance: {
                            ...activeClip.aiEnhance,
                            enabled: true,
                            hdrToneBoost: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* FRAME & EXPORT TAB */}
            {tab === 'export' && (
              <div className="space-y-5">
                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Output Dimensions
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {ASPECT_RATIO_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => onChangeAspectRatio(p.id)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                          aspectRatioId === p.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                            : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                        }`}
                      >
                        <div className="font-bold">{p.label}</div>
                        <div className="font-mono-code text-[10px] opacity-75">
                          {p.ratioLabel} • {p.width}×{p.height}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Shorts Layout Framing
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'podcast-letterbox', label: 'Podcast Cinema', desc: 'Top/Bottom Matte' },
                        { id: 'full-bleed', label: 'Full Bleed', desc: 'Edge-to-Edge' },
                        { id: 'ambient-blur', label: 'Ambient Blur', desc: 'Blurred BG' },
                      ] as { id: FramingModeId; label: string; desc: string }[]
                    ).map((fm) => (
                      <button
                        key={fm.id}
                        onClick={() => onUpdateClip({ ...activeClip, framingMode: fm.id })}
                        className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                          activeClip.framingMode === fm.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                            : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                        }`}
                      >
                        <div className="font-bold">{fm.label}</div>
                        <div className="text-[10px] opacity-75">{fm.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0B0C11] p-3.5">
                  <button
                    type="button"
                    disabled={isReframingFace}
                    onClick={async () => {
                      setIsReframingFace(true);
                      setFaceTrackNote(null);
                      try {
                        const res = await autoReframeFaceWithGemini(
                          videoRef.current,
                          apiKey,
                          selectedModel
                        );
                        onUpdateClip({
                          ...activeClip,
                          framingMode: 'full-bleed',
                          cropOffsetX: res.cropOffsetX,
                          zoomLevel: res.zoomLevel,
                        });
                        setFaceTrackNote(res.reason);
                      } finally {
                        setIsReframingFace(false);
                      }
                    }}
                    className="gold-button flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[11px] font-extrabold uppercase tracking-wider disabled:opacity-50"
                  >
                    <ScanFace className={`h-3.5 w-3.5 ${isReframingFace ? 'animate-pulse' : ''}`} />
                    {isReframingFace
                      ? 'Detecting Main Face...'
                      : 'AI Auto-Center Face (Full Screen)'}
                  </button>
                  {faceTrackNote && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[10px] text-emerald-200">
                      {faceTrackNote}
                    </div>
                  )}
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9A9589]">
                      <span>Framing Pan (X)</span>
                      <span className="font-mono-code text-[#F3D578]">
                        {Math.round(activeClip.cropOffsetX * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.5}
                      max={0.5}
                      step={0.05}
                      value={activeClip.cropOffsetX}
                      onChange={(e) =>
                        onUpdateClip({ ...activeClip, cropOffsetX: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9A9589]">
                      <span>Cinema Zoom</span>
                      <span className="font-mono-code text-[#F3D578]">
                        {activeClip.zoomLevel.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={1.5}
                      step={0.02}
                      value={activeClip.zoomLevel}
                      onChange={(e) =>
                        onUpdateClip({ ...activeClip, zoomLevel: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-[#9A9589]">
                    Color Grading
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'luxury-warm', label: 'Luxury Warm' },
                        { id: 'obsidian-noir', label: 'Obsidian Noir' },
                        { id: 'vivid-cinema', label: 'Vivid Cinema' },
                        { id: 'natural', label: 'Natural Clean' },
                      ] as { id: ColorGradeId; label: string }[]
                    ).map((cg) => (
                      <button
                        key={cg.id}
                        onClick={() => onUpdateClip({ ...activeClip, colorGrade: cg.id })}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                          activeClip.colorGrade === cg.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                            : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                        }`}
                      >
                        {cg.label}
                      </button>
                    ))}
                  </div>
                </div>

                {isExporting ? (
                  <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#15130D] p-4">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#F8E7A6]">
                      <span className="flex items-center gap-2">
                        <Film className="h-4 w-4 animate-pulse text-[#D4AF37]" />
                        Rendering HD Clip...
                      </span>
                      <span className="font-mono-code">{exportProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#B58D22] via-[#F3D578] to-[#D4AF37] transition-all"
                        style={{ width: `${exportProgress}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={handleExport}
                    className="gold-button flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-xs font-extrabold uppercase tracking-widest"
                  >
                    <Download className="h-4 w-4" />
                    Export{' '}
                    {activeClip.aiEnhance?.enabled
                      ? `${activeClip.aiEnhance.targetResolution.toUpperCase()} (${
                          getTargetDimensions(
                            preset,
                            activeClip.aiEnhance.targetResolution,
                            video.width,
                            video.height
                          ).label
                        })`
                      : `${preset.label} HD`}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
      )}

      {/* DEDICATED CLIPPED VIDEOS & DOWNLOAD VAULT */}
      <section className="luxe-panel mt-6 rounded-3xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-[#F5F2EB]">
              <Film className="h-5 w-5 text-[#D4AF37]" />
              Clipped Videos &amp; Download Vault
            </h2>
            <p className="text-xs text-[#9A9589]">
              Preview your rendered shorts with burned-in subtitles, transitions, meme GIFs &amp; SFX, then download anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleExport}
              disabled={isExporting}
              className="gold-button flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              Render Active Clip
            </button>
            {clips.length > 1 && (
              <button
                onClick={handleExportAll}
                disabled={isExporting}
                className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F8E7A6] transition hover:bg-[#D4AF37]/20 disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Render All {clips.length} Clips
              </button>
            )}
          </div>
        </div>

        {/* Live Generation % Completion Banner */}
        {studioNotice && (
          <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
            {studioNotice}
          </div>
        )}
        {uploadError && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {uploadError}
          </div>
        )}
        {isExporting && (
          <div className="mb-6 rounded-2xl border border-[#D4AF37]/45 bg-gradient-to-r from-[#1A160C] via-[#12131B] to-[#1A160C] p-5 shadow-[0_0_30px_rgba(212,175,55,0.12)]">
            <div className="mb-2.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D4AF37]/20 text-[#F3D578]">
                  <Film className="h-4.5 w-4.5 animate-pulse" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#F8E7A6]">
                    Generating Clipped Video: {exportingTitle || activeClip.title}
                  </div>
                  <div className="text-[11px] text-[#9A9589]">
                    Rendering frames, subtitles, transitions, meme overlays &amp; audio mix...
                  </div>
                </div>
              </div>
              <div className="font-mono-code text-2xl font-extrabold gold-gradient-text">
                {exportProgress}%
              </div>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#B58D22] via-[#F8E7A6] to-[#D4AF37] transition-all duration-150"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Exported Clips Grid */}
        {exportedClips.length === 0 && !isExporting ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4AF37]/20 bg-[#0A0B10]/70 py-10 text-center">
            <Film className="mb-2.5 h-8 w-8 text-[#D4AF37]/60" />
            <p className="text-sm font-semibold text-[#F5F2EB]">
              No clipped videos rendered yet
            </p>
            <p className="mt-1 max-w-md text-xs text-[#9A9589]">
              Click <strong>Render Active Clip</strong> or <strong>Render All {clips.length} Clips</strong> above to generate your final videos with live % progress and instant preview &amp; download.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {exportedClips.map((item) => (
              <div
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#D4AF37]/25 bg-[#0A0B10] shadow-xl"
              >
                <div className="relative bg-black">
                  <video
                    src={item.url}
                    controls
                    className="max-h-[300px] w-full object-contain"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono-code rounded-md bg-[#D4AF37]/15 px-2 py-0.5 text-[10px] font-bold text-[#F3D578]">
                        {item.ratioLabel} • {item.resolutionLabel}
                      </span>
                      <span className="font-mono-code text-[10px] text-[#9A9589]">
                        {item.durationSec}s • {item.sizeMB} MB
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#F5F2EB]">{item.title}</h3>
                  </div>

                  <div className="mt-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <a
                        href={item.url}
                        download={item.filename}
                        className="gold-button flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wider"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                      <button
                        onClick={() => handleUploadToYouTube(item)}
                        disabled={uploadingItemId === item.id}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 py-2.5 text-xs font-extrabold uppercase tracking-wider text-red-200 transition hover:bg-red-500/25 disabled:opacity-50"
                        title={
                          youtubeChannel
                            ? `Upload directly to ${youtubeChannel.title} (${ytPrivacy})`
                            : 'Downloads clip, copies title & opens your YouTube Studio upload page (No API key needed)'
                        }
                      >
                        <Youtube className="h-3.5 w-3.5 text-red-400" />
                        {uploadingItemId === item.id ? `${uploadProgress}%` : 'Upload YT'}
                      </button>
                      <button
                        onClick={() => handleRemoveExported(item)}
                        className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-[#9A9589] transition hover:border-red-500/40 hover:text-red-300"
                        title="Remove from vault"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {uploadingItemId === item.id && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-red-500 transition-all"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    )}

                    {item.uploadedYoutubeUrl && (
                      <a
                        href={item.uploadedYoutubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Uploaded! View on YouTube
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
