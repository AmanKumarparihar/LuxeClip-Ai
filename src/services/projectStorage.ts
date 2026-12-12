import { GenerationConfig, SourceVideoMeta, VideoClip } from '../types';

const DB_NAME = 'luxeclip_atelier_db';
const DB_VERSION = 1;
const STORE_PROJECT = 'project';
const STORE_EXPORTS = 'exports';

export interface StoredExportItem {
  id: string;
  clipId: string;
  title: string;
  blob: Blob;
  filename: string;
  sizeMB: number;
  resolutionLabel: string;
  ratioLabel: string;
  durationSec: number;
}

interface StoredVideoRecord {
  file: Blob;
  name: string;
  duration: number;
  width: number;
  height: number;
  sizeMB: number;
  isSample?: boolean;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECT)) {
        db.createObjectStore(STORE_PROJECT);
      }
      if (!db.objectStoreNames.contains(STORE_EXPORTS)) {
        db.createObjectStore(STORE_EXPORTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putProjectValue(key: string, value: unknown): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECT, 'readwrite');
    tx.objectStore(STORE_PROJECT).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getProjectValue<T>(key: string): Promise<T | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECT, 'readonly');
    const req = tx.objectStore(STORE_PROJECT).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSourceVideo(video: SourceVideoMeta): Promise<void> {
  const record: StoredVideoRecord = {
    file: video.file,
    name: video.name,
    duration: video.duration,
    width: video.width,
    height: video.height,
    sizeMB: video.sizeMB,
    isSample: video.isSample,
  };
  await putProjectValue('sourceVideo', record);
}

export async function loadSourceVideo(): Promise<SourceVideoMeta | null> {
  const record = await getProjectValue<StoredVideoRecord>('sourceVideo');
  if (!record || !record.file) return null;
  const file =
    record.file instanceof File
      ? record.file
      : new File([record.file], record.name, { type: record.file.type || 'video/mp4' });
  const url = URL.createObjectURL(file);
  return {
    file,
    url,
    name: record.name,
    duration: record.duration,
    width: record.width,
    height: record.height,
    sizeMB: record.sizeMB,
    isSample: record.isSample,
  };
}

export async function saveClipsState(
  clips: VideoClip[],
  activeClipId: string,
  config: GenerationConfig
): Promise<void> {
  await Promise.all([
    putProjectValue('clips', clips),
    putProjectValue('activeClipId', activeClipId),
    putProjectValue('config', config),
  ]);
}

export async function loadClipsState(): Promise<{
  clips: VideoClip[];
  activeClipId: string;
  config: GenerationConfig | null;
}> {
  const [clips, activeClipId, config] = await Promise.all([
    getProjectValue<VideoClip[]>('clips'),
    getProjectValue<string>('activeClipId'),
    getProjectValue<GenerationConfig>('config'),
  ]);
  return {
    clips: clips ?? [],
    activeClipId: activeClipId ?? '',
    config,
  };
}

export async function saveExportedClip(item: StoredExportItem): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXPORTS, 'readwrite');
    tx.objectStore(STORE_EXPORTS).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadExportedClips(): Promise<StoredExportItem[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXPORTS, 'readonly');
    const req = tx.objectStore(STORE_EXPORTS).getAll();
    req.onsuccess = () => resolve((req.result as StoredExportItem[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteExportedClip(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXPORTS, 'readwrite');
    tx.objectStore(STORE_EXPORTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearProjectStorage(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECT, STORE_EXPORTS], 'readwrite');
    tx.objectStore(STORE_PROJECT).clear();
    tx.objectStore(STORE_EXPORTS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
