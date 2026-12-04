export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      cleanup();
      resolve(duration);
    };

    video.onerror = () => {
      cleanup();
      resolve(0);
    };

    video.src = url;
  });
}

function seekAndDraw(video: HTMLVideoElement, timestampSeconds: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : timestampSeconds;
    const clamped = Math.min(Math.max(0, timestampSeconds), Math.max(0, duration - 0.05));

    const handleSeeked = () => {
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('error', handleError);

      try {
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        const maxW = 1280;
        const scale = vw > maxW ? maxW / vw : 1;

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vw * scale);
        canvas.height = Math.round(vh * scale);

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      } catch (err) {
        reject(err);
      }
    };

    const handleError = () => {
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('error', handleError);
      reject(new Error('Video frame capture failed'));
    };

    video.addEventListener('seeked', handleSeeked);
    video.addEventListener('error', handleError);
    video.currentTime = clamped;
  });
}

export async function captureVideoFrames(
  videoUrl: string,
  timestamps: number[],
  onProgress?: (done: number, total: number) => void
): Promise<Array<string | undefined>> {
  if (!videoUrl || timestamps.length === 0) return [];

  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = videoUrl;

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
      resolve();
    };
    const onError = () => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
      reject(new Error('Failed to load video for frame extraction'));
    };
    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);
  });

  const results: Array<string | undefined> = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    try {
      const dataUrl = await seekAndDraw(video, timestamps[i]);
      results.push(dataUrl);
    } catch {
      results.push(undefined);
    }
    onProgress?.(i + 1, timestamps.length);
  }

  video.removeAttribute('src');
  video.load();
  return results;
}

export async function captureSingleFrame(videoUrl: string, timestampSeconds: number): Promise<string | undefined> {
  const [frame] = await captureVideoFrames(videoUrl, [timestampSeconds]);
  return frame;
}
