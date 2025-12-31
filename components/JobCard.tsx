import React, { useState } from 'react';
import { VideoJob, ProcessingStatus, FrameResult } from '../types';
import { CheckCircle2, AlertCircle, Loader2, Play, Maximize2, X } from 'lucide-react';

interface JobCardProps {
  job: VideoJob;
}

const formatDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const JobCard: React.FC<JobCardProps> = ({ job }) => {
  const [selectedFrame, setSelectedFrame] = useState<FrameResult | null>(null);

  const isProcessing = 
    job.status !== ProcessingStatus.IDLE && 
    job.status !== ProcessingStatus.COMPLETED && 
    job.status !== ProcessingStatus.ERROR;

  return (
    <>
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-4 transition-all">
        {/* Card Header */}
        <div className="p-4 flex items-center justify-between">
          <div className="flex items-center space-x-3 min-w-0">
            <div className={`
              flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center
              ${job.status === ProcessingStatus.COMPLETED ? 'bg-green-50 text-green-600' : 
                job.status === ProcessingStatus.ERROR ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-gray-500'}
            `}>
              {job.status === ProcessingStatus.COMPLETED && <CheckCircle2 className="w-5 h-5" />}
              {job.status === ProcessingStatus.ERROR && <AlertCircle className="w-5 h-5" />}
              {job.status === ProcessingStatus.IDLE && <Play className="w-5 h-5 ml-0.5" />}
              {isProcessing && <Loader2 className="w-5 h-5 animate-spin text-blue-600" />}
            </div>
            
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-gray-900 truncate text-sm sm:text-base leading-tight">
                {job.file.name}
              </h3>
              <div className="text-xs text-gray-400 mt-1 flex items-center space-x-2">
                <span>{(job.file.size / 1024 / 1024).toFixed(1)}MB</span>
                {job.metadata && (
                  <>
                    <span>•</span>
                    <span>{formatDuration(job.metadata.duration)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Status Badge / Percentage */}
          <div className="ml-3 flex-shrink-0">
            {isProcessing ? (
              <span className="text-sm font-bold text-blue-600 tabular-nums">
                {Math.round(job.progress)}%
              </span>
            ) : (
              <span className={`text-xs font-medium px-2 py-1 rounded-full 
                ${job.status === ProcessingStatus.COMPLETED ? 'bg-green-100 text-green-700' : 
                  job.status === ProcessingStatus.ERROR ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`}>
                {job.status === ProcessingStatus.COMPLETED ? 'Done' : job.status}
              </span>
            )}
          </div>
        </div>

        {/* Progress Bar (Slim) */}
        {isProcessing && (
          <div className="h-0.5 bg-gray-100 w-full overflow-hidden">
            <div 
              className="h-full bg-blue-500 transition-all duration-300 ease-out"
              style={{ width: `${job.progress}%` }}
            />
          </div>
        )}

        {/* Error Message */}
        {job.error && (
          <div className="px-4 py-3 bg-red-50/50 text-red-600 text-xs border-t border-red-50">
            {job.error}
          </div>
        )}

        {/* The Reel: Horizontal Scrolling Results */}
        {job.result && job.result.results.length > 0 && (
          <div className="pb-4 pt-2">
            <div className="px-4 mb-2 flex justify-between items-end">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Selected Frames
              </span>
            </div>
            
            {/* Scroll Container */}
            <div className="flex overflow-x-auto space-x-3 px-4 pb-2 scrollbar-hide snap-x snap-mandatory">
              {job.result.results.map((frame, idx) => (
                <div 
                  key={idx} 
                  className="flex-none w-28 sm:w-32 aspect-[3/4] sm:aspect-square relative rounded-xl overflow-hidden shadow-sm border border-gray-100 snap-center bg-gray-50 group cursor-pointer active:scale-95 transition-transform"
                  onClick={() => setSelectedFrame(frame)}
                >
                  <img 
                    src={frame.url} 
                    alt={`Frame at ${frame.timestamp}s`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  {/* Timestamp Badge */}
                  <div className="absolute bottom-1 right-1 bg-black/50 backdrop-blur-sm text-white text-[10px] px-1.5 py-0.5 rounded-md font-medium">
                    {frame.timestamp.toFixed(1)}s
                  </div>
                  {/* Quality Badge (Optional) */}
                  {frame.qualityScore > 0 && (
                     <div className="absolute top-1 left-1 bg-white/90 backdrop-blur-sm text-gray-800 text-[9px] px-1.5 py-0.5 rounded-sm font-bold shadow-sm">
                       Q:{frame.qualityScore.toFixed(1)}
                     </div>
                  )}
                </div>
              ))}
              {/* Padding for end of scroll */}
              <div className="w-1 flex-none" /> 
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Modal */}
      {selectedFrame && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          onClick={() => setSelectedFrame(null)}
        >
          {/* Close Button */}
          <button className="absolute top-4 right-4 text-white/80 hover:text-white p-2">
            <X className="w-8 h-8" />
          </button>

          <div 
            className="relative max-w-full max-h-full rounded-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()} // Prevent close when clicking image
          >
            <img 
              src={selectedFrame.url} 
              alt="Full preview"
              className="max-w-full max-h-[85vh] object-contain"
            />
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4 pt-12 text-white">
               <div className="flex justify-between items-end">
                  <div>
                    <p className="text-sm font-medium">Timestamp: {selectedFrame.timestamp.toFixed(3)}s</p>
                    <p className="text-xs text-white/70">Resolution: {selectedFrame.width}x{selectedFrame.height}</p>
                  </div>
                  <div className="text-right">
                     <div className="text-xs text-white/70 uppercase">Score</div>
                     <div className="text-lg font-bold text-green-400">{selectedFrame.qualityScore.toFixed(2)}</div>
                  </div>
               </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default JobCard;
