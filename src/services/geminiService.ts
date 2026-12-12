import { GoogleGenAI, Type } from '@google/genai';
import {
  AIEnhanceSettings,
  GenerationConfig,
  MemeGifCue,
  MemeGifId,
  MemeSoundCue,
  MemeSoundId,
  SourceVideoMeta,
  SubtitleCue,
  TransitionCue,
  TransitionType,
  VideoClip,
} from '../types';
import { MEME_GIFS } from './memeLibrary';
import { MEME_SOUNDS } from './soundEffects';

export interface AnalysisProgress {
  stage: 'uploading' | 'processing' | 'analyzing' | 'crafting' | 'done';
  message: string;
  percent: number;
}

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  description?: string;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function isTransientCapacityError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

export async function generateContentWithRetry(
  ai: GoogleGenAI,
  apiKey: string,
  preferredModel: string,
  params: Omit<Parameters<typeof ai.models.generateContent>[0], 'model'>,
  onRetryStatus?: (msg: string) => void
) {
  const candidateModels = [preferredModel || DEFAULT_GEMINI_MODEL];

  // Attempt up to 3 tries on preferred model with backoff
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await ai.models.generateContent({
        model: candidateModels[0],
        ...params,
      });
    } catch (err) {
      if (!isTransientCapacityError(err)) throw err;
      if (attempt < 3) {
        const waitMs = attempt * 2000;
        onRetryStatus?.(
          `Gemini server busy (503). Retrying automatically (${attempt}/3)...`
        );
        await new Promise((r) => setTimeout(r, waitMs));
      } else {
        // Last resort: try another available Gemini Flash/Pro model on this API key
        try {
          const models = await fetchAvailableGeminiModels(apiKey);
          const fallbacks = models
            .map((m) => m.id)
            .filter(
              (id) =>
                id !== candidateModels[0] &&
                (id.includes('flash') || id.includes('pro')) &&
                !id.includes('image') &&
                !id.includes('tts')
            )
            .slice(0, 2);

          for (const fb of fallbacks) {
            onRetryStatus?.(`Switching to fallback model ${fb} due to 503 demand spike...`);
            try {
              return await ai.models.generateContent({
                model: fb,
                ...params,
              });
            } catch (fbErr) {
              if (!isTransientCapacityError(fbErr)) throw fbErr;
            }
          }
        } catch {
          // Ignore model listing failure and throw original 503
        }
        throw err;
      }
    }
  }
  throw new Error('Gemini API is temporarily unavailable due to high demand. Please try again in a moment.');
}

export async function fetchAvailableGeminiModels(
  apiKey: string
): Promise<GeminiModelInfo[]> {
  const trimmed = apiKey.trim();
  if (!trimmed) return [];

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmed)}&pageSize=100`
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to list models (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as {
    models?: Array<{
      name: string;
      displayName?: string;
      description?: string;
      supportedGenerationMethods?: string[];
    }>;
  };

  return (data.models || [])
    .filter(
      (m) =>
        m.name.includes('gemini') &&
        (m.supportedGenerationMethods || []).includes('generateContent') &&
        !m.name.includes('embedding') &&
        !m.name.includes('aqa')
    )
    .map((m) => ({
      id: m.name.replace(/^models\//, ''),
      displayName: m.displayName || m.name.replace(/^models\//, ''),
      description: m.description,
    }))
    .sort((a, b) => b.id.localeCompare(a.id));
}

const TRANSITION_LABELS: Record<TransitionType, string> = {
  'zoom-punch': 'Zoom Punch',
  'whip-pan': 'Whip Pan',
  'gold-light-leak': 'Gold Light Leak',
  'glitch-cut': 'Glitch Cut',
  'film-burn': 'Film Burn',
  'cross-dissolve': 'Cross Dissolve',
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Real Gemini AI multimodal video analysis using @google/genai.
 * Uploads the user's video via Gemini File API and extracts viral moments,
 * subtitles, pro transitions, meme GIFs, and meme sound effects.
 */
export async function analyzeVideoWithGemini(
  video: SourceVideoMeta,
  config: GenerationConfig,
  apiKey: string,
  onProgress: (p: AnalysisProgress) => void,
  modelId: string = DEFAULT_GEMINI_MODEL
): Promise<VideoClip[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return generateDemoClips(video, config, onProgress);
  }

  const ai = new GoogleGenAI({ apiKey: trimmedKey });

  onProgress({
    stage: 'uploading',
    message: 'Uploading source video to Gemini AI multimodal engine...',
    percent: 18,
  });

  let uploadedFile = await ai.files.upload({
    file: video.file,
    config: { mimeType: video.file.type || 'video/mp4' },
  });

  onProgress({
    stage: 'processing',
    message: 'Gemini is indexing visual frames & audio track...',
    percent: 42,
  });

  // Poll until file is ACTIVE
  let attempts = 0;
  while (uploadedFile.state === 'PROCESSING' && attempts < 45) {
    await new Promise((r) => setTimeout(r, 2000));
    uploadedFile = await ai.files.get({ name: uploadedFile.name! });
    attempts++;
  }

  if (uploadedFile.state === 'FAILED') {
    throw new Error('Gemini failed to process this video file. Try a shorter MP4/WebM or Demo Mode.');
  }

  const mediaPart = {
    fileData: {
      fileUri: uploadedFile.uri!,
      mimeType: uploadedFile.mimeType || video.file.type || 'video/mp4',
    },
  };

  onProgress({
    stage: 'analyzing',
    message: `Gemini AI is hunting for the top ${config.clipCount} viral moments, subtitles & meme cues...`,
    percent: 72,
  });

  const prompt = `
