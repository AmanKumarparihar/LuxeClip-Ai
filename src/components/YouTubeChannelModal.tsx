import React, { useState } from 'react';
import { CheckCircle2, LogOut, ShieldCheck, X, Youtube } from 'lucide-react';
import {
  connectYouTubeChannel,
  YouTubeChannelProfile,
} from '../services/youtubeUploadService';

interface YouTubeChannelModalProps {
  isOpen: boolean;
  clientId: string;
  channel: YouTubeChannelProfile | null;
  defaultPrivacy: 'private' | 'unlisted' | 'public';
  onSaveClientId: (id: string) => void;
  onChangePrivacy: (privacy: 'private' | 'unlisted' | 'public') => void;
  onConnected: (channel: YouTubeChannelProfile) => void;
  onDisconnect: () => void;
  onClose: () => void;
}

export const YouTubeChannelModal: React.FC<YouTubeChannelModalProps> = ({
  isOpen,
  clientId,
  channel,
  defaultPrivacy,
  onSaveClientId,
  onChangePrivacy,
  onConnected,
  onDisconnect,
  onClose,
}) => {
  const [inputClientId, setInputClientId] = useState(clientId);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleConnect = async () => {
    setError(null);
    setIsConnecting(true);
    try {
      onSaveClientId(inputClientId.trim());
      const profile = await connectYouTubeChannel(inputClientId);
      onConnected(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect YouTube channel.');
    } finally {
      setIsConnecting(false);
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
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
            <Youtube className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-2xl font-bold text-[#F5F2EB]">
              YouTube Channel Studio
            </h3>
            <p className="text-xs text-[#9A9589]">
              Authorize your channel for 1-click Shorts &amp; Video uploads
            </p>
          </div>
        </div>

        {channel && (
          <div className="mb-4 flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
            <div className="flex items-center gap-3">
              {channel.thumbnailUrl && (
                <img
                  src={channel.thumbnailUrl}
                  alt={channel.title}
                  className="h-10 w-10 rounded-full border border-emerald-400/50"
                />
              )}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#F5F2EB]">
                  {channel.title}
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <div className="text-[11px] text-emerald-200/80">
                  {channel.subscriberCount
                    ? `${Number(channel.subscriberCount).toLocaleString()} subscribers`
                    : 'Connected & ready to upload'}
                </div>
              </div>
            </div>
            <button
              onClick={onDisconnect}
              className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px] font-semibold text-[#9A9589] hover:text-red-300"
            >
              <LogOut className="h-3 w-3" />
              Disconnect
            </button>
          </div>
        )}

        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Google OAuth 2.0 Client ID
        </label>
        <input
          type="text"
          value={inputClientId}
          onChange={(e) => setInputClientId(e.target.value)}
          placeholder="1234567890-abc...apps.googleusercontent.com"
          className="mb-3 w-full rounded-xl border border-[#D4AF37]/25 bg-[#08080C] px-3.5 py-2.5 font-mono-code text-xs text-[#F5F2EB] outline-none transition focus:border-[#D4AF37]"
        />

        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Default Upload Privacy
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['private', 'unlisted', 'public'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onChangePrivacy(p)}
                className={`rounded-xl border py-2 text-xs font-bold capitalize transition ${
                  defaultPrivacy === p
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8E7A6]'
                    : 'border-white/10 bg-[#0B0C11] text-[#9A9589]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
            {error}
          </div>
        )}

        <div className="mb-5 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-relaxed text-[#9A9589]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Enable <strong>YouTube Data API v3</strong> in Google Cloud Console and add{' '}
            <code className="text-[#F8E7A6]">{window.location.origin}</code> to Authorized JavaScript origins.
          </span>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-[#9A9589] transition hover:bg-white/5 hover:text-white"
          >
            Close
          </button>
          <button
            onClick={handleConnect}
            disabled={isConnecting || !inputClientId.trim()}
            className="gold-button flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-45"
          >
            <Youtube className="h-3.5 w-3.5" />
            {isConnecting
              ? 'Authorizing...'
              : channel
                ? 'Reconnect Channel'
                : 'Connect YouTube Channel'}
          </button>
        </div>
      </div>
    </div>
  );
};
