export interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
}

// Corresponds to backend "results" item
export interface FrameResult {
  timestamp: number;
  url: string; // In frontend sim, this will be a dataUrl
  width: number;
  height: number;
  qualityScore: number; // Simulated
  isBestEffort: boolean;
}

export enum ProcessingStatus {
  IDLE = 'IDLE',
  VALIDATING = 'VALIDATING',
  METADATA = 'METADATA',
  EXTRACTING = 'EXTRACTING', // Phase 2
  FINALIZING = 'FINALIZING', // Phase 3 & 4 (Simulation)
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR',
}

export interface VideoJob {
  id: string;
  file: File;
  status: ProcessingStatus;
  progress: number; // 0 to 100
  metadata?: VideoMetadata;
  result?: {
    jobId: string;
    status: 'COMPLETED';
    metadata: VideoMetadata;
    results: FrameResult[];
  };
  error?: string;
}

export const CONFIG = {
  FRAME_COUNT: 20,
  SAFE_ZONE_START_PCT: 0.15,
  SAFE_ZONE_END_PCT: 0.85,
  END_BUFFER_SEC: 0.5,
};