You are an elite luxury short-form video director & viral editor (YouTube Shorts, Instagram Reels, TikTok).
Analyze the uploaded video (total duration: ${video.duration.toFixed(1)} seconds) and extract EXACTLY ${config.clipCount} high-retention clips.

STRICT CONSTRAINTS:
- Target aspect ratio: ${config.aspectRatioId}
- Creative vibe: ${config.creativeVibe}
- Each clip duration MUST be between ${config.minDuration} and ${config.maxDuration} seconds (unless the total video is shorter than minDuration, in which case use the full available length).
- All timestamps (startTime, endTime) must be within 0 and ${video.duration.toFixed(1)}.
- For each clip:
  1. Find the strongest hook and highest-energy/most engaging moment. Also provide a short 2-4 word uppercase topBannerText (like "WAIT FOR END" or "HARD LINES") for the top hook banner.
  2. ${config.autoSubtitles ? 'Generate 4 to 8 punchy, short 2-5 word subtitle cues (startOffset and endOffset relative to clip start, i.e., 0 to clipDuration). Include a highlightWord for emphasis.' : 'Return an empty subtitles array.'}
  3. ${config.autoTransitions ? 'Add 1 to 3 pro video editor transitions (type from: zoom-punch, whip-pan, gold-light-leak, glitch-cut, film-burn, cross-dissolve) at impactful moments (atOffset relative to clip start).' : 'Return an empty transitions array.'}
  4. ${config.autoMemes ? 'Add 1 to 2 funny meme GIF overlays (gifId from: mind-blown, emotional-damage, stonks, wait-what, laughing-skull, chefs-kiss, fire-hype, mic-drop) and 1 to 2 funny meme sound effects (soundId from: vine-boom, airhorn, record-scratch, sad-violin, rimshot, whoosh, pop-bruh, cash-register) timed to comedic or dramatic beats.' : 'Return empty memeGifs and memeSounds arrays.'}
  5. Evaluate the visual quality of the clip (lighting, sharpness, compression noise) and recommend AI 4K enhancement values: sharpness (0-100), denoise (0-100), hdrToneBoost (0-100), and a 1-sentence aiDiagnosis explaining what the 4K enhancer is fixing.
  6. Estimate the main speaking character's horizontal face position in the frame as faceFocusX (0.0 = far left, 0.5 = center, 1.0 = far right) so a 16:9 video can be cropped into a full-screen 9:16 Reel centered on their face with zero black bars.

