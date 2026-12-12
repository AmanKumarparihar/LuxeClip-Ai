import React, { useRef, useState } from 'react';
import {
  Clock,
  Film,
  Flame,
  Layers,
  MonitorPlay,
  Scissors,
  Smile,
  Sparkles,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import {
  ASPECT_RATIO_PRESETS,
  GenerationConfig,
  SourceVideoMeta,
} from '../types';
import { AnalysisProgress } from '../services/geminiService';

interface UploadStageProps {
  video: SourceVideoMeta | null;
  config: GenerationConfig;
  onConfigChange: (next: GenerationConfig) => void;
  onVideoSelected: (file: File) => void;
  onLoadSample: () => Promise<void>;
  onAnalyze: () => void;
  isAnalyzing: boolean;
  isLoadingSample: boolean;
  progress: AnalysisProgress | null;
  error: string | null;
}

export const UploadStage: React.FC<UploadStageProps> = ({
  video,
  config,
  onConfigChange,
  onVideoSelected,
  onLoadSample,
  onAnalyze,
  isAnalyzing,
  isLoadingSample,
  progress,
  error,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/')) {
      onVideoSelected(file);
    }
  };

  const applyDurationPreset = (min: number, max: number) => {
    onConfigChange({ ...config, minDuration: min, maxDuration: max });
  };

  return (
    <main className="mx-auto max-w-[1380px] px-5 py-10">
      {/* Editorial Hero */}
      <div className="mb-10 text-center">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-[#F3D578]">
          <Sparkles className="h-3.5 w-3.5" />
          Gemini Multimodal AI Director
        </div>
        <h1 className="font-display text-4xl font-bold tracking-tight text-[#F5F2EB] sm:text-6xl">
          Turn Long Videos Into{' '}
          <span className="italic gold-gradient-text">Viral Gold</span>
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-[#9A9589] sm:text-base">
          Upload any creator video. Gemini AI hunts for peak moments, cuts your exact clip count &amp; dimensions, burns in luxury subtitles, and drops pro transitions, meme GIFs, and viral sound effects.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Video Upload & Preview */}
        <div className="lg:col-span-5">
          <div className="luxe-panel h-full rounded-3xl p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-[#F3D578]">
                <Film className="h-4 w-4" />
                1. Source Master Video
              </h2>
              {video && (
                <button
                  onClick={() => inputRef.current?.click()}
                  className="text-xs font-medium text-[#D4AF37] underline-offset-4 hover:underline"
                >
                  Replace Video
                </button>
              )}
            </div>

            <input
              ref={inputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onVideoSelected(file);
              }}
            />

            {!video ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
                className={`group flex min-h-[340px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                  isDragging
                    ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                    : 'border-[#D4AF37]/25 bg-[#0A0B10]/70 hover:border-[#D4AF37]/60 hover:bg-[#12131B]'
                }`}
              >
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-br from-[#292210] to-[#111218] text-[#F3D578] shadow-lg transition group-hover:scale-105">
                  <UploadCloud className="h-7 w-7" />
                </div>
                <p className="text-base font-semibold text-[#F5F2EB]">
                  Drop your long-form video here
                </p>
                <p className="mt-1 text-xs text-[#9A9589]">
                  MP4, MOV, WebM — 100% private &amp; ToS-safe creator workflow
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <span className="gold-button rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider">
                    Browse Local File
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-2xl border border-[#D4AF37]/25 bg-black">
                  <video
                    src={video.url}
                    controls
                    className="aspect-video w-full object-contain"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-white/10 bg-[#0A0B10] p-3.5 text-center">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#9A9589]">Duration</div>
                    <div className="font-mono-code mt-0.5 text-sm font-semibold text-[#F8E7A6]">
                      {Math.floor(video.duration / 60)}:
                      {String(Math.round(video.duration % 60)).padStart(2, '0')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#9A9589]">Resolution</div>
                    <div className="font-mono-code mt-0.5 text-sm font-semibold text-[#F5F2EB]">
                      {video.width}×{video.height}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#9A9589]">Size</div>
                    <div className="font-mono-code mt-0.5 text-sm font-semibold text-[#F5F2EB]">
                      {video.sizeMB} MB
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 1-click Sample Video */}
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#D4AF37]/15 bg-[#12131B]/80 px-4 py-3">
              <div>
                <p className="text-xs font-semibold text-[#F5F2EB]">
                  Want to test right away?
                </p>
                <p className="text-[11px] text-[#9A9589]">
                  Generates a 36s multi-scene HD sample in-browser
                </p>
              </div>
              <button
                onClick={onLoadSample}
                disabled={isLoadingSample || isAnalyzing}
                className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#F3D578] transition hover:bg-[#D4AF37]/20 disabled:opacity-50"
              >
                {isLoadingSample ? 'Crafting...' : 'Load Sample Video'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: AI Director Configuration */}
        <div className="lg:col-span-7">
          <div className="luxe-panel rounded-3xl p-6">
            <h2 className="mb-5 flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-[#F3D578]">
              <Wand2 className="h-4 w-4" />
              2. AI Clipping &amp; Studio Specifications
            </h2>

            {/* Aspect Ratio / Platform Dimensions */}
            <div className="mb-6">
              <label className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9A9589]">
                <MonitorPlay className="h-3.5 w-3.5 text-[#D4AF37]" />
                Target Dimensions &amp; Platform
              </label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {ASPECT_RATIO_PRESETS.map((preset) => {
                  const active = config.aspectRatioId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() =>
                        onConfigChange({ ...config, aspectRatioId: preset.id })
                      }
                      className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-[#D4AF37] bg-[#D4AF37]/12 shadow-[0_0_20px_rgba(212,175,55,0.14)]'
                          : 'border-white/10 bg-[#0B0C11] hover:border-[#D4AF37]/35'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-xs font-bold text-[#F5F2EB]">
                          {preset.label}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-mono-code text-[10px] font-bold ${
                            active
                              ? 'bg-[#D4AF37] text-[#08080C]'
                              : 'bg-white/10 text-[#9A9589]'
                          }`}
                        >
                          {preset.ratioLabel}
                        </span>
                      </div>
                      <span className="mt-1 text-[11px] text-[#9A9589]">
                        {preset.width}×{preset.height}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clip Count & Duration Row */}
            <div className="mb-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {/* Number of Clips */}
              <div className="rounded-2xl border border-white/10 bg-[#0B0C11] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F5F2EB]">
                    <Layers className="h-3.5 w-3.5 text-[#D4AF37]" />
                    Number of Clips
                  </span>
                  <span className="font-mono-code rounded-lg bg-[#D4AF37]/15 px-2.5 py-0.5 text-sm font-bold text-[#F3D578]">
                    {config.clipCount} {config.clipCount === 1 ? 'Clip' : 'Clips'}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={config.clipCount}
                  onChange={(e) =>
                    onConfigChange({ ...config, clipCount: Number(e.target.value) })
                  }
                  className="w-full cursor-pointer"
                />
                <div className="mt-1 flex justify-between font-mono-code text-[10px] text-[#9A9589]">
                  <span>1</span>
                  <span>5</span>
                  <span>10</span>
                </div>
              </div>

              {/* Customizable Duration */}
              <div className="rounded-2xl border border-white/10 bg-[#0B0C11] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F5F2EB]">
                    <Clock className="h-3.5 w-3.5 text-[#D4AF37]" />
                    Clip Duration Range
                  </span>
                  <span className="font-mono-code text-xs font-bold text-[#F3D578]">
                    {config.minDuration}s – {config.maxDuration}s
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] text-[#9A9589]">Min ({config.minDuration}s)</span>
                    <input
                      type="range"
                      min={5}
                      max={90}
                      value={config.minDuration}
                      onChange={(e) => {
                        const min = Number(e.target.value);
                        onConfigChange({
                          ...config,
                          minDuration: min,
                          maxDuration: Math.max(min + 3, config.maxDuration),
                        });
                      }}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-[#9A9589]">Max ({config.maxDuration}s)</span>
                    <input
                      type="range"
                      min={10}
                      max={180}
                      value={config.maxDuration}
                      onChange={(e) => {
                        const max = Number(e.target.value);
                        onConfigChange({
                          ...config,
                          maxDuration: max,
                          minDuration: Math.min(config.minDuration, max - 3),
                        });
                      }}
                      className="w-full"
                    />
                  </div>
                </div>
                <div className="mt-2 flex gap-1.5">
                  {[
                    { label: '15s Snap', min: 10, max: 18 },
                    { label: '30s Sweet', min: 20, max: 35 },
                    { label: '60s Deep', min: 45, max: 60 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      onClick={() => applyDurationPreset(p.min, p.max)}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-medium text-[#9A9589] hover:border-[#D4AF37]/40 hover:text-[#F8E7A6]"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* AI Enhancements Toggles */}
            <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <button
                onClick={() =>
                  onConfigChange({ ...config, autoSubtitles: !config.autoSubtitles })
                }
                className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
                  config.autoSubtitles
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F5F2EB]'
                    : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                }`}
              >
                <Scissors className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                <div>
                  <div className="text-xs font-bold">AI Subtitles</div>
                  <div className="text-[10px] opacity-75">Word-highlighted</div>
                </div>
              </button>

              <button
                onClick={() =>
                  onConfigChange({ ...config, autoTransitions: !config.autoTransitions })
                }
                className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
                  config.autoTransitions
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F5F2EB]'
                    : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                }`}
              >
                <Flame className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                <div>
                  <div className="text-xs font-bold">Pro Transitions</div>
                  <div className="text-[10px] opacity-75">Whip, Zoom, Leaks</div>
                </div>
              </button>

              <button
                onClick={() =>
                  onConfigChange({ ...config, autoMemes: !config.autoMemes })
                }
                className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
                  config.autoMemes
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F5F2EB]'
                    : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                }`}
              >
                <Smile className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                <div>
                  <div className="text-xs font-bold">Meme GIFs &amp; SFX</div>
                  <div className="text-[10px] opacity-75">AI-timed comedy</div>
                </div>
              </button>

              <button
                onClick={() =>
                  onConfigChange({ ...config, autoEnhance4K: !config.autoEnhance4K })
                }
                className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
                  config.autoEnhance4K
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F5F2EB]'
                    : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                }`}
              >
                <Sparkles className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                <div>
                  <div className="text-xs font-bold">AI 4K Enhance</div>
                  <div className="text-[10px] opacity-75">Up to 4K UHD</div>
                </div>
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                {error}
              </div>
            )}

            {/* Progress or CTA */}
            {isAnalyzing && progress ? (
              <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#15130D] p-5">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#F8E7A6]">
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 animate-spin text-[#D4AF37]" />
                    {progress.message}
                  </span>
                  <span className="font-mono-code">{progress.percent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#B58D22] via-[#F3D578] to-[#D4AF37] transition-all duration-300"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            ) : (
              <button
                onClick={onAnalyze}
                disabled={!video || isLoadingSample}
                className="gold-button flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-sm font-extrabold uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Sparkles className="h-4.5 w-4.5" />
                {video
                  ? `Find Best ${config.clipCount} Moments with Gemini AI`
                  : 'Upload or Load Sample Video to Begin'}
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};
