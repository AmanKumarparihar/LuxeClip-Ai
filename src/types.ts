export type AspectRatioId =
  | 'youtube-shorts'
  | 'instagram-reels'
  | 'tiktok'
  | 'instagram-square'
  | 'instagram-portrait'
  | 'youtube-wide';

export interface AspectRatioPreset {
  id: AspectRatioId;
  label: string;
  platform: string;
  ratioLabel: string;
  width: number;
  height: number;
}

export const ASPECT_RATIO_PRESETS: AspectRatioPreset[] = [
  {
    id: 'youtube-shorts',
    label: 'YouTube Shorts',
    platform: 'YouTube',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
  },
  {
    id: 'instagram-reels',
    label: 'Instagram Reels',
    platform: 'Instagram',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
  },
  {
    id: 'tiktok',
    label: 'TikTok Vertical',
    platform: 'TikTok',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
  },
  {
    id: 'instagram-portrait',
    label: 'IG Portrait',
    platform: 'Instagram Feed',
    ratioLabel: '4:5',
    width: 1080,
    height: 1350,
  },
  {
    id: 'instagram-square',
    label: 'Square Post',
    platform: 'Feed / X',
    ratioLabel: '1:1',
    width: 1080,
    height: 1080,
  },
  {
    id: 'youtube-wide',
    label: 'YouTube Cinema',
    platform: 'YouTube 16:9',
    ratioLabel: '16:9',
    width: 1920,
    height: 1080,
  },
];

export type TransitionType =
  | 'zoom-punch'
  | 'whip-pan'
  | 'gold-light-leak'
  | 'glitch-cut'
  | 'film-burn'
  | 'cross-dissolve';

export type SubtitleStyleId =
  | 'viral-glow'
  | 'champagne-gold'
  | 'hormozi-pop'
  | 'editorial-serif'
  | 'neon-cyber';

export type FramingModeId = 'podcast-letterbox' | 'full-bleed' | 'ambient-blur';

export type ColorGradeId =
  | 'natural'
  | 'luxury-warm'
  | 'obsidian-noir'
  | 'vivid-cinema';

export type MemeSoundId =
  | 'vine-boom'
  | 'airhorn'
  | 'record-scratch'
  | 'sad-violin'
  | 'rimshot'
  | 'whoosh'
  | 'pop-bruh'
  | 'cash-register';

export type MemeGifId =
  | 'mind-blown'
  | 'emotional-damage'
  | 'stonks'
  | 'wait-what'
  | 'laughing-skull'
  | 'chefs-kiss'
  | 'fire-hype'
  | 'mic-drop';

export interface SubtitleCue {
  id: string;
  startOffset: number; // seconds relative to clip start
  endOffset: number;   // seconds relative to clip start
  text: string;
  highlightWord?: string;
}

export interface TransitionCue {
  id: string;
  atOffset: number; // seconds relative to clip start
  duration: number; // e.g., 0.55s
  type: TransitionType;
  label: string;
}

export interface MemeGifCue {
  id: string;
  gifId: MemeGifId;
  label: string;
  startOffset: number;
  endOffset: number;
  xPercent: number; // 10..90
  yPercent: number; // 10..90
  scale: number;    // 0.6..1.6
  reason?: string;
}

export interface MemeSoundCue {
  id: string;
  soundId: MemeSoundId;
  label: string;
  atOffset: number;
  volume: number; // 0.1..1.0
  reason?: string;
}

export type TargetResolutionId = 'source' | '1080p' | '2k' | '4k';

export interface AIEnhanceSettings {
  enabled: boolean;
  targetResolution: TargetResolutionId;
  sharpness: number; // 0..100
  denoise: number; // 0..100
  hdrToneBoost: number; // 0..100
  aiDiagnosis?: string;
}

export interface VideoClip {
  id: string;
  title: string;
  hook: string;
  viralityScore: number; // 1..100
  aiReason: string;
  startTime: number; // absolute seconds in source video
  endTime: number;   // absolute seconds in source video
  subtitles: SubtitleCue[];
  transitions: TransitionCue[];
  memeGifs: MemeGifCue[];
  memeSounds: MemeSoundCue[];
  subtitleStyle: SubtitleStyleId;
  colorGrade: ColorGradeId;
  framingMode: FramingModeId;
  topBannerText: string;
  showTopBanner: boolean;
  cropOffsetX: number; // -0.5 to 0.5
  zoomLevel: number;   // 1.0 to 1.5
  aiEnhance: AIEnhanceSettings;
}

export interface GenerationConfig {
  clipCount: number;
  aspectRatioId: AspectRatioId;
  minDuration: number;
  maxDuration: number;
  autoSubtitles: boolean;
  autoTransitions: boolean;
  autoMemes: boolean;
  autoEnhance4K: boolean;
  creativeVibe: 'luxury-story' | 'viral-comedy' | 'high-energy' | 'cinematic-podcast';
}

export interface SourceVideoMeta {
  file: File;
  url: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  sizeMB: number;
  isSample?: boolean;
}