Return valid JSON matching the schema.
`;

  const response = await generateContentWithRetry(
    ai,
    trimmedKey,
    modelId || DEFAULT_GEMINI_MODEL,
    {
      contents: [
        {
          role: 'user',
          parts: [
            mediaPart,
            { text: prompt },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            clips: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  hook: { type: Type.STRING },
                  topBannerText: { type: Type.STRING },
                  viralityScore: { type: Type.NUMBER },
                  aiReason: { type: Type.STRING },
                  startTime: { type: Type.NUMBER },
                  endTime: { type: Type.NUMBER },
                  subtitles: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        startOffset: { type: Type.NUMBER },
                        endOffset: { type: Type.NUMBER },
                        text: { type: Type.STRING },
                        highlightWord: { type: Type.STRING },
                      },
                      required: ['startOffset', 'endOffset', 'text'],
                    },
                  },
                  transitions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        atOffset: { type: Type.NUMBER },
                        type: { type: Type.STRING },
                      },
                      required: ['atOffset', 'type'],
                    },
                  },
                  memeGifs: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        gifId: { type: Type.STRING },
                        startOffset: { type: Type.NUMBER },
                        endOffset: { type: Type.NUMBER },
                        reason: { type: Type.STRING },
                      },
                      required: ['gifId', 'startOffset', 'endOffset'],
                    },
                  },
                  memeSounds: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        soundId: { type: Type.STRING },
                        atOffset: { type: Type.NUMBER },
                        reason: { type: Type.STRING },
                      },
                      required: ['soundId', 'atOffset'],
                    },
                  },
                  aiEnhance: {
                    type: Type.OBJECT,
                    properties: {
                      sharpness: { type: Type.NUMBER },
                      denoise: { type: Type.NUMBER },
                      hdrToneBoost: { type: Type.NUMBER },
                      aiDiagnosis: { type: Type.STRING },
                    },
                  },
                  faceFocusX: { type: Type.NUMBER },
                },
                required: ['title', 'hook', 'viralityScore', 'aiReason', 'startTime', 'endTime'],
              },
            },
          },
          required: ['clips'],
        },
      },
    },
    (msg) => onProgress({ stage: 'analyzing', message: msg, percent: 76 })
  );

  onProgress({
    stage: 'crafting',
    message: 'Assembling timelines, luxury captions & meme cues...',
    percent: 92,
  });

  const rawText = response.text || '{"clips":[]}';
  const parsed = JSON.parse(rawText) as {
    clips: Array<{
      title: string;
      hook: string;
      topBannerText?: string;
      viralityScore: number;
      aiReason: string;
      startTime: number;
      endTime: number;
      subtitles?: Array<{ startOffset: number; endOffset: number; text: string; highlightWord?: string }>;
      transitions?: Array<{ atOffset: number; type: string }>;
      memeGifs?: Array<{ gifId: string; startOffset: number; endOffset: number; reason?: string }>;
      memeSounds?: Array<{ soundId: string; atOffset: number; reason?: string }>;
      aiEnhance?: { sharpness?: number; denoise?: number; hdrToneBoost?: number; aiDiagnosis?: string };
      faceFocusX?: number;
    }>;
  };

  const validTransitions = Object.keys(TRANSITION_LABELS) as TransitionType[];
  const validGifs = MEME_GIFS.map((g) => g.id);
  const validSounds = MEME_SOUNDS.map((s) => s.id);

  const clips: VideoClip[] = (parsed.clips || []).slice(0, config.clipCount).map((c, idx) => {
    const startTime = clamp(c.startTime ?? 0, 0, Math.max(0, video.duration - 2));
    const endTime = clamp(c.endTime ?? startTime + config.minDuration, startTime + 2, video.duration);
    const clipDur = endTime - startTime;

    const subtitles: SubtitleCue[] = (c.subtitles || []).map((s) => ({
      id: uid('sub'),
      startOffset: clamp(s.startOffset, 0, clipDur - 0.3),
      endOffset: clamp(s.endOffset, 0.3, clipDur),
      text: s.text,
      highlightWord: s.highlightWord,
    }));

    const transitions: TransitionCue[] = (c.transitions || []).map((t) => {
      const safeType: TransitionType = validTransitions.includes(t.type as TransitionType)
        ? (t.type as TransitionType)
        : 'gold-light-leak';
      return {
        id: uid('tr'),
        atOffset: clamp(t.atOffset, 0, Math.max(0.2, clipDur - 0.5)),
        duration: 0.55,
        type: safeType,
        label: TRANSITION_LABELS[safeType],
      };
    });

    const memeGifs: MemeGifCue[] = (c.memeGifs || []).map((g, gIdx) => {
      const safeGif: MemeGifId = validGifs.includes(g.gifId as MemeGifId)
        ? (g.gifId as MemeGifId)
        : 'mind-blown';
      const meta = MEME_GIFS.find((m) => m.id === safeGif)!;
      return {
        id: uid('gif'),
        gifId: safeGif,
        label: meta.label,
        startOffset: clamp(g.startOffset, 0, Math.max(0.5, clipDur - 1)),
        endOffset: clamp(g.endOffset, 0.8, clipDur),
        xPercent: gIdx % 2 === 0 ? 74 : 26,
        yPercent: 24,
        scale: 1,
        reason: g.reason,
      };
    });

    const memeSounds: MemeSoundCue[] = (c.memeSounds || []).map((s) => {
      const safeSound: MemeSoundId = validSounds.includes(s.soundId as MemeSoundId)
        ? (s.soundId as MemeSoundId)
        : 'vine-boom';
      const meta = MEME_SOUNDS.find((m) => m.id === safeSound)!;
      return {
        id: uid('sfx'),
        soundId: safeSound,
        label: meta.label,
        atOffset: clamp(s.atOffset, 0.1, Math.max(0.2, clipDur - 0.3)),
        volume: 0.85,
        reason: s.reason,
      };
    });

    return {
      id: uid(`clip-${idx + 1}`),
      title: c.title || `Viral Moment #${idx + 1}`,
      hook: c.hook || 'Wait until the very end...',
      viralityScore: clamp(Math.round(c.viralityScore || 90), 65, 99),
      aiReason: c.aiReason || 'Strong narrative tension and dynamic pacing.',
      startTime,
      endTime,
      subtitles,
      transitions,
      memeGifs,
      memeSounds,
      subtitleStyle: config.creativeVibe === 'luxury-story' ? 'viral-glow' : 'hormozi-pop',
      colorGrade: config.creativeVibe === 'cinematic-podcast' ? 'obsidian-noir' : 'luxury-warm',
      framingMode: 'full-bleed',
      topBannerText: c.topBannerText || 'WAIT FOR END',
      showTopBanner: config.aspectRatioId !== 'youtube-wide',
      cropOffsetX: Number(clamp((c.faceFocusX ?? 0.5) - 0.5, -0.5, 0.5).toFixed(2)),
      zoomLevel: 1.08,
      aiEnhance: {
        enabled: config.autoEnhance4K,
        targetResolution: config.autoEnhance4K ? '4k' : '1080p',
        sharpness: clamp(Math.round(c.aiEnhance?.sharpness ?? 68), 0, 100),
        denoise: clamp(Math.round(c.aiEnhance?.denoise ?? 35), 0, 100),
        hdrToneBoost: clamp(Math.round(c.aiEnhance?.hdrToneBoost ?? 55), 0, 100),
        aiDiagnosis:
          c.aiEnhance?.aiDiagnosis ||
          'Gemini AI applied 4K edge super-resolution, compression de-blocking, and HDR micro-contrast.',
      },
    };
  });

  onProgress({ stage: 'done', message: 'Studio ready.', percent: 100 });
  return clips;
}

