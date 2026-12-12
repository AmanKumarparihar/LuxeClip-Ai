import React from 'react';
import { ArrowLeft, Cpu, Crown, KeyRound, Sparkles, Youtube } from 'lucide-react';
import { GeminiModelInfo } from '../services/geminiService';
import { YouTubeChannelProfile } from '../services/youtubeUploadService';

interface NavbarProps {
  hasApiKey: boolean;
  selectedModel: string;
  availableModels: GeminiModelInfo[];
  onSelectModel: (modelId: string) => void;
  onOpenApiKey: () => void;
  youtubeChannel: YouTubeChannelProfile | null;
  onOpenYouTubeConnect: () => void;
  inEditor: boolean;
  onBackToStudio: () => void;
  videoName?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  hasApiKey,
  selectedModel,
  availableModels,
  onSelectModel,
  onOpenApiKey,
  youtubeChannel,
  onOpenYouTubeConnect,
  inEditor,
  onBackToStudio,
  videoName,
}) => {
  return (
    <header className="sticky top-0 z-40 border-b border-[#D4AF37]/15 bg-[#08080C]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between px-5 py-3.5">
        <div className="flex items-center gap-4">
          {inEditor && (
            <button
              onClick={onBackToStudio}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F5F2EB]/80 transition hover:border-[#D4AF37]/40 hover:text-[#F8E7A6]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              New Project
            </button>
          )}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-gradient-to-br from-[#2B230F] to-[#111218] shadow-[0_0_20px_rgba(212,175,55,0.2)]">
              <Crown className="h-4.5 w-4.5 text-[#F3D578]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-bold tracking-wide gold-gradient-text">
                  LuxeClip AI
                </span>
                <span className="rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#F3D578]">
                  Atelier
                </span>
              </div>
              {videoName && (
                <p className="max-w-[240px] truncate text-[11px] text-[#9A9589]">
                  {videoName}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {hasApiKey && availableModels.length > 0 ? (
            <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:flex">
              <Cpu className="h-3.5 w-3.5 shrink-0" />
              <select
                value={selectedModel}
                onChange={(e) => onSelectModel(e.target.value)}
                className="bg-transparent font-mono-code text-[11px] font-semibold text-emerald-200 outline-none cursor-pointer"
                title="Switch active Gemini AI model"
              >
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#101117] text-[#F5F2EB]">
                    {m.id}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium sm:flex ${
                hasApiKey
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-[#D4AF37]/25 bg-[#D4AF37]/10 text-[#F3D578]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {hasApiKey ? `${selectedModel}` : 'Studio Demo AI Mode'}
            </div>
          )}

          <button
            onClick={onOpenYouTubeConnect}
            className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              youtubeChannel
                ? 'border-red-500/40 bg-red-500/10 text-red-200 hover:bg-red-500/20'
                : 'border-white/15 bg-[#15161F] text-[#F5F2EB]/85 hover:border-red-400/50 hover:text-red-200'
            }`}
          >
            <Youtube className="h-3.5 w-3.5 text-red-400" />
            {youtubeChannel ? youtubeChannel.title : 'Connect YouTube'}
          </button>

          <button
            onClick={onOpenApiKey}
            className="flex items-center gap-2 rounded-full border border-[#D4AF37]/35 bg-[#15161F] px-3.5 py-1.5 text-xs font-semibold text-[#F8E7A6] transition hover:border-[#D4AF37] hover:bg-[#1E1B12]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#D4AF37]" />
            {hasApiKey ? 'Update Gemini Key' : 'Connect Gemini Key'}
          </button>
        </div>
      </div>
    </header>
  );
};
