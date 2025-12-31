const fs = require('fs').promises;
const { constants } = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const { GoogleGenAI } = require("@google/genai");
// sharp is required for high-performance image analysis (npm install sharp)
const sharp = require('sharp');

/**
 * Configuration for frame extraction logic
 */
const CONFIG = {
  FRAME_COUNT: 20,
  SAFE_ZONE_START_PCT: 0.15, // 15%
  SAFE_ZONE_END_PCT: 0.85,   // 85%
  END_BUFFER_SEC: 0.5,       // Avoid last 0.5s
  AI_MODEL: 'gemini-2.0-flash', // Use a fast multimodal model
  
  // Phase 3: Quality Control
  QC: {
    MIN_LUMINANCE: 15, // 0-255, below is considered black/dark
    MIN_BLUR_SCORE: 10.0, // Laplacian variance threshold. Lower = blurrier.
    RETRY_OFFSETS: [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6], // Retry sequence in seconds
  }
};

class VideoProcessor {
  constructor(options = {}) {
    this.config = { ...CONFIG, ...options };
    // Initialize AI client if API key is present
    if (process.env.API_KEY) {
      this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    } else {
      console.warn('[VideoProcessor] No API_KEY found. AI features will fall back to rule-based logic.');
    }
  }

  /**
   * Main entry point to process a video file.
   * 1. Validates file
   * 2. Gets metadata
   * 3. Calculates timestamps
   * 4. Extracts candidate frames
   * 5. Selects best timestamps (AI or Rule-based)
   * 6. Extracts High Quality frames with QC (Phase 3)
   * 7. Finalizes, cleans up, and generates response (Phase 4)
   * 
   * @param {string} filePath - Absolute path to the video file
   * @param {string} outputDir - Directory to save extracted frames
   * @returns {Promise<Object>}
   */
  async process(filePath, outputDir) {
    try {
      // 1. Validate objectPath exists and is readable
      await this.validateFile(filePath);

      // 2. ffprobe get duration/resolution
      const metadata = await this.getMetadata(filePath);

      // 3. Calculate candidate timestamps based on rules
      const candidateTimestamps = this.calculateTimestamps(metadata.duration);

      // Prepare directories
      const candidateDir = path.join(outputDir, 'candidates');
      const finalDir = path.join(outputDir, 'final');
      
      // 4. Extract candidate frames (Low res/fast for AI)
      const candidateFrames = await this.extractFrames(filePath, candidateTimestamps, candidateDir);

      // 5. Select best frames (Phase 2) -> Returns indices, map to timestamps
      const selectedIndices = await this.selectBestFrames(candidateFrames);
      const targetTimestamps = selectedIndices.map(i => candidateTimestamps[i]);

      // 6. Extract High Quality Frames (Phase 3)
      const hqFrames = await this.extractHighQualityFrames(filePath, targetTimestamps, finalDir);

      // 7. Phase 4: Finalize, Cleanup & Upload (Simulated)
      // Assuming outputDir name is the jobId (e.g., /tmp/uploads/job-123)
      const jobId = path.basename(outputDir);
      const finalResult = await this.uploadAndFinalize(hqFrames, jobId, outputDir, metadata);

      return finalResult;

    } catch (error) {
      console.error(`[VideoProcessor] Error processing ${filePath}:`, error);
      throw error;
    }
  }

  /**
   * 1. 校验 objectPath 存在且可读
   */
  async validateFile(filePath) {
    try {
      await fs.access(filePath, constants.R_OK);
    } catch (err) {
      throw new Error(`File not found or not readable: ${filePath}`);
    }
  }

