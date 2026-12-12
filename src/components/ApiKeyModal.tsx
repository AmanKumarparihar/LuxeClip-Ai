import React, { useEffect, useState } from 'react';
import { Cpu, KeyRound, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  DEFAULT_GEMINI_MODEL,
  fetchAvailableGeminiModels,
  GeminiModelInfo,
} from '../services/geminiService';

interface ApiKeyModalProps {
  isOpen: boolean;
  currentKey: string;
  currentModel: string;
  availableModels: GeminiModelInfo[];
  onModelsLoaded: (models: GeminiModelInfo[]) => void;
  onSave: (key: string, model: string) => void;
  onClose: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  isOpen,
  currentKey,
  currentModel,
  availableModels,
  onModelsLoaded,
  onSave,
  onClose,
}) => {
  const [value, setValue] = useState(currentKey);
  const [selectedModel, setSelectedModel] = useState(currentModel || DEFAULT_GEMINI_MODEL);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setValue(currentKey);
      setSelectedModel(currentModel || DEFAULT_GEMINI_MODEL);
      setFetchError(null);
    }
  }, [isOpen, currentKey, currentModel]);

  if (!isOpen) return null;

  const handleFetchModels = async () => {
    const trimmed = value.trim();
    if (!trimmed) {
      setFetchError('Enter your Gemini API key first.');
      return;
    }
    setIsLoadingModels(true);
    setFetchError(null);
    try {
      const models = await fetchAvailableGeminiModels(trimmed);
      onModelsLoaded(models);
      if (models.length > 0 && !models.some((m) => m.id === selectedModel)) {
        const preferred =
          models.find((m) => m.id.includes('3.5-flash-lite')) ||
          models.find((m) => m.id.includes('flash')) ||
          models[0];
        setSelectedModel(preferred.id);
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch models.');
    } finally {
      setIsLoadingModels(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="luxe-panel-gold relative w-full max-w-md rounded-2xl p-6">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#9A9589] transition hover:bg-white/5 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#F3D578]">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-2xl font-bold text-[#F5F2EB]">
              Gemini AI Studio Key
            </h3>
            <p className="text-xs text-[#9A9589]">
              Powers multimodal best-moment detection, subtitles &amp; 4K tuning
            </p>
          </div>
        </div>

        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Google AI Studio API Key
        </label>
        <div className="mb-3 flex gap-2">
          <input
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full rounded-xl border border-[#D4AF37]/25 bg-[#08080C] px-3.5 py-2.5 font-mono-code text-sm text-[#F5F2EB] outline-none transition focus:border-[#D4AF37]"
          />
          <button
            type="button"
            onClick={handleFetchModels}
            disabled={isLoadingModels || !value.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-xs font-semibold text-[#F3D578] transition hover:bg-[#D4AF37]/20 disabled:opacity-40"
            title="Fetch models available for this API key"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingModels ? 'animate-spin' : ''}`} />
            Load Models
          </button>
        </div>

        {fetchError && (
          <div className="mb-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
            {fetchError}
          </div>
        )}

        {/* Model Selector */}
        <div className="mb-4">
          <label className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5" />
              AI Model
            </span>
            {availableModels.length > 0 && (
              <span className="font-mono-code text-[10px] text-emerald-300">
                {availableModels.length} models found
              </span>
            )}
          </label>

          {availableModels.length > 0 ? (
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full rounded-xl border border-[#D4AF37]/25 bg-[#08080C] px-3.5 py-2.5 font-mono-code text-xs text-[#F5F2EB] outline-none focus:border-[#D4AF37]"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName} ({m.id})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              placeholder={DEFAULT_GEMINI_MODEL}
              className="w-full rounded-xl border border-[#D4AF37]/25 bg-[#08080C] px-3.5 py-2.5 font-mono-code text-xs text-[#F5F2EB] outline-none focus:border-[#D4AF37]"
            />
          )}
          <p className="mt-1 text-[10px] text-[#9A9589]">
            Click <strong>Load Models</strong> to list every Gemini model enabled on your API key.
          </p>
        </div>

        <div className="mb-5 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-[#9A9589]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Stored locally in your browser. Leave blank to use built-in Studio Demo AI mode anytime.
          </span>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            onClick={() => {
              onSave('', selectedModel);
              onClose();
            }}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-[#9A9589] transition hover:bg-white/5 hover:text-white"
          >
            Use Demo Mode
          </button>
          <button
            onClick={() => {
              onSave(value.trim(), selectedModel.trim() || DEFAULT_GEMINI_MODEL);
              onClose();
            }}
            className="gold-button rounded-xl px-5 py-2 text-xs font-bold uppercase tracking-wider"
          >
            Save &amp; Apply
          </button>
        </div>
      </div>
    </div>
  );
};
