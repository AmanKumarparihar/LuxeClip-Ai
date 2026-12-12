import React, { useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { ApiKeyModal } from './components/ApiKeyModal';
import { YouTubeChannelModal } from './components/YouTubeChannelModal';
import { UploadStage } from './components/UploadStage';
import { EditorWorkspace } from './components/EditorWorkspace';
import {
  AspectRatioId,
  GenerationConfig,
  SourceVideoMeta,
  VideoClip,
} from './types';
import {
  AnalysisProgress,
  analyzeVideoWithGemini,
  DEFAULT_GEMINI_MODEL,
  fetchAvailableGeminiModels,
  GeminiModelInfo,
} from './services/geminiService';
import {
  clearProjectStorage,
  loadClipsState,
  loadSourceVideo,
  saveClipsState,
  saveSourceVideo,
} from './services/projectStorage';
import { generateSampleVideo } from './services/sampleVideoGenerator';
import { acquireWakeLock } from './services/wakeLock';
import { YouTubeChannelProfile } from './services/youtubeUploadService';

const STORAGE_KEY = 'luxeclip_gemini_api_key';
const MODEL_STORAGE_KEY = 'luxeclip_gemini_model';
const YT_CLIENT_ID_KEY = 'luxeclip_yt_oauth_client_id';
const YT_PRIVACY_KEY = 'luxeclip_yt_privacy';

export function App() {
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem(STORAGE_KEY) || '');
  const [selectedModel, setSelectedModel] = useState<string>(
    () => localStorage.getItem(MODEL_STORAGE_KEY) || DEFAULT_GEMINI_MODEL
  );
  const [availableModels, setAvailableModels] = useState<GeminiModelInfo[]>([]);
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);

  const [ytClientId, setYtClientId] = useState<string>(
    () => localStorage.getItem(YT_CLIENT_ID_KEY) || ''
  );
  const [ytPrivacy, setYtPrivacy] = useState<'private' | 'unlisted' | 'public'>(
    () => (localStorage.getItem(YT_PRIVACY_KEY) as 'private' | 'unlisted' | 'public') || 'private'
  );
  const [youtubeChannel, setYoutubeChannel] = useState<YouTubeChannelProfile | null>(null);
  const [isYouTubeModalOpen, setIsYouTubeModalOpen] = useState(false);

  useEffect(() => {
    if (!apiKey) {
      setAvailableModels([]);
      return;
    }
    fetchAvailableGeminiModels(apiKey)
      .then((models) => {
        setAvailableModels(models);
      })
      .catch(() => {});
  }, [apiKey]);

  const [video, setVideo] = useState<SourceVideoMeta | null>(null);
  const [clips, setClips] = useState<VideoClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string>('');

  const [config, setConfig] = useState<GenerationConfig>({
    clipCount: 3,
    aspectRatioId: 'youtube-shorts',
    minDuration: 10,
    maxDuration: 25,
    autoSubtitles: true,
    autoTransitions: true,
    autoMemes: true,
    autoEnhance4K: true,
    creativeVibe: 'luxury-story',
  });

  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // Restore uploaded video, clips, and config from IndexedDB on load/wake
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedVideo, savedState] = await Promise.all([
          loadSourceVideo(),
          loadClipsState(),
        ]);
        if (!active) return;
        if (savedVideo) setVideo(savedVideo);
        if (savedState.config) setConfig(savedState.config);
        if (savedState.clips.length > 0) {
          setClips(savedState.clips);
          setActiveClipId(savedState.activeClipId || savedState.clips[0].id);
        }
      } catch {
        // Ignore storage read errors
      } finally {
        if (active) setIsHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Auto-save clips, activeClipId, and config to IndexedDB
  useEffect(() => {
    if (!isHydrated) return;
    void saveClipsState(clips, activeClipId, config).catch(() => {});
  }, [clips, activeClipId, config, isHydrated]);

  const handleSaveApiKey = (key: string, model: string) => {
    setApiKey(key);
    setSelectedModel(model);
    if (key) {
      localStorage.setItem(STORAGE_KEY, key);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    localStorage.setItem(MODEL_STORAGE_KEY, model);
  };

  const handleSelectModel = (model: string) => {
    setSelectedModel(model);
    localStorage.setItem(MODEL_STORAGE_KEY, model);
  };

  const handleVideoSelected = (file: File) => {
    setError(null);
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      const meta: SourceVideoMeta = {
        file,
        url,
        name: file.name,
        duration: probe.duration || 30,
        width: probe.videoWidth || 1280,
        height: probe.videoHeight || 720,
        sizeMB: Number((file.size / (1024 * 1024)).toFixed(2)),
      };
      setVideo(meta);
      void saveSourceVideo(meta).catch(() => {});
    };
    probe.onerror = () => {
      setError('Could not read video metadata. Please try an MP4, MOV, or WebM file.');
    };
  };

  const handleLoadSample = async () => {
    setError(null);
    setIsLoadingSample(true);
    try {
      const sample = await generateSampleVideo();
      setVideo(sample);
      void saveSourceVideo(sample).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate sample video.');
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleAnalyze = async () => {
    if (!video) return;
    setError(null);
    setIsAnalyzing(true);
    setProgress({ stage: 'uploading', message: 'Initializing Gemini AI Director...', percent: 8 });
    const releaseWakeLock = await acquireWakeLock();
    try {
      const result = await analyzeVideoWithGemini(
        video,
        config,
        apiKey,
        setProgress,
        selectedModel
      );
      if (result.length === 0) {
        throw new Error('No clips were returned. Try adjusting your duration range.');
      }
      setClips(result);
      setActiveClipId(result[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      releaseWakeLock();
      setIsAnalyzing(false);
    }
  };

  const handleUpdateClip = (updated: VideoClip) => {
    setClips((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleChangeAspectRatio = (aspectRatioId: AspectRatioId) => {
    setConfig((prev) => ({ ...prev, aspectRatioId }));
  };

  const inEditor = Boolean(video && clips.length > 0);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(212,175,55,0.08),_transparent_55%),#08080C] text-[#F5F2EB]">
      <Navbar
        hasApiKey={Boolean(apiKey)}
        selectedModel={selectedModel}
        availableModels={availableModels}
        onSelectModel={handleSelectModel}
        onOpenApiKey={() => setIsKeyModalOpen(true)}
        youtubeChannel={youtubeChannel}
        onOpenYouTubeConnect={() => setIsYouTubeModalOpen(true)}
        inEditor={inEditor}
        onBackToStudio={() => {
          setClips([]);
          void clearProjectStorage().catch(() => {});
          setVideo(null);
        }}
        videoName={video?.name}
      />

      {!inEditor ? (
        <UploadStage
          video={video}
          config={config}
          onConfigChange={setConfig}
          onVideoSelected={handleVideoSelected}
          onLoadSample={handleLoadSample}
          onAnalyze={handleAnalyze}
          isAnalyzing={isAnalyzing}
          isLoadingSample={isLoadingSample}
          progress={progress}
          error={error}
        />
      ) : (
        video && (
          <EditorWorkspace
            video={video}
            clips={clips}
            activeClipId={activeClipId}
            aspectRatioId={config.aspectRatioId}
            apiKey={apiKey}
            selectedModel={selectedModel}
            youtubeChannel={youtubeChannel}
            ytPrivacy={ytPrivacy}
            onOpenYouTubeConnect={() => setIsYouTubeModalOpen(true)}
            onSelectClip={setActiveClipId}
            onUpdateClip={handleUpdateClip}
            onChangeAspectRatio={handleChangeAspectRatio}
          />
        )
      )}

      <ApiKeyModal
        isOpen={isKeyModalOpen}
        currentKey={apiKey}
        currentModel={selectedModel}
        availableModels={availableModels}
        onModelsLoaded={setAvailableModels}
        onSave={handleSaveApiKey}
        onClose={() => setIsKeyModalOpen(false)}
      />

      <YouTubeChannelModal
        isOpen={isYouTubeModalOpen}
        clientId={ytClientId}
        channel={youtubeChannel}
        defaultPrivacy={ytPrivacy}
        onSaveClientId={(id) => {
          setYtClientId(id);
          localStorage.setItem(YT_CLIENT_ID_KEY, id);
        }}
        onChangePrivacy={(p) => {
          setYtPrivacy(p);
          localStorage.setItem(YT_PRIVACY_KEY, p);
        }}
        onConnected={(profile) => setYoutubeChannel(profile)}
        onDisconnect={() => setYoutubeChannel(null)}
        onClose={() => setIsYouTubeModalOpen(false)}
      />
    </div>
  );
}

export default App;
