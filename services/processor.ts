import { VideoMetadata, FrameResult, CONFIG } from '../types';

/**
 * Validates if the file is a readable video object.
 */
export const validateVideo = (file: File): Promise<void> => {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("File does not exist"));
      return;
    }
    if (!file.type.startsWith('video/')) {
      reject(new Error("File is not a valid video type"));
      return;
    }
    resolve();
  });
};

/**
 * Extracts metadata (duration, resolution) from a video file.
 */
export const getVideoMetadata = (file: File): Promise<VideoMetadata> => {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    
    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadedmetadata = () => {
      const metadata = {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
      };
      URL.revokeObjectURL(url);
      
      if (metadata.duration === Infinity || isNaN(metadata.duration)) {
        reject(new Error("Could not determine video duration"));
      } else {
        resolve(metadata);
      }
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load video metadata"));
    };
  });
};

/**
 * Generates candidate frames and simulates the backend selection process.
 * In a real scenario, this would send candidates to the backend.
 * Here, we extract ~20 frames, then simply pick 5 evenly spaced ones to simulate the "AI/Best" selection.
 */
export const processVideoFrames = async (
  file: File,
  metadata: VideoMetadata,
  onProgress: (progress: number) => void
): Promise<FrameResult[]> => {
  const { duration, width, height } = metadata;
  
  const safeStart = duration * CONFIG.SAFE_ZONE_START_PCT;
  const safeEndMax = duration * CONFIG.SAFE_ZONE_END_PCT;
  const absoluteMax = duration - CONFIG.END_BUFFER_SEC;
  const safeEnd = Math.min(safeEndMax, absoluteMax);

  if (safeEnd <= safeStart) {
    throw new Error(`Video too short (Duration: ${duration.toFixed(2)}s)`);
  }

  // 1. Calculate Timestamps
  const timestamps: number[] = [];
  const step = (safeEnd - safeStart) / (CONFIG.FRAME_COUNT - 1);
  for (let i = 0; i < CONFIG.FRAME_COUNT; i++) {
    timestamps.push(safeStart + (step * i));
  }

  // Setup extraction
  const video = document.createElement('video');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  
  if (!ctx) throw new Error("Could not create canvas context");

  // Maintain aspect ratio but don't go too huge for browser memory
  const MAX_WIDTH = 1280; 
  const scale = width > MAX_WIDTH ? MAX_WIDTH / width : 1;
  const targetWidth = Math.floor(width * scale);
  const targetHeight = Math.floor(height * scale);

  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const url = URL.createObjectURL(file);
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";

  await new Promise((r) => { video.onloadedmetadata = r; });

  const candidates: FrameResult[] = [];

  // 2. Extract Frames
  for (let i = 0; i < timestamps.length; i++) {
    const time = timestamps[i];
    
    await new Promise<void>((resolveSeek) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolveSeek();
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = time;
    });

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    
    candidates.push({
      timestamp: time,
      url: dataUrl,
      width: targetWidth,
      height: targetHeight,
      qualityScore: 0, // Placeholder
      isBestEffort: false
    });

    onProgress(Math.round(((i + 1) / timestamps.length) * 100));
  }

  URL.revokeObjectURL(url);

  // 3. SIMULATE Backend Selection (Phase 4)
  // We want exactly 5 frames. We'll pick them evenly from the candidates.
  const selectedFrames: FrameResult[] = [];
  const selectionCount = 5;
  
  if (candidates.length <= selectionCount) {
    return candidates;
  }

  const selectionStep = (candidates.length - 1) / (selectionCount - 1);
  for (let i = 0; i < selectionCount; i++) {
    const index = Math.round(i * selectionStep);
    const frame = candidates[index];
    
    // Simulate quality score (random between 8.0 and 15.0)
    frame.qualityScore = 8 + Math.random() * 7;
    selectedFrames.push(frame);
  }

  return selectedFrames;
};