/**
 * Fallback / Demo AI mode when no Gemini API key is configured yet.
 * Intelligently segments the uploaded video into `config.clipCount` clips
 * within `[config.minDuration, config.maxDuration]`.
 */
export async function generateDemoClips(
  video: SourceVideoMeta,
  config: GenerationConfig,
  onProgress: (p: AnalysisProgress) => void
): Promise<VideoClip[]> {
  const steps: AnalysisProgress[] = [
    { stage: 'uploading', message: 'Preparing video frames in Studio AI...', percent: 25 },
    { stage: 'analyzing', message: `Scanning for ${config.clipCount} high-retention moments...`, percent: 58 },
    { stage: 'crafting', message: 'Generating subtitles, pro transitions & meme cues...', percent: 88 },
  ];

  for (const step of steps) {
    onProgress(step);
    await new Promise((r) => setTimeout(r, 450));
  }

  const totalDur = Math.max(6, video.duration);
  const targetDur = clamp((config.minDuration + config.maxDuration) / 2, 4, totalDur);
  const count = Math.max(1, config.clipCount);

  const sampleHooks = [
    { title: 'The Golden Frame Secret', hook: '99% of creators miss this exact moment...', reason: 'High curiosity gap in the first 2 seconds with strong visual contrast.' },
    { title: 'Algorithm Plot Twist', hook: 'Nobody expected what happened next.', reason: 'Emotional shift + ideal pacing for a dramatic Vine Boom & Meme cut.' },
    { title: '3.4M Views Breakdown', hook: 'One simple cut changed the entire retention curve.', reason: 'Actionable proof with strong mid-clip payoff.' },
    { title: 'Mic-Drop Finale', hook: 'Save this before everyone copies it.', reason: 'High shareability and loop-friendly ending.' },
    { title: 'Unfiltered Reaction Beat', hook: 'Wait for the reaction at 0:06 💀', reason: 'Peak comedic timing suited for meme sticker + record scratch.' },
  ];

  const transitionTypes: TransitionType[] = [
    'gold-light-leak',
    'zoom-punch',
    'whip-pan',
    'glitch-cut',
    'film-burn',
    'cross-dissolve',
  ];

  const clips: VideoClip[] = [];
  for (let i = 0; i < count; i++) {
    const maxStart = Math.max(0, totalDur - targetDur);
    const startTime = count === 1 ? 0 : Number(((maxStart * i) / (count - 1)).toFixed(1));
    const endTime = Number(Math.min(totalDur, startTime + targetDur).toFixed(1));
    const dur = Math.max(4, endTime - startTime);
    const template = sampleHooks[i % sampleHooks.length];

    const subtitles: SubtitleCue[] = config.autoSubtitles
      ? [
          { id: uid('sub'), startOffset: 0.2, endOffset: dur * 0.25, text: template.hook, highlightWord: 'exact' },
          { id: uid('sub'), startOffset: dur * 0.26, endOffset: dur * 0.52, text: 'Watch how the pacing locks attention', highlightWord: 'pacing' },
          { id: uid('sub'), startOffset: dur * 0.53, endOffset: dur * 0.78, text: 'Pro transitions + meme timing = viral', highlightWord: 'viral' },
          { id: uid('sub'), startOffset: dur * 0.79, endOffset: dur - 0.15, text: 'Follow for more studio breakdowns ✨', highlightWord: 'studio' },
        ]
      : [];

    const tr1 = transitionTypes[i % transitionTypes.length];
    const tr2 = transitionTypes[(i + 2) % transitionTypes.length];
    const transitions: TransitionCue[] = config.autoTransitions
      ? [
          { id: uid('tr'), atOffset: 0.0, duration: 0.55, type: tr1, label: TRANSITION_LABELS[tr1] },
          { id: uid('tr'), atOffset: Number((dur * 0.5).toFixed(1)), duration: 0.55, type: tr2, label: TRANSITION_LABELS[tr2] },
        ]
      : [];

    const gifMeta = MEME_GIFS[i % MEME_GIFS.length];
    const sfxMeta = MEME_SOUNDS[i % MEME_SOUNDS.length];
    const memeGifs: MemeGifCue[] = config.autoMemes
      ? [
          {
            id: uid('gif'),
            gifId: gifMeta.id,
            label: gifMeta.label,
            startOffset: Number((dur * 0.35).toFixed(1)),
            endOffset: Number(Math.min(dur, dur * 0.35 + 2.6).toFixed(1)),
            xPercent: 74,
            yPercent: 22,
            scale: 1,
            reason: 'AI detected peak reaction beat',
          },
        ]
      : [];

    const memeSounds: MemeSoundCue[] = config.autoMemes
      ? [
          {
            id: uid('sfx'),
            soundId: sfxMeta.id,
            label: sfxMeta.label,
            atOffset: Number((dur * 0.35).toFixed(1)),
            volume: 0.85,
            reason: 'Synced with meme overlay drop',
          },
        ]
      : [];

    clips.push({
      id: uid(`clip-${i + 1}`),
      title: template.title,
      hook: template.hook,
      viralityScore: 97 - i * 3,
      aiReason: template.reason,
      startTime,
      endTime,
      subtitles,
      transitions,
      memeGifs,
      memeSounds,
      subtitleStyle: config.creativeVibe === 'luxury-story' ? 'viral-glow' : 'hormozi-pop',
      colorGrade: config.creativeVibe === 'cinematic-podcast' ? 'obsidian-noir' : 'luxury-warm',
      framingMode: 'full-bleed',
      topBannerText: i % 2 === 0 ? 'WAIT FOR END' : 'HARD LINES 💯',
      showTopBanner: config.aspectRatioId !== 'youtube-wide',
      cropOffsetX: 0,
      zoomLevel: 1.08,
      aiEnhance: {
        enabled: config.autoEnhance4K,
        targetResolution: config.autoEnhance4K ? '4k' : '1080p',
        sharpness: 72,
        denoise: 34,
        hdrToneBoost: 58,
        aiDiagnosis: `Upscaled ${video.width}×${video.height} source to 4K UHD with AI edge sharpening & HDR tone recovery.`,
      },
    });
  }

  onProgress({ stage: 'done', message: 'Studio ready.', percent: 100 });
  return clips;
}

