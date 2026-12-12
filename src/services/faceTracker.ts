import { GoogleGenAI, Type } from '@google/genai';
import { DEFAULT_GEMINI_MODEL, generateContentWithRetry } from './geminiService';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Uses browser FaceDetector (if available) or fast upper-frame skin/contrast
 * centroid analysis to locate the main character's face horizontally (-0.5 .. +0.5).
 */
export async function detectMainSubjectLocal(
  videoEl: HTMLVideoElement
): Promise<{ cropOffsetX: number; zoomLevel: number; confidenceLabel: string }> {
  if (!videoEl || videoEl.readyState < 2) {
    return { cropOffsetX: 0, zoomLevel: 1.08, confidenceLabel: 'Centered subject' };
  }

  // 1. Try native FaceDetector API (Chromium)
  const w = window as unknown as {
    FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
      detect: (img: HTMLVideoElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
    };
  };

  if (w.FaceDetector) {
    try {
      const detector = new w.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      const faces = await detector.detect(videoEl);
      if (faces.length > 0) {
        // Pick largest face
        const mainFace = faces.sort(
          (a, b) =>
            b.boundingBox.width * b.boundingBox.height -
            a.boundingBox.width * a.boundingBox.height
        )[0];
        const centerX =
          (mainFace.boundingBox.x + mainFace.boundingBox.width / 2) /
          (videoEl.videoWidth || 1280);
        return {
          cropOffsetX: Number(clamp(centerX - 0.5, -0.5, 0.5).toFixed(2)),
          zoomLevel: 1.12,
          confidenceLabel: 'FaceDetector locked onto main speaker',
        };
      }
    } catch {
      // Fall back to canvas heuristic
    }
  }

  // 2. Fast canvas skin-tone + upper-frame detail centroid heuristic
  const cw = 160;
  const ch = 90;
  const cvs = document.createElement('canvas');
  cvs.width = cw;
  cvs.height = ch;
  const ctx = cvs.getContext('2d');
  if (!ctx) {
    return { cropOffsetX: 0, zoomLevel: 1.08, confidenceLabel: 'Centered subject' };
  }
  ctx.drawImage(videoEl, 0, 0, cw, ch);
  const data = ctx.getImageData(0, 0, cw, ch).data;

  let weightSum = 0;
  let xWeighted = 0;

  // Scan upper-middle band where faces appear (15%..70% height)
  for (let y = Math.floor(ch * 0.15); y < Math.floor(ch * 0.7); y++) {
    for (let x = 0; x < cw; x++) {
      const idx = (y * cw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Skin/warm-subject heuristic
      const isSkinLike = r > 85 && g > 45 && b > 25 && r > g && r > b && r - g > 12;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const weight = (isSkinLike ? 3.5 : 0.2) * (luma > 40 ? 1 : 0.2);

      weightSum += weight;
      xWeighted += x * weight;
    }
  }

  if (weightSum > 0) {
    const normX = xWeighted / weightSum / cw;
    return {
      cropOffsetX: Number(clamp(normX - 0.5, -0.45, 0.45).toFixed(2)),
      zoomLevel: 1.08,
      confidenceLabel: 'Auto-reframed onto main character',
    };
  }

  return { cropOffsetX: 0, zoomLevel: 1.08, confidenceLabel: 'Centered subject' };
}

/**
 * Uses Gemini Vision to locate the main character's face in a 16:9 frame
 * and return exact horizontal cropOffsetX (-0.5..+0.5) for full-screen 9:16 Reels.
 */
export async function autoReframeFaceWithGemini(
  videoEl: HTMLVideoElement | null,
  apiKey: string,
  modelId: string = DEFAULT_GEMINI_MODEL
): Promise<{ cropOffsetX: number; zoomLevel: number; reason: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed || !videoEl || videoEl.readyState < 2) {
    if (videoEl) {
      const local = await detectMainSubjectLocal(videoEl);
      return {
        cropOffsetX: local.cropOffsetX,
        zoomLevel: local.zoomLevel,
        reason: local.confidenceLabel,
      };
    }
    return { cropOffsetX: 0, zoomLevel: 1.08, reason: 'Centered full-bleed framing' };
  }

  const snap = document.createElement('canvas');
  snap.width = Math.min(640, videoEl.videoWidth || 640);
  snap.height = Math.round(
    snap.width * ((videoEl.videoHeight || 360) / (videoEl.videoWidth || 640))
  );
  snap.getContext('2d')!.drawImage(videoEl, 0, 0, snap.width, snap.height);
  const base64Jpeg = snap.toDataURL('image/jpeg', 0.85).split(',')[1];

  const ai = new GoogleGenAI({ apiKey: trimmed });
  try {
    const response = await generateContentWithRetry(ai, trimmed, modelId, {
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: base64Jpeg } },
            {
              text: `Find the main speaking character's face in this 16:9 frame so we can crop it into a full-screen 9:16 Reel with zero black bars. Return faceCenterX (0.0 = far left edge, 0.5 = exact center, 1.0 = far right edge), recommendedZoom (1.0 to 1.35), and a short reason.`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            faceCenterX: { type: Type.NUMBER },
            recommendedZoom: { type: Type.NUMBER },
            reason: { type: Type.STRING },
          },
          required: ['faceCenterX', 'recommendedZoom', 'reason'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      faceCenterX?: number;
      recommendedZoom?: number;
      reason?: string;
    };
    const faceX = clamp(parsed.faceCenterX ?? 0.5, 0.05, 0.95);
    return {
      cropOffsetX: Number(clamp(faceX - 0.5, -0.5, 0.5).toFixed(2)),
      zoomLevel: Number(clamp(parsed.recommendedZoom ?? 1.1, 1.0, 1.35).toFixed(2)),
      reason: parsed.reason || 'Gemini AI locked 9:16 crop onto main character face.',
    };
  } catch {
    const local = await detectMainSubjectLocal(videoEl);
    return {
      cropOffsetX: local.cropOffsetX,
      zoomLevel: local.zoomLevel,
      reason: `${local.confidenceLabel} (Gemini busy fallback)`,
    };
  }
}
