import React, { useState, useCallback } from 'react';
import { VideoJob, ProcessingStatus } from './types';
import { validateVideo, getVideoMetadata, processVideoFrames } from './services/processor';
import VideoUploader from './components/VideoUploader';
import JobCard from './components/JobCard';
import { Sparkles, Trash2, StopCircle } from 'lucide-react';

const App: React.FC = () => {
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const addFiles = useCallback((files: FileList) => {
    const newJobs: VideoJob[] = Array.from(files).map((file) => ({
      id: Math.random().toString(36).substring(7),
      file,
      status: ProcessingStatus.IDLE,
      progress: 0,
    }));
    setJobs((prev) => [...prev, ...newJobs]);
  }, []);

  const processJob = async (jobId: string) => {
    const updateJob = (id: string, updates: Partial<VideoJob>) => {
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...updates } : j)));
    };

    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;

    try {
      // Step 1: Validation
      updateJob(jobId, { status: ProcessingStatus.VALIDATING, progress: 5 });
      await validateVideo(job.file);

      // Step 2: Metadata
      updateJob(jobId, { status: ProcessingStatus.METADATA, progress: 10 });
      const metadata = await getVideoMetadata(job.file);
      updateJob(jobId, { metadata });

      // Step 3: Extract & Select (Simulates Phase 2, 3, 4)
      updateJob(jobId, { status: ProcessingStatus.EXTRACTING, progress: 20 });
      
      const results = await processVideoFrames(
        job.file, 
        metadata, 
        (progress) => {
            // Map 0-100 extraction progress to 20-90 job progress
            const totalProgress = 20 + (progress * 0.7);
            updateJob(jobId, { progress: totalProgress });
        }
      );

      // Finalize
      updateJob(jobId, { status: ProcessingStatus.FINALIZING, progress: 95 });
      
      // Simulate backend delay for finalize/upload
      await new Promise(r => setTimeout(r, 500));

      updateJob(jobId, { 
        status: ProcessingStatus.COMPLETED, 
        progress: 100,
        result: {
          jobId: job.id,
          status: 'COMPLETED',
          metadata,
          results
        }
      });

    } catch (error: any) {
      console.error(error);
      updateJob(jobId, { 
        status: ProcessingStatus.ERROR, 
        error: error.message || "Unknown error occurred",
        progress: 0
      });
    }
  };

  const startProcessing = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    const pendingJobs = jobs.filter((j) => j.status === ProcessingStatus.IDLE || j.status === ProcessingStatus.ERROR);
    
    // Sequential processing to protect mobile browser memory
    for (const job of pendingJobs) {
       await processJob(job.id);
    }

    setIsProcessing(false);
  };

  const clearCompleted = () => {
    setJobs(prev => prev.filter(j => j.status !== ProcessingStatus.COMPLETED));
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-safe-bottom">
      {/* Mobile-style Sticky Header with Blur */}
      <header className="sticky top-0 z-20 bg-white/80 backdrop-blur-md border-b border-gray-200/60">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="bg-gradient-to-tr from-blue-500 to-indigo-600 p-1.5 rounded-lg">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <h1 className="text-lg font-bold text-gray-900 tracking-tight">FramePick</h1>
          </div>
          
          <div className="flex items-center space-x-3">
            {jobs.length > 0 && (
              <button 
                onClick={clearCompleted}
                className="text-gray-500 hover:text-red-500 p-2 -mr-2 transition-colors"
                title="Clear completed"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        
        {/* Upload Area */}
        <section>
          <VideoUploader onUpload={addFiles} disabled={isProcessing} />
        </section>

        {/* Action Bar (Only visible if jobs exist) */}
        {jobs.length > 0 && (
          <div className="flex items-center justify-between sticky top-16 z-10 bg-gray-50/95 backdrop-blur-sm py-2">
             <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
               Queue ({jobs.length})
             </h2>
             
             {!isProcessing ? (
               <button
                onClick={startProcessing}
                disabled={jobs.every(j => j.status === ProcessingStatus.COMPLETED)}
                className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-1.5 px-4 rounded-full shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95"
              >
                Process All
              </button>
             ) : (
               <button disabled className="bg-gray-200 text-gray-500 text-sm font-medium py-1.5 px-4 rounded-full flex items-center space-x-2">
                 <StopCircle className="w-4 h-4 animate-pulse" />
                 <span>Processing...</span>
               </button>
             )}
          </div>
        )}

        {/* Job Stream */}
        <section className="space-y-4 pb-20">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}

          {jobs.length === 0 && (
            <div className="text-center py-12 text-gray-400">
              <p className="text-sm">No videos selected</p>
            </div>
          )}
        </section>

      </main>
    </div>
  );
};

export default App;