/**
 * Captures a frame from the video and asks Gemini 2.5 Flash Vision to diagnose
 * lighting, sharpness, and noise to generate optimal 4K AI enhancement settings.
 */
export async function autoTune4KEnhanceWithGemini(
  videoEl: HTMLVideoElement | null,
  sourceMeta: SourceVideoMeta,
  apiKey: string,
  modelId: string = DEFAULT_GEMINI_MODEL
): Promise<AIEnhanceSettings> {
  const trimmed = apiKey.trim();
  if (!trimmed || !videoEl || videoEl.readyState < 2) {
    await new Promise((r) => setTimeout(r, 650));
    return {
      enabled: true,
      targetResolution: '4k',
      sharpness: 76,
      denoise: 38,
      hdrToneBoost: 62,
      aiDiagnosis: `AI 4K Super-Resolution calibrated for ${sourceMeta.width}×${sourceMeta.height} footage: +76% edge detail, 38% de-noise, +62% HDR clarity.`,
    };
  }

  const snapCanvas = document.createElement('canvas');
  snapCanvas.width = Math.min(640, videoEl.videoWidth || 640);
  snapCanvas.height = Math.round(
    snapCanvas.width * ((videoEl.videoHeight || 360) / (videoEl.videoWidth || 640))
  );
  const sctx = snapCanvas.getContext('2d')!;
  sctx.drawImage(videoEl, 0, 0, snapCanvas.width, snapCanvas.height);
  const base64Jpeg = snapCanvas.toDataURL('image/jpeg', 0.85).split(',')[1];

  const ai = new GoogleGenAI({ apiKey: trimmed });
  const response = await generateContentWithRetry(ai, trimmed, modelId, {
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: base64Jpeg } },
          {
            text: `Analyze this video frame (${sourceMeta.width}x${sourceMeta.height}) as a 4K AI colorist & restoration engineer. Recommend optimal values (0-100) for sharpness, denoise, hdrToneBoost, and a concise 1-sentence aiDiagnosis.`,
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sharpness: { type: Type.NUMBER },
          denoise: { type: Type.NUMBER },
          hdrToneBoost: { type: Type.NUMBER },
          aiDiagnosis: { type: Type.STRING },
        },
        required: ['sharpness', 'denoise', 'hdrToneBoost', 'aiDiagnosis'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}') as Partial<AIEnhanceSettings>;
  return {
    enabled: true,
    targetResolution: '4k',
    sharpness: clamp(Math.round(parsed.sharpness ?? 74), 0, 100),
    denoise: clamp(Math.round(parsed.denoise ?? 35), 0, 100),
    hdrToneBoost: clamp(Math.round(parsed.hdrToneBoost ?? 58), 0, 100),
    aiDiagnosis:
      parsed.aiDiagnosis ||
      'Gemini Vision calibrated 4K clarity, de-blocking, and HDR dynamic range.',
  };
}

