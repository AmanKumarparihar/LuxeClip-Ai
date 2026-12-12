export interface YouTubeChannelProfile {
  id: string;
  title: string;
  thumbnailUrl?: string;
  subscriberCount?: string;
  accessToken: string;
  expiresAt: number;
}

let gisPromise: Promise<void> | null = null;

function loadGoogleIdentityServices(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const w = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
  if (w.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;

  gisPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services.'));
    document.head.appendChild(script);
  });

  return gisPromise;
}

export async function connectYouTubeChannel(
  clientId: string
): Promise<YouTubeChannelProfile> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Please enter your Google OAuth Client ID first.');
  }

  await loadGoogleIdentityServices();

  const accessToken = await new Promise<string>((resolve, reject) => {
    const w = window as unknown as {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: (cfg: {
              client_id: string;
              scope: string;
              callback: (resp: { access_token?: string; error?: string; error_description?: string }) => void;
            }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
          };
        };
      };
    };

    const tokenClient = w.google.accounts.oauth2.initTokenClient({
      client_id: trimmedId,
      scope:
        'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description || resp.error || 'Google OAuth authorization was cancelled.'
            )
          );
          return;
        }
        resolve(resp.access_token);
      },
    });

    tokenClient.requestAccessToken({ prompt: 'consent' });
  });

  const chRes = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!chRes.ok) {
    const txt = await chRes.text();
    throw new Error(`Connected Google account, but failed to load YouTube channel: ${txt}`);
  }

  const chData = (await chRes.json()) as {
    items?: Array<{
      id: string;
      snippet?: { title?: string; thumbnails?: { default?: { url?: string } } };
      statistics?: { subscriberCount?: string };
    }>;
  };

  const ch = chData.items?.[0];
  if (!ch) {
    throw new Error('No YouTube channel found on this Google account.');
  }

  return {
    id: ch.id,
    title: ch.snippet?.title || 'My YouTube Channel',
    thumbnailUrl: ch.snippet?.thumbnails?.default?.url,
    subscriberCount: ch.statistics?.subscriberCount,
    accessToken,
    expiresAt: Date.now() + 55 * 60 * 1000,
  };
}

export interface YouTubeUploadOptions {
  title: string;
  description: string;
  privacyStatus: 'private' | 'unlisted' | 'public';
  tags?: string[];
}

export async function uploadVideoToYouTube(
  blob: Blob,
  accessToken: string,
  options: YouTubeUploadOptions,
  onProgress: (pct: number) => void
): Promise<{ videoId: string; watchUrl: string; studioUrl: string }> {
  onProgress(2);

  const metadata = {
    snippet: {
      title: options.title.slice(0, 100),
      description: options.description.slice(0, 4900),
      tags: options.tags ?? ['Shorts', 'LuxeClipAI'],
      categoryId: '22',
    },
    status: {
      privacyStatus: options.privacyStatus,
      selfDeclaredMadeForKids: false,
    },
  };

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(blob.size),
        'X-Upload-Content-Type': blob.type || 'video/webm',
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`YouTube upload init failed (${initRes.status}): ${errText}`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('YouTube did not return a resumable upload URL.');
  }

  const videoId = await new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', blob.type || 'video/webm');

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.min(99, Math.max(5, Math.round((e.loaded / e.total) * 100))));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText) as { id?: string };
          if (json.id) {
            onProgress(100);
            resolve(json.id);
          } else {
            reject(new Error('Upload succeeded but no video ID was returned.'));
          }
        } catch {
          reject(new Error('Failed to parse YouTube upload response.'));
        }
      } else {
        reject(new Error(`YouTube upload failed (${xhr.status}): ${xhr.responseText}`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during YouTube upload.'));
    xhr.send(blob);
  });

  return {
    videoId,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
  };
}
