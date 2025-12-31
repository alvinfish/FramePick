import React from 'react';
import { Plus, Video } from 'lucide-react';

interface VideoUploaderProps {
  onUpload: (files: FileList) => void;
  disabled?: boolean;
}

const VideoUploader: React.FC<VideoUploaderProps> = ({ onUpload, disabled }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.target.files && e.target.files.length > 0) {
      onUpload(e.target.files);
    }
  };

  return (
    <div className="w-full">
      <input
        type="file"
        multiple
        accept="video/*"
        onChange={handleChange}
        className="hidden"
        id="video-upload"
        disabled={disabled}
      />
      <label 
        htmlFor="video-upload" 
        className={`
          relative flex flex-col items-center justify-center w-full h-32 sm:h-40
          rounded-2xl border-2 border-dashed transition-all duration-300
          active:scale-[0.98] cursor-pointer
          ${disabled 
            ? 'border-gray-200 bg-gray-50 opacity-60' 
            : 'border-blue-300 bg-blue-50/50 hover:bg-blue-50 hover:border-blue-400'
          }
        `}
      >
        <div className={`
          p-3 rounded-full mb-2 transition-colors
          ${disabled ? 'bg-gray-100 text-gray-400' : 'bg-white shadow-sm text-blue-600'}
        `}>
          {disabled ? <Video className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
        </div>
        <div className="text-center">
          <span className={`text-base font-semibold ${disabled ? 'text-gray-400' : 'text-blue-600'}`}>
            {disabled ? 'Processing...' : 'Add Videos'}
          </span>
          <p className="text-xs text-gray-400 mt-1 px-4">
            Tap to select from library
          </p>
        </div>
      </label>
    </div>
  );
};

export default VideoUploader;