  /**
   * 2. ffprobe 获取 duration/resolution
   */
  getMetadata(filePath) {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err, data) => {
        if (err) return reject(err);

        const videoStream = data.streams.find(s => s.codec_type === 'video');
        if (!videoStream) return reject(new Error('No video stream found'));

        const duration = parseFloat(data.format.duration || videoStream.duration);
        
        if (isNaN(duration)) {
          return reject(new Error('Could not determine video duration'));
        }

        resolve({
          duration: duration,
          width: videoStream.width,
          height: videoStream.height,
          codec: videoStream.codec_name
        });
      });
    });
  }

  /**
   * 3. 生成候选帧时间戳
   */
  calculateTimestamps(duration) {
    const { SAFE_ZONE_START_PCT, SAFE_ZONE_END_PCT, END_BUFFER_SEC, FRAME_COUNT } = this.config;

    const safeStart = duration * SAFE_ZONE_START_PCT;
    const pctEnd = duration * SAFE_ZONE_END_PCT;
    const bufferEnd = duration - END_BUFFER_SEC;
    const safeEnd = Math.min(pctEnd, bufferEnd);

    if (safeEnd <= safeStart) {
      throw new Error(`Video too short for configured safe zone. Duration: ${duration}s`);
    }

    const timestamps = [];
    const step = (safeEnd - safeStart) / (FRAME_COUNT - 1);

    for (let i = 0; i < FRAME_COUNT; i++) {
      const t = safeStart + (step * i);
      timestamps.push(Number(t.toFixed(3)));
    }

    return timestamps;
  }

  /**
   * Batch extract frames using ffmpeg (candidates)
   */
  extractFrames(filePath, timestamps, outputDir) {
    return new Promise((resolve, reject) => {
      fs.mkdir(outputDir, { recursive: true }).catch(reject);

      const outputFiles = [];
      const command = ffmpeg(filePath);

      command.on('end', () => resolve(outputFiles.sort()));
      command.on('error', (err) => reject(err));

      command.screenshots({
        timestamps: timestamps,
        filename: 'candidate-%i.jpg',
        folder: outputDir,
        size: '512x?' // Reduced size for AI efficiency
      })
      .on('filenames', (filenames) => {
        filenames.forEach(f => outputFiles.push(path.join(outputDir, f)));
      });
    });
  }

  /**
   * 5. AI Frame Selection
   */
  async selectBestFrames(framePaths) {
    const totalFrames = framePaths.length;
    const fallbackIndices = this.getFallbackIndices(totalFrames);

    if (!this.ai) {
      console.log('[VideoProcessor] AI skipped (no key), using fallback indices.');
      return fallbackIndices;
    }

    try {
      console.log(`[VideoProcessor] Sending ${totalFrames} frames to Gemini...`);
      const imageBuffers = await Promise.all(framePaths.map(p => fs.readFile(p)));
      const imageParts = imageBuffers.map(buf => ({
        inlineData: { mimeType: 'image/jpeg', data: buf.toString('base64') }
      }));

      const prompt = `
        You are an e-commerce visual expert. 
        Task: Identify exactly 5 best images from the provided sequence to serve as the main product image.
        Criteria:
        1. Subject is complete, centered, and clear (no motion blur).
        2. No text overlays or major obstructions.
        3. Good lighting.
        Output: JSON array of 5 integers (0-based indices). E.g. [2, 5, 8, 12, 15]
      `;

      const response = await this.ai.models.generateContent({
        model: this.config.AI_MODEL,
        contents: { parts: [...imageParts, { text: prompt }] }
      });

      let indices = this.parseAndValidateIndices(response.text, totalFrames);
      
      if (indices.length < 5) {
        const missingCount = 5 - indices.length;
        const availableFallbacks = fallbackIndices.filter(i => !indices.includes(i));
        indices = [...indices, ...availableFallbacks.slice(0, missingCount)];
      }

      return indices.sort((a, b) => a - b).slice(0, 5);
    } catch (error) {
      console.error('[VideoProcessor] AI Selection failed, using fallback:', error.message);
      return fallbackIndices;
    }
  }

  /**
   * Phase 3: High Quality Extraction with Smart Retry
   */
  async extractHighQualityFrames(filePath, targetTimestamps, outputDir) {
    await fs.mkdir(outputDir, { recursive: true });
    
    const results = [];
    console.log(`[VideoProcessor] Starting HQ extraction for ${targetTimestamps.length} targets...`);

    for (let i = 0; i < targetTimestamps.length; i++) {
      const baseTime = targetTimestamps[i];
      let bestCandidate = null; // { path, score, time }
      let success = false;

      // Retry Loop
      for (const offset of this.config.QC.RETRY_OFFSETS) {
        const time = Math.max(0, baseTime + offset);
        const tempFilename = `hq-${i}-offset-${offset}.jpg`;
        const tempPath = path.join(outputDir, tempFilename);

        try {
          // 1. Precise Extract
          await this.extractSingleFrame(filePath, time, tempPath);

          // 2. Quality Check
          const qc = await this.analyzeImageQuality(tempPath);

          // Track best attempt in case all fail
          if (!bestCandidate || qc.blurScore > bestCandidate.qc.blurScore) {
            // Delete old best candidate file if it exists to save space
            if (bestCandidate) await fs.unlink(bestCandidate.path).catch(() => {});
            bestCandidate = { path: tempPath, qc, time };
          } else {
            // This attempt was worse than current best, delete it
            await fs.unlink(tempPath).catch(() => {});
          }

          if (qc.passed) {
            success = true;
            break; // Stop retrying, we found a good frame
          }
        } catch (err) {
          console.warn(`[VideoProcessor] Failed to extract at ${time}s:`, err.message);
        }
      }

      // Finalize selection for this timestamp
      if (bestCandidate) {
        const finalFilename = `product-image-${i}.jpg`;
        const finalPath = path.join(outputDir, finalFilename);
        
        // Rename best candidate to final name
        await fs.rename(bestCandidate.path, finalPath);
        
        results.push({
          path: finalPath,
          timestamp: bestCandidate.time,
          quality: bestCandidate.qc,
          isBestEffort: !success // true if we didn't pass strict thresholds but used best available
        });
      }
    }

    return results;
  }

  /**
   * Phase 4: Cleanup, Upload (Simulated), and Final Response
   * @param {Array} hqFrames - Results from Phase 3
   * @param {string} jobId - Unique Job ID
   * @param {string} rootOutputDir - The root directory used for this job
   * @param {Object} videoMetadata - Original video metadata
   */
  async uploadAndFinalize(hqFrames, jobId, rootOutputDir, videoMetadata) {
    console.log(`[VideoProcessor] Finalizing job ${jobId}...`);

    // 1. Cleanup Candidates (save disk space)
    const candidateDir = path.join(rootOutputDir, 'candidates');
    try {
      await fs.rm(candidateDir, { recursive: true, force: true });
    } catch (e) {
      console.warn('Failed to cleanup candidates:', e.message);
    }

    // 2. Process final results (Simulate Upload)
    // In a real env, this is where we would: await s3.putObject(...)
    const results = [];
    
    for (const frame of hqFrames) {
      // Get precise image metadata (in case ffmpeg scaling was involved or just to be safe)
      const imageMeta = await sharp(frame.path).metadata();
      const fileName = path.basename(frame.path);

      // Simulate a Public URL
      // We assume the host serves the 'outputDir' via a static middleware
      // e.g. /uploads/job-xyz/final/product-image-0.jpg
      const publicUrl = `/uploads/${jobId}/final/${fileName}`;

      results.push({
        timestamp: Number(frame.timestamp.toFixed(3)),
        url: publicUrl,
        width: imageMeta.width,
        height: imageMeta.height,
        qualityScore: Number(frame.quality.blurScore.toFixed(2)),
        isBestEffort: frame.isBestEffort
      });
    }

    // 3. Construct Final Response Payload
    return {
      jobId: jobId,
      status: 'COMPLETED',
      metadata: {
        duration: videoMetadata.duration,
        width: videoMetadata.width,
        height: videoMetadata.height,
        codec: videoMetadata.codec,
      },
      results: results
    };
  }

  /**
   * Extract a single high-quality frame at exact timestamp
   */
  extractSingleFrame(filePath, timestamp, outputPath) {
    return new Promise((resolve, reject) => {
      ffmpeg(filePath)
        .seekInput(timestamp) // Fast input seeking (approximate keyframe)
        .outputOptions(['-frames:v 1', '-q:v 2']) // Output 1 frame, high quality JPEG
        .output(outputPath)
        .on('end', resolve)
        .on('error', reject)
        .run();
    });
  }

  /**
   * Analyze image for Black Frame and Blur (Laplacian Variance)
   */
  async analyzeImageQuality(imagePath) {
    try {
      const image = sharp(imagePath);
      
      // 1. Black/Dark Check using stats
      const stats = await image.stats();
      // Average mean of RGB channels
      const meanBrightness = (stats.channels[0].mean + stats.channels[1].mean + stats.channels[2].mean) / 3;
      const isBlack = meanBrightness < this.config.QC.MIN_LUMINANCE;

      // 2. Blur Check using Laplacian Edge Detection
      // Convolve with Laplacian kernel
      const laplacianKernel = {
        width: 3,
        height: 3,
        kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0]
      };
      
      const { channels: laplacianStats } = await image
        .grayscale()
        .convolve(laplacianKernel)
        .stats();
        
      // The standard deviation of the Laplacian image is a measure of focus
      const blurScore = laplacianStats[0].stdev;
      
      return {
        isBlack,
        blurScore,
        brightness: meanBrightness,
        passed: !isBlack && blurScore >= this.config.QC.MIN_BLUR_SCORE
      };
    } catch (err) {
      console.error('QC Check failed:', err);
      // Fail open or closed? Here we fail closed to force retry if analysis fails
      return { isBlack: true, blurScore: 0, passed: false };
    }
  }

  // ... Helpers from Phase 2 ...
  parseAndValidateIndices(rawText, maxBound) {
    try {
      const cleanText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleanText);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(i => Number.isInteger(i) && i >= 0 && i < maxBound)
        .filter((value, index, self) => self.indexOf(value) === index);
    } catch (e) {
      return [];
    }
  }

  getFallbackIndices(total) {
    if (total < 5) return Array.from({ length: total }, (_, i) => i);
    const indices = [];
    const step = (total - 1) / 5;
    for (let i = 0; i < 5; i++) {
        const idx = Math.floor(step * i + (step / 2));
        indices.push(Math.min(idx, total - 1));
    }
    return [...new Set(indices)].sort((a, b) => a - b);
  }
}

module.exports = VideoProcessor;
