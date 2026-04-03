import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Toaster } from "@/components/ui/sonner";
import {
  type EffectType,
  type FineTuneParams,
  applyEffect,
} from "@/utils/videoEffects";
import {
  BookOpen,
  ChevronDown,
  Download,
  Film,
  ImageDown,
  Layers,
  LayoutDashboard,
  LogOut,
  Maximize,
  Pause,
  Play,
  Upload,
  User,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SiDiscord, SiGithub, SiX } from "react-icons/si";
import { toast } from "sonner";

const EFFECTS: { value: EffectType; label: string }[] = [
  { value: "none", label: "None (Original)" },
  { value: "grayscale", label: "Grayscale" },
  { value: "posterize", label: "Posterize" },
  { value: "cartoon", label: "Cartoon" },
  { value: "edge", label: "Edge Detection" },
  { value: "halftone", label: "Halftone" },
];

interface GalleryFrame {
  id: string;
  name: string;
  dataUrl: string;
  timestamp: number;
  effect: EffectType;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function SliderRow({
  label,
  value,
  min,
  max,
  onChange,
  displayValue,
  ocid,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  displayValue?: string;
  ocid: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center">
        <span className="text-xs text-muted-foreground font-medium">
          {label}
        </span>
        <span className="text-xs text-foreground/80 font-semibold tabular-nums">
          {displayValue ?? value}
        </span>
      </div>
      <input
        data-ocid={ocid}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="teal-slider w-full"
        style={{
          background: `linear-gradient(to right, oklch(0.55 0.13 174) ${pct}%, oklch(0.85 0.005 220) ${pct}%)`,
        }}
      />
    </div>
  );
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const hiddenCanvasRef = useRef<HTMLCanvasElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animFrameRef = useRef<number>(0);

  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [effect, setEffect] = useState<EffectType>("none");
  const [fineTune, setFineTune] = useState<FineTuneParams>({
    brightness: 0,
    contrast: 0,
    saturation: 100,
    opacity: 100,
  });

  const [thumbnails, setThumbnails] = useState<{ time: number; url: string }[]>(
    [],
  );
  const [gallery, setGallery] = useState<GalleryFrame[]>([]);
  const [frameCounter, setFrameCounter] = useState(1);
  const [isExtracting, setIsExtracting] = useState(false);
  const [activeStep, setActiveStep] = useState(1);

  const updatePreview = useCallback(() => {
    const video = videoRef.current;
    const canvas = previewCanvasRef.current;
    const hidden = hiddenCanvasRef.current;
    if (!video || !canvas || !hidden || video.readyState < 2) return;

    hidden.width = video.videoWidth || 640;
    hidden.height = video.videoHeight || 360;
    const hCtx = hidden.getContext("2d");
    if (!hCtx) return;
    hCtx.drawImage(video, 0, 0, hidden.width, hidden.height);

    let imageData = hCtx.getImageData(0, 0, hidden.width, hidden.height);
    imageData = applyEffect(imageData, effect, fineTune);
    hCtx.putImageData(imageData, 0, 0);

    const pCtx = canvas.getContext("2d");
    if (!pCtx) return;
    canvas.width = canvas.offsetWidth || 200;
    canvas.height = canvas.offsetHeight || 112;
    pCtx.drawImage(hidden, 0, 0, canvas.width, canvas.height);
  }, [effect, fineTune]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime);
      updatePreview();
    };
    video.addEventListener("timeupdate", onTimeUpdate);
    return () => video.removeEventListener("timeupdate", onTimeUpdate);
  }, [updatePreview]);

  useEffect(() => {
    updatePreview();
  }, [updatePreview]);

  useEffect(() => {
    if (!isPlaying) return;
    const loop = () => {
      updatePreview();
      animFrameRef.current = requestAnimationFrame(loop);
    };
    animFrameRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [isPlaying, updatePreview]);

  const handleFileSelect = useCallback((file: File) => {
    if (!file.type.startsWith("video/")) {
      toast.error("Please select a valid video file.");
      return;
    }
    const url = URL.createObjectURL(file);
    setVideoSrc(url);
    setIsPlaying(false);
    setCurrentTime(0);
    setThumbnails([]);
    setActiveStep(2);
    toast.success(`Loaded: ${file.name}`);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFileSelect(file);
    },
    [handleFileSelect],
  );

  const generateThumbnails = useCallback(async (video: HTMLVideoElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 120;
    canvas.height = 68;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const count = 8;
    const thumbs: { time: number; url: string }[] = [];
    for (let i = 0; i < count; i++) {
      const time = (video.duration / (count - 1)) * i;
      await new Promise<void>((resolve) => {
        video.currentTime = time;
        const onSeeked = () => {
          ctx.drawImage(video, 0, 0, 120, 68);
          thumbs.push({ time, url: canvas.toDataURL("image/jpeg", 0.5) });
          video.removeEventListener("seeked", onSeeked);
          resolve();
        };
        video.addEventListener("seeked", onSeeked);
      });
    }
    setThumbnails(thumbs);
    video.currentTime = 0;
  }, []);

  const handleVideoLoad = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration);
    video.volume = volume / 100;
    generateThumbnails(video);
  }, [volume, generateThumbnails]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      video.pause();
    } else {
      video.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (val: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = val;
    setCurrentTime(val);
    updatePreview();
  };

  const handleVolume = (val: number) => {
    setVolume(val);
    const video = videoRef.current;
    if (video) video.volume = val / 100;
    setIsMuted(val === 0);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    if (isMuted) {
      video.volume = volume / 100;
      setIsMuted(false);
    } else {
      video.volume = 0;
      setIsMuted(true);
    }
  };

  const extractFrame = async () => {
    const video = videoRef.current;
    const hidden = hiddenCanvasRef.current;
    if (!video || !hidden || video.readyState < 2) {
      toast.error("No video loaded.");
      return;
    }
    setIsExtracting(true);
    try {
      hidden.width = video.videoWidth || 640;
      hidden.height = video.videoHeight || 360;
      const ctx = hidden.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0);
      let imageData = ctx.getImageData(0, 0, hidden.width, hidden.height);
      imageData = applyEffect(imageData, effect, fineTune);
      ctx.putImageData(imageData, 0, 0);
      const dataUrl = hidden.toDataURL("image/png");
      const name = `Frame_${frameCounter.toString().padStart(2, "0")}`;
      const frame: GalleryFrame = {
        id: `frame-${Date.now()}`,
        name,
        dataUrl,
        timestamp: video.currentTime,
        effect,
      };
      setGallery((prev) => [...prev, frame]);
      setFrameCounter((c) => c + 1);
      setActiveStep(3);
      toast.success(`${name} extracted!`);
    } finally {
      setIsExtracting(false);
    }
  };

  const downloadFrame = (frame: GalleryFrame) => {
    const a = document.createElement("a");
    a.href = frame.dataUrl;
    a.download = `${frame.name}.png`;
    a.click();
    toast.success(`${frame.name} downloaded.`);
  };

  const exportAll = () => {
    if (gallery.length === 0) {
      toast.error("No frames to export.");
      return;
    }
    gallery.forEach((frame, i) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = frame.dataUrl;
        a.download = `${frame.name}.png`;
        a.click();
      }, i * 300);
    });
    toast.success(`Exporting ${gallery.length} frames...`);
  };

  const fullscreen = () => {
    videoRef.current?.requestFullscreen();
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Toaster theme="light" />

      {/* Header */}
      <header className="sticky top-0 z-50 bg-surface-2 border-b border-border">
        <div className="max-w-[1400px] mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/generated/vidgraph-logo-transparent.dim_64x64.png"
              alt="VidGraph"
              className="w-7 h-7"
            />
            <span className="text-base font-semibold text-foreground tracking-tight">
              Aditya's VidGraph <span className="text-teal">Effects</span>
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-6">
            {[
              { label: "Features", icon: Zap },
              { label: "Tutorials", icon: BookOpen },
              { label: "Dashboard", icon: LayoutDashboard },
              { label: "Account", icon: User },
            ].map(({ label, icon: Icon }) => (
              <button
                type="button"
                key={label}
                data-ocid={`nav.${label.toLowerCase()}.link`}
                className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground transition-colors"
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            data-ocid="nav.logout.button"
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-teal/50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-[1400px] mx-auto w-full px-6 py-6">
        <div className="flex gap-6">
          {/* Left: Video Player */}
          <div className="flex-1 min-w-0" style={{ flex: "0 0 65%" }}>
            <div
              className="rounded-xl border border-border bg-surface-2 shadow-card overflow-hidden"
              data-ocid="player.card"
            >
              <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
                <Film className="w-4 h-4 text-teal" />
                <span className="text-[13px] font-semibold text-foreground">
                  Video Player
                </span>
                {videoSrc && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                )}
              </div>

              {/* Video area */}
              <div
                className="relative bg-black"
                style={{ aspectRatio: "16/9" }}
              >
                {!videoSrc ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer group"
                    style={{ background: "oklch(0.92 0.004 220)" }}
                    onClick={() => fileInputRef.current?.click()}
                    onDrop={handleDrop}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    data-ocid="player.dropzone"
                  >
                    <div
                      className={`flex flex-col items-center gap-4 p-10 rounded-xl border-2 border-dashed transition-all duration-200 ${
                        isDragging
                          ? "border-teal bg-teal-muted scale-105"
                          : "border-border group-hover:border-teal/50"
                      }`}
                    >
                      <div className="w-14 h-14 rounded-full bg-surface-3 flex items-center justify-center">
                        <Upload className="w-6 h-6 text-teal" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-semibold text-foreground">
                          Drop your video here
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          or click to browse · MP4, WebM, MOV
                        </p>
                      </div>
                      <button
                        type="button"
                        className="px-4 py-2 text-xs font-semibold rounded-lg text-teal border border-teal/40 hover:bg-teal-muted transition-colors"
                        data-ocid="player.upload_button"
                      >
                        Choose File
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  // biome-ignore lint/a11y/useMediaCaption: user-uploaded video, captions not applicable
                  <video
                    ref={videoRef}
                    src={videoSrc}
                    className="absolute inset-0 w-full h-full object-contain"
                    onLoadedMetadata={handleVideoLoad}
                    onEnded={() => setIsPlaying(false)}
                    preload="metadata"
                  />
                )}

                {videoSrc && (
                  <div className="absolute bottom-12 left-3 bg-black/70 text-xs font-mono text-foreground px-2 py-0.5 rounded">
                    {formatTime(currentTime)}
                  </div>
                )}
              </div>

              {/* Playback controls */}
              {videoSrc && (
                <div className="px-5 py-3 space-y-2">
                  <input
                    data-ocid="player.seek_input"
                    type="range"
                    min={0}
                    max={duration || 100}
                    step={0.01}
                    value={currentTime}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="teal-slider w-full"
                    style={{
                      background: `linear-gradient(to right, oklch(0.55 0.13 174) ${(currentTime / (duration || 1)) * 100}%, oklch(0.85 0.005 220) ${(currentTime / (duration || 1)) * 100}%)`,
                    }}
                  />
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      data-ocid="player.play_button"
                      onClick={togglePlay}
                      className="w-8 h-8 rounded-full bg-teal flex items-center justify-center hover:bg-teal-dark transition-colors flex-shrink-0"
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-surface-1" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-surface-1 ml-0.5" />
                      )}
                    </button>
                    <div className="flex items-center gap-2 flex-1">
                      <button
                        type="button"
                        data-ocid="player.mute_toggle"
                        onClick={toggleMute}
                        className="text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {isMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      <input
                        data-ocid="player.volume_input"
                        type="range"
                        min={0}
                        max={100}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => handleVolume(Number(e.target.value))}
                        className="teal-slider w-20"
                        style={{
                          background: `linear-gradient(to right, oklch(0.55 0.13 174) ${isMuted ? 0 : volume}%, oklch(0.85 0.005 220) ${isMuted ? 0 : volume}%)`,
                        }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatTime(currentTime)} / {formatTime(duration)}
                    </span>
                    <button
                      type="button"
                      data-ocid="player.fullscreen_button"
                      onClick={fullscreen}
                      className="text-muted-foreground hover:text-foreground transition-colors ml-auto"
                    >
                      <Maximize className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Thumbnail timeline */}
              {thumbnails.length > 0 && (
                <div className="px-5 pb-4">
                  <div
                    className="flex gap-1.5 overflow-x-auto"
                    ref={timelineRef}
                  >
                    {thumbnails.map((thumb, i) => (
                      <button
                        type="button"
                        key={thumb.time}
                        data-ocid={`player.timeline.item.${i + 1}`}
                        onClick={() => handleSeek(thumb.time)}
                        className={`relative flex-shrink-0 rounded overflow-hidden transition-all ${
                          Math.abs(currentTime - thumb.time) <
                          (duration / thumbnails.length / 2)
                            ? "ring-2 ring-teal"
                            : "opacity-70 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={thumb.url}
                          alt={`Frame at ${formatTime(thumb.time)}`}
                          className="w-[100px] h-[56px] object-cover block"
                        />
                        <div className="absolute bottom-0.5 right-0.5 text-[9px] font-mono bg-black/70 text-white px-1 rounded">
                          {formatTime(thumb.time)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Gallery */}
            {gallery.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-5 rounded-xl border border-border bg-surface-2 shadow-card"
                data-ocid="gallery.card"
              >
                <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-teal" />
                    <span className="text-[13px] font-semibold">
                      Frame Gallery
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({gallery.length} frames)
                    </span>
                  </div>
                  <button
                    type="button"
                    data-ocid="gallery.export_selected.button"
                    onClick={exportAll}
                    className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal text-surface-1 hover:bg-teal-dark transition-colors"
                  >
                    <ImageDown className="w-3.5 h-3.5" />
                    Export All
                  </button>
                </div>
                <div className="p-4">
                  <div className="grid grid-cols-3 gap-3">
                    <AnimatePresence>
                      {gallery.map((frame, i) => (
                        <motion.div
                          key={frame.id}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          className="group rounded-lg overflow-hidden border border-border bg-surface-3"
                          data-ocid={`gallery.item.${i + 1}`}
                        >
                          <div className="relative aspect-video">
                            <img
                              src={frame.dataUrl}
                              alt={frame.name}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <button
                                type="button"
                                data-ocid={`gallery.download_button.${i + 1}`}
                                onClick={() => downloadFrame(frame)}
                                className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-surface-2/90 text-foreground hover:bg-surface-3 transition-colors"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Download
                              </button>
                            </div>
                          </div>
                          <div className="px-2.5 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-medium text-foreground">
                              {frame.name}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-muted-foreground">
                                {formatTime(frame.timestamp)}
                              </span>
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-teal-muted text-teal font-medium capitalize">
                                {frame.effect === "none"
                                  ? "orig"
                                  : frame.effect}
                              </span>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              </motion.div>
            )}
          </div>

          {/* Right: Control Panel */}
          <div style={{ flex: "0 0 33%", minWidth: 0 }}>
            <div
              className="rounded-xl border border-border bg-surface-2 shadow-card"
              data-ocid="controls.panel"
            >
              <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
                <Zap className="w-4 h-4 text-teal" />
                <span className="text-[13px] font-semibold">Control Panel</span>
              </div>

              <div className="p-4 space-y-5">
                {/* Step 1 */}
                <div
                  className={`space-y-3 transition-opacity ${activeStep >= 1 ? "opacity-100" : "opacity-40"}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center flex-shrink-0 ${
                        activeStep >= 1
                          ? "bg-teal text-surface-1"
                          : "bg-surface-3 text-muted-foreground"
                      }`}
                    >
                      1
                    </span>
                    <span className="text-xs font-semibold text-foreground">
                      Select Frame
                    </span>
                    {videoSrc && (
                      <span className="ml-auto text-[11px] text-teal font-mono">
                        {formatTime(currentTime)}
                      </span>
                    )}
                  </div>
                  <p className="ml-7 text-[11px] text-muted-foreground">
                    {videoSrc
                      ? "Seek to your desired frame using the player."
                      : "Upload a video file to get started."}
                  </p>
                  {!videoSrc && (
                    <button
                      type="button"
                      data-ocid="controls.upload_button"
                      onClick={() => fileInputRef.current?.click()}
                      className="ml-7 flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg border border-teal/40 text-teal hover:bg-teal-muted transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Video
                    </button>
                  )}
                </div>

                <div className="h-px bg-border" />

                {/* Step 2 */}
                <div
                  className={`space-y-3 transition-opacity ${activeStep >= 2 ? "opacity-100" : "opacity-40"}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center flex-shrink-0 ${
                        activeStep >= 2
                          ? "bg-teal text-surface-1"
                          : "bg-surface-3 text-muted-foreground"
                      }`}
                    >
                      2
                    </span>
                    <span className="text-xs font-semibold text-foreground">
                      Apply Effects
                    </span>
                  </div>

                  <div className="ml-7 space-y-2.5">
                    <div>
                      <span className="text-[11px] text-muted-foreground font-medium mb-1.5 block">
                        Graphic Effect
                      </span>
                      <Select
                        value={effect}
                        onValueChange={(v) => setEffect(v as EffectType)}
                        disabled={!videoSrc}
                      >
                        <SelectTrigger
                          data-ocid="controls.effect.select"
                          className="h-8 text-xs bg-input border-border focus:ring-teal/30"
                        >
                          <SelectValue placeholder="Choose effect" />
                          <ChevronDown className="w-3.5 h-3.5 ml-auto text-muted-foreground" />
                        </SelectTrigger>
                        <SelectContent className="bg-popover border-border text-xs">
                          {EFFECTS.map((e) => (
                            <SelectItem
                              key={e.value}
                              value={e.value}
                              className="text-xs hover:bg-surface-3 focus:bg-surface-3"
                            >
                              {e.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <SliderRow
                      label="Opacity"
                      value={fineTune.opacity}
                      min={0}
                      max={100}
                      onChange={(v) =>
                        setFineTune((p) => ({ ...p, opacity: v }))
                      }
                      displayValue={`${fineTune.opacity}%`}
                      ocid="controls.opacity.input"
                    />
                  </div>
                </div>

                <div className="h-px bg-border" />

                {/* Step 3 */}
                <div
                  className={`space-y-3 transition-opacity ${activeStep >= 2 ? "opacity-100" : "opacity-40"}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center flex-shrink-0 ${
                        activeStep >= 3
                          ? "bg-teal text-surface-1"
                          : "bg-surface-3 text-muted-foreground"
                      }`}
                    >
                      3
                    </span>
                    <span className="text-xs font-semibold text-foreground">
                      Fine-Tune
                    </span>
                  </div>
                  <div className="ml-7 space-y-3">
                    <SliderRow
                      label="Brightness"
                      value={fineTune.brightness}
                      min={-100}
                      max={100}
                      onChange={(v) =>
                        setFineTune((p) => ({ ...p, brightness: v }))
                      }
                      ocid="controls.brightness.input"
                    />
                    <SliderRow
                      label="Contrast"
                      value={fineTune.contrast}
                      min={-100}
                      max={100}
                      onChange={(v) =>
                        setFineTune((p) => ({ ...p, contrast: v }))
                      }
                      ocid="controls.contrast.input"
                    />
                    <SliderRow
                      label="Saturation"
                      value={fineTune.saturation}
                      min={0}
                      max={200}
                      onChange={(v) =>
                        setFineTune((p) => ({ ...p, saturation: v }))
                      }
                      displayValue={`${fineTune.saturation}%`}
                      ocid="controls.saturation.input"
                    />
                  </div>
                </div>

                <div className="h-px bg-border" />

                {/* Preview */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Graphic Preview
                  </span>
                  <div
                    className="relative rounded-lg overflow-hidden border border-border bg-surface-3"
                    style={{ aspectRatio: "16/9" }}
                    data-ocid="controls.preview.card"
                  >
                    {videoSrc ? (
                      <canvas
                        ref={previewCanvasRef}
                        className="w-full h-full"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                        Preview appears here
                      </div>
                    )}
                  </div>
                </div>

                {/* Extract CTA */}
                <button
                  type="button"
                  data-ocid="controls.extract.primary_button"
                  onClick={extractFrame}
                  disabled={!videoSrc || isExtracting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-teal text-surface-1 text-sm font-semibold hover:bg-teal-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isExtracting ? (
                    <>
                      <div
                        className="w-4 h-4 border-2 border-surface-1/30 border-t-surface-1 rounded-full animate-spin"
                        data-ocid="controls.extract.loading_state"
                      />
                      Extracting...
                    </>
                  ) : (
                    <>
                      <ImageDown className="w-4 h-4" />
                      Extract Frame
                    </>
                  )}
                </button>

                {/* Quick gallery */}
                {gallery.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Recent Frames
                      </span>
                      <span className="text-[10px] text-teal">
                        {gallery.length} total
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {gallery.slice(-3).map((frame, i) => (
                        <button
                          type="button"
                          key={frame.id}
                          data-ocid={`controls.recent.item.${i + 1}`}
                          onClick={() => downloadFrame(frame)}
                          className="group relative rounded overflow-hidden border border-border hover:border-teal/50 transition-colors"
                        >
                          <img
                            src={frame.dataUrl}
                            alt={frame.name}
                            className="w-full aspect-video object-cover block"
                          />
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <Download className="w-3 h-3 text-white" />
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 px-1 py-0.5 bg-black/70">
                            <span className="text-[9px] text-white font-medium">
                              {frame.name}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      data-ocid="controls.download.button"
                      onClick={exportAll}
                      className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:border-teal/40 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download All
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) =>
          e.target.files?.[0] && handleFileSelect(e.target.files[0])
        }
        data-ocid="player.file_input"
      />
      <canvas ref={hiddenCanvasRef} className="hidden" />

      {/* Footer */}
      <footer className="border-t border-border mt-auto">
        <div className="max-w-[1400px] mx-auto px-6 py-4 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-5">
            {["About", "Support", "API", "Terms", "Privacy"].map((link) => (
              <button
                type="button"
                key={link}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                {link}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs text-muted-foreground">
              © {new Date().getFullYear()}.{" "}
              <a
                href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(window.location.hostname)}`}
                className="hover:text-foreground transition-colors"
                target="_blank"
                rel="noreferrer"
              >
                Built with ♥ using caffeine.ai
              </a>
            </span>
            <div className="flex items-center gap-2.5">
              <a
                href="https://github.com"
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <SiGithub className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://x.com"
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <SiX className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://discord.com"
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <SiDiscord className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
