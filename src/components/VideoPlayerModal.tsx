import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  ChevronRight,
  ListVideo,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sun,
  SunDim,
  ThumbsUp,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MediaItem } from '../types/media';
import { AmbientSoundtrackEngine } from '../utils/audioEngine';
import { extractYouTubeId, formatCategoryLabel, formatTimecode } from '../utils/formatters';

interface VideoPlayerModalProps {
  item: MediaItem | null;
  initialTime?: number;
  upNextItems: MediaItem[];
  isLiked?: boolean;
  likesCount?: number;
  onClose: () => void;
  onProgressUpdate: (mediaId: string, currentTime: number, durationSeconds: number) => void;
  onSelectMedia: (item: MediaItem) => void;
  onToggleLike?: (item: MediaItem) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  item,
  initialTime = 0,
  upNextItems,
  isLiked = false,
  likesCount = 0,
  onClose,
  onProgressUpdate,
  onSelectMedia,
  onToggleLike,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioEngineRef = useRef<AmbientSoundtrackEngine | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    side: 'left' | 'right';
    startX: number;
    startY: number;
    startValue: number;
    stageHeight: number;
    active: boolean;
    moved: boolean;
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(item?.durationSeconds || 180);
  const [volume, setVolume] = useState(0.65);
  const [brightness, setBrightness] = useState(1);
  const [gestureHud, setGestureHud] = useState<{
    type: 'volume' | 'brightness';
    value: number;
  } | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [showSidebar, setShowSidebar] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);

  const youTubeId = useMemo(
    () => (item?.videoUrl ? extractYouTubeId(item.videoUrl) : null),
    [item?.videoUrl]
  );
  const hasNativeVideo = Boolean(item?.videoUrl && !youTubeId && !videoLoadFailed);

  // Initialize state when media changes
  useEffect(() => {
    if (!item) return;
    setCurrentTime(Math.min(initialTime, Math.max(0, item.durationSeconds - 2)));
    setDuration(item.durationSeconds);
    setIsPlaying(true);
    setVideoLoadFailed(false);

    if (item.imageUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = item.imageUrl;
      img.onload = () => {
        imgRef.current = img;
      };
      img.onerror = () => {
        imgRef.current = null;
      };
    } else {
      imgRef.current = null;
    }
  }, [item, initialTime]);

  // Ambient soundtrack engine lifecycle (for procedural cinema mode)
  useEffect(() => {
    if (!item || youTubeId || hasNativeVideo) {
      audioEngineRef.current?.pause();
      return;
    }
    if (!audioEngineRef.current) {
      audioEngineRef.current = new AmbientSoundtrackEngine();
    }
    const engine = audioEngineRef.current;
    engine.setVolume(volume, isMuted);
    if (isPlaying) {
      engine.start();
    } else {
      engine.pause();
    }
  }, [item, isPlaying, volume, isMuted, youTubeId, hasNativeVideo]);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
      audioEngineRef.current?.destroy();
      audioEngineRef.current = null;
    };
  }, []);

  // Reset brightness when closing/reopening the player modal
  useEffect(() => {
    if (!item) {
      setBrightness(1);
      setGestureHud(null);
    }
  }, [item]);

  // Keep fullscreen icon synced with browser fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, []);

  // Native video sync
  useEffect(() => {
    const videoEl = htmlVideoRef.current;
    if (!videoEl || !hasNativeVideo) return;
    videoEl.playbackRate = playbackRate;
    videoEl.volume = volume;
    videoEl.muted = isMuted;
  }, [playbackRate, volume, isMuted, hasNativeVideo]);

  useEffect(() => {
    const videoEl = htmlVideoRef.current;
    if (!videoEl || !hasNativeVideo) return;
    if (isPlaying) {
      void videoEl.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      videoEl.pause();
    }
  }, [isPlaying, hasNativeVideo]);

  // Playback timer for Cinema Engine mode
  useEffect(() => {
    if (!item || !isPlaying || youTubeId || hasNativeVideo) return;
    const interval = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25 * playbackRate;
        if (next >= duration) {
          setIsPlaying(false);
          onProgressUpdate(item.id, duration, duration);
          return duration;
        }
        return next;
      });
    }, 250);
    return () => clearInterval(interval);
  }, [item, isPlaying, playbackRate, duration, youTubeId, hasNativeVideo, onProgressUpdate]);

  // Persist watch progress periodically
  useEffect(() => {
    if (!item) return;
    const timer = window.setTimeout(() => {
      onProgressUpdate(item.id, currentTime, duration);
    }, 500);
    return () => clearTimeout(timer);
  }, [item, currentTime, duration, onProgressUpdate]);

  // 60fps Canvas Atmospheric Cinema Engine
  useEffect(() => {
    if (!item || youTubeId || hasNativeVideo) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const particles = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 97) % 1280,
      y: (i * 53) % 720,
      r: 1 + (i % 3) * 0.9,
      speed: 0.15 + (i % 5) * 0.08,
      alpha: 0.15 + (i % 4) * 0.12,
    }));

    const renderFrame = (timestamp: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const t = timestamp * 0.001;

      ctx.clearRect(0, 0, w, h);

      // Base background
      ctx.fillStyle = '#09090C';
      ctx.fillRect(0, 0, w, h);

      // Draw image with subtle Ken Burns cinema motion if available
      const loadedImg = imgRef.current;
      if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
        const zoom = 1.04 + Math.sin(t * 0.09) * 0.035;
        const panX = Math.cos(t * 0.07) * 14;
        const panY = Math.sin(t * 0.06) * 8;

        const imgAspect = loadedImg.naturalWidth / loadedImg.naturalHeight;
        const canvasAspect = w / h;
        let drawW = w * zoom;
        let drawH = h * zoom;
        if (imgAspect > canvasAspect) {
          drawW = drawH * imgAspect;
        } else {
          drawH = drawW / imgAspect;
        }

        const dx = (w - drawW) / 2 + panX;
        const dy = (h - drawH) / 2 + panY;

        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
        ctx.restore();
      } else {
        // Generative warm sanctuary light radial gradient
        const grad = ctx.createRadialGradient(
          w * (0.5 + Math.sin(t * 0.12) * 0.12),
          h * 0.32,
          40,
          w * 0.5,
          h * 0.5,
          w * 0.75
        );
        grad.addColorStop(0, `${item.accentHex}38`);
        grad.addColorStop(0.45, '#171513');
        grad.addColorStop(1, '#08080A');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Volumetric sanctuary light beams
      ctx.save();
      const beamGrad = ctx.createLinearGradient(w * 0.25, 0, w * 0.65, h);
      beamGrad.addColorStop(0, 'rgba(229, 169, 59, 0.12)');
      beamGrad.addColorStop(1, 'rgba(229, 169, 59, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      const shift = Math.sin(t * 0.2) * 35;
      ctx.moveTo(w * 0.18 + shift, 0);
      ctx.lineTo(w * 0.38 + shift, 0);
      ctx.lineTo(w * 0.72 + shift, h);
      ctx.lineTo(w * 0.42 + shift, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Acoustic wave ribbons for Louvores sessions
      if (item.category === 'Louvores') {
        ctx.save();
        ctx.strokeStyle = 'rgba(229, 169, 59, 0.35)';
        ctx.lineWidth = 2;
        for (let wave = 0; wave < 3; wave++) {
          ctx.beginPath();
          const baseY = h * 0.62 + wave * 18;
          for (let x = 0; x <= w; x += 24) {
            const amp = isPlaying ? 16 + wave * 6 : 4;
            const y =
              baseY +
              Math.sin(x * 0.008 + t * (1.2 + wave * 0.35)) * amp * Math.cos(t * 0.5);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Drifting golden motes
      particles.forEach((p) => {
        if (isPlaying) {
          p.y -= p.speed;
          if (p.y < -10) p.y = h + 10;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245, 224, 175, ${p.alpha})`;
        ctx.fill();
      });

      // Cinema vignette
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
      vig.addColorStop(0, 'rgba(8,8,10,0)');
      vig.addColorStop(1, 'rgba(8,8,10,0.82)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      animId = requestAnimationFrame(renderFrame);
    };

    animId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animId);
  }, [item, isPlaying, youTubeId, hasNativeVideo]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        seekTo(currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        seekTo(currentTime - 10);
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'c') {
        setShowCaptions((c) => !c);
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!item) return null;

  const seekTo = (targetSeconds: number) => {
    const clamped = Math.max(0, Math.min(duration, targetSeconds));
    setCurrentTime(clamped);
    if (htmlVideoRef.current && hasNativeVideo) {
      htmlVideoRef.current.currentTime = clamped;
    }
  };

  const sendYouTubeCommand = (func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  };

  const showGestureHud = (type: 'volume' | 'brightness', value: number) => {
    setGestureHud({ type, value });
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
  };

  const scheduleHideHud = () => {
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setGestureHud(null);
      hudTimerRef.current = null;
    }, 850);
  };

  const applyVolume = (nextRaw: number) => {
    const clamped = Math.max(0, Math.min(1, nextRaw));
    setVolume(clamped);
    if (clamped > 0 && isMuted) {
      setIsMuted(false);
    }
    if (htmlVideoRef.current && hasNativeVideo) {
      htmlVideoRef.current.volume = clamped;
      htmlVideoRef.current.muted = clamped === 0;
    }
    if (youTubeId) {
      sendYouTubeCommand('setVolume', [Math.round(clamped * 100)]);
      if (clamped > 0) {
        sendYouTubeCommand('unMute');
      } else {
        sendYouTubeCommand('mute');
      }
    }
    return clamped;
  };

  const handleStageTouchStart = (
    e: React.TouchEvent<HTMLElement>,
    forcedSide?: 'left' | 'right'
  ) => {
    if (e.touches.length !== 1) {
      gestureRef.current = null;
      return;
    }
    const touch = e.touches[0];
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const side: 'left' | 'right' =
      forcedSide ?? (touch.clientX - rect.left < rect.width / 2 ? 'left' : 'right');
    gestureRef.current = {
      side,
      startX: touch.clientX,
      startY: touch.clientY,
      startValue: side === 'left' ? brightness : isMuted ? 0 : volume,
      stageHeight: rect.height,
      active: false,
      moved: false,
    };
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const g = gestureRef.current;
    if (!g || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = g.startY - touch.clientY; // positive when swiping UP

    if (!g.active) {
      if (Math.abs(dy) < 10 && Math.abs(dx) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx) * 1.15) {
        g.active = true;
        g.moved = true;
      } else {
        // Horizontal drag — ignore for vertical volume/brightness gesture
        gestureRef.current = null;
        return;
      }
    }

    const dragSpan = Math.max(180, Math.min(340, g.stageHeight * 0.6));
    const delta = dy / dragSpan;

    if (g.side === 'right') {
      const nextVol = applyVolume(g.startValue + delta);
      showGestureHud('volume', nextVol);
    } else {
      const nextBright = Math.max(0.2, Math.min(1.4, g.startValue + delta * 1.2));
      setBrightness(nextBright);
      showGestureHud('brightness', nextBright);
    }
  };

  const handleStageTouchEnd = () => {
    const g = gestureRef.current;
    gestureRef.current = null;
    if (g?.active) {
      scheduleHideHud();
    }
  };

  const handleStageTouchCancel = () => {
    const wasActive = gestureRef.current?.active;
    gestureRef.current = null;
    if (wasActive) {
      scheduleHideHud();
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const el = containerRef.current as HTMLDivElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  const activeChapter = [...item.chapters]
    .reverse()
    .find((ch) => currentTime >= ch.startTime);

  const activeSubtitle = item.subtitles.find(
    (cue) => currentTime >= cue.startTime && currentTime <= cue.endTime
  );

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Reproduzindo ${item.title}`}
      className="fixed inset-0 z-50 bg-[#050507] flex flex-col"
    >
      {/* Player Top Bar */}
      <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#08080A]/95 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-medium text-[#E5A93B] whitespace-nowrap shrink-0">
            {formatCategoryLabel(item.category)}
          </span>
          <span className="text-[#A19E97]" aria-hidden="true">
            ·
          </span>
          <h2 className="font-editorial text-base sm:text-lg font-semibold text-[#F5F3EF] truncate">
            {item.title}
          </h2>
          {activeChapter && (
            <span className="hidden md:inline text-xs text-[#A19E97] truncate">
              — {activeChapter.title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onToggleLike && (
            <button
              type="button"
              onClick={() => onToggleLike(item)}
              aria-label={isLiked ? 'Remover curtida' : 'Curtir vídeo'}
              aria-pressed={isLiked}
              title={isLiked ? 'Curtido' : 'Curtir'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer min-h-[36px] ${
                isLiked
                  ? 'bg-[#E5A93B]/20 border-[#E5A93B]/60 text-[#E5A93B]'
                  : 'bg-[#18181D] hover:bg-[#23232A] border-white/10 text-[#D2CEC5] hover:text-[#F5F3EF]'
              }`}
            >
              <ThumbsUp
                className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span className="tabular-nums">{likesCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-medium text-[#D2CEC5] hover:text-[#F5F3EF] transition-colors cursor-pointer min-h-[36px]"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? 'Normal' : 'Tela cheia'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSidebar((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-medium text-[#D2CEC5] transition-colors cursor-pointer min-h-[36px]"
          >
            <ListVideo className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
            <span className="hidden sm:inline">Capítulos e Fila</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar reprodutor"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-medium text-[#F5F3EF] transition-colors cursor-pointer min-h-[36px]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Fechar</span>
          </button>
        </div>
      </div>

      {/* Main Viewport + Optional Chapter Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Stage */}
        <div className="relative flex-1 flex flex-col bg-black min-w-0">
          <div
            ref={stageRef}
            className="relative flex-1 flex items-center justify-center overflow-hidden touch-none select-none bg-black"
            onTouchStart={(e) => handleStageTouchStart(e)}
            onTouchMove={handleStageTouchMove}
            onTouchEnd={handleStageTouchEnd}
            onTouchCancel={handleStageTouchCancel}
          >
            {/* Media Layer (filter only applied when boosting brightness > 100% so dimming never interferes with iframe fullscreen) */}
            <div
              className={
                youTubeId && item.category !== 'Shorts'
                  ? 'relative w-full aspect-video max-h-full flex items-center justify-center'
                  : 'relative w-full h-full flex items-center justify-center'
              }
              style={brightness > 1 ? { filter: `brightness(${brightness})` } : undefined}
            >
              {youTubeId ? (
                <iframe
                  ref={iframeRef}
                  src={`https://www.youtube.com/embed/${youTubeId}?autoplay=1&rel=0&enablejsapi=1`}
                  title={item.title}
                  className="w-full h-full border-0"
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              ) : hasNativeVideo ? (
                <video
                  ref={htmlVideoRef}
                  src={item.videoUrl}
                  playsInline
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget;
                    if (vid.duration && Number.isFinite(vid.duration)) {
                      setDuration(vid.duration);
                    }
                    if (initialTime > 0 && initialTime < vid.duration) {
                      vid.currentTime = initialTime;
                    }
                  }}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onEnded={() => setIsPlaying(false)}
                  onError={() => setVideoLoadFailed(true)}
                  onClick={() => setIsPlaying((p) => !p)}
                  className="w-full h-full object-contain bg-black cursor-pointer"
                />
              ) : (
                <div
                  className="relative w-full h-full flex items-center justify-center cursor-pointer"
                  onClick={() => setIsPlaying((p) => !p)}
                >
                  <canvas
                    ref={canvasRef}
                    width={1280}
                    height={720}
                    className="w-full h-full object-cover"
                  />

                  {/* Top-left Scripture Overlay when chapter starts */}
                  {activeChapter?.verse && (
                    <div className="absolute top-6 left-6 max-w-sm px-4 py-2.5 rounded-lg bg-[#08080A]/75 backdrop-blur-sm border border-white/10 pointer-events-none">
                      <p className="text-xs font-medium text-[#E5A93B]">
                        {activeChapter.title}
                      </p>
                      <p className="text-xs text-[#D2CEC5] mt-0.5">
                        Referência: {activeChapter.verse}
                      </p>
                    </div>
                  )}

                  {/* Center Pause Indicator */}
                  {!isPlaying && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <div className="w-16 h-16 rounded-full bg-[#E5A93B] text-[#08080A] flex items-center justify-center shadow-xl">
                        <Play className="w-7 h-7 fill-current ml-0.5" aria-hidden="true" />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Edge-safe vertical touch gesture rails for YouTube embeds
                  (transparent capture strips bubbling to stageRef; leaves center play button,
                   top-right actions, and bottom bar including fullscreen 100% clear) */}
              {youTubeId && (
                <>
                  <div
                    aria-hidden="true"
                    className="absolute left-0 top-14 bottom-20 w-[22%] z-10 touch-none [@media(pointer:fine)]:pointer-events-none"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute right-0 top-14 bottom-20 w-[22%] z-10 touch-none [@media(pointer:fine)]:pointer-events-none"
                  />
                </>
              )}
            </div>

            {/* Smooth dimming layer when brightness < 100% (never alters iframe stacking context) */}
            {brightness < 1 && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-black pointer-events-none z-[15]"
                style={{ opacity: Math.max(0, Math.min(0.8, 1 - brightness)) }}
              />
            )}

            {/* Touch Gesture HUD (Volume / Brightness) — outside brightness filter */}
            {gestureHud && (
              <div
                aria-live="polite"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none px-5 py-4 rounded-2xl bg-[#08080A]/85 backdrop-blur-md border border-white/15 flex flex-col items-center gap-2.5 min-w-[140px] shadow-2xl"
              >
                {gestureHud.type === 'volume' ? (
                  gestureHud.value === 0 ? (
                    <VolumeX className="w-6 h-6 text-[#E5A93B]" aria-hidden="true" />
                  ) : gestureHud.value < 0.5 ? (
                    <Volume1 className="w-6 h-6 text-[#E5A93B]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-6 h-6 text-[#E5A93B]" aria-hidden="true" />
                  )
                ) : gestureHud.value < 0.7 ? (
                  <SunDim className="w-6 h-6 text-[#E5A93B]" aria-hidden="true" />
                ) : (
                  <Sun className="w-6 h-6 text-[#E5A93B]" aria-hidden="true" />
                )}

                <div className="flex items-center justify-between w-full gap-4 text-xs font-medium text-[#D2CEC5]">
                  <span>{gestureHud.type === 'volume' ? 'Volume' : 'Brilho'}</span>
                  <span className="tabular-time text-[#F5F3EF] font-semibold">
                    {Math.round(gestureHud.value * 100)}%
                  </span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#E5A93B] transition-[width] duration-75"
                    style={{
                      width: `${
                        gestureHud.type === 'volume'
                          ? Math.round(gestureHud.value * 100)
                          : Math.round(((gestureHud.value - 0.2) / 1.2) * 100)
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Synchronized Portuguese Subtitles (CC) */}
            {!youTubeId && showCaptions && activeSubtitle && (
              <div className="absolute bottom-6 left-1/2 -translate-x-1/2 max-w-2xl w-[90%] text-center pointer-events-none px-4">
                <span className="inline-block px-4 py-2 rounded-lg bg-[#08080A]/85 text-[#F5F3EF] text-sm sm:text-base font-medium leading-snug shadow-lg">
                  {activeSubtitle.text}
                </span>
              </div>
            )}
          </div>

          {/* Transport Controls (Hidden for YouTube embed since YouTube provides its own controls) */}
          {!youTubeId && (
            <div className="px-4 sm:px-6 py-3 bg-[#08080A]/95 border-t border-white/[0.08] space-y-2.5 shrink-0">
              {/* Interactive Scrub Bar */}
              <div className="relative flex items-center gap-3">
                <span className="tabular-time text-xs text-[#D2CEC5] w-12 shrink-0">
                  {formatTimecode(currentTime)}
                </span>

                <div className="relative flex-1 h-5 flex items-center">
                  <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-[#E5A93B]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  {/* Chapter tick markers */}
                  {item.chapters.map((ch) => {
                    const leftPct = duration > 0 ? (ch.startTime / duration) * 100 : 0;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => seekTo(ch.startTime)}
                        title={ch.title}
                        aria-label={`Ir para capítulo ${ch.title}`}
                        className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#F5F3EF]/80 hover:bg-[#E5A93B] cursor-pointer"
                        style={{ left: `${leftPct}%` }}
                      />
                    );
                  })}
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.5}
                    value={currentTime}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    aria-label="Progresso do vídeo"
                    className="absolute inset-0 w-full opacity-0 cursor-pointer"
                  />
                </div>

                <span className="tabular-time text-xs text-[#A19E97] w-12 text-right shrink-0">
                  {formatTimecode(duration)}
                </span>
              </div>

              {/* Control Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                    className="w-10 h-10 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] text-[#08080A] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => seekTo(currentTime - 10)}
                    aria-label="Voltar 10 segundos"
                    className="px-2.5 h-10 rounded-lg hover:bg-white/[0.08] text-[#D2CEC5] hover:text-[#F5F3EF] inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>10s</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => seekTo(currentTime + 10)}
                    aria-label="Avançar 10 segundos"
                    className="px-2.5 h-10 rounded-lg hover:bg-white/[0.08] text-[#D2CEC5] hover:text-[#F5F3EF] inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" aria-hidden="true" />
                    <span>10s</span>
                  </button>

                  {/* Volume Control */}
                  <div className="flex items-center gap-2 pl-2">
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
                      className="w-9 h-9 rounded-lg hover:bg-white/[0.08] text-[#D2CEC5] flex items-center justify-center cursor-pointer"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setVolume(val);
                        if (val > 0 && isMuted) setIsMuted(false);
                      }}
                      aria-label="Volume"
                      className="hidden sm:block w-20 accent-[#E5A93B] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Right Controls */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCaptions((c) => !c)}
                    className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      showCaptions
                        ? 'bg-[#E5A93B]/15 border-[#E5A93B]/50 text-[#E5A93B]'
                        : 'bg-transparent border-white/10 text-[#A19E97] hover:text-[#F5F3EF]'
                    }`}
                  >
                    <Captions className="w-4 h-4" aria-hidden="true" />
                    <span>Legendas</span>
                  </button>

                  <select
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    aria-label="Velocidade de reprodução"
                    className="h-9 px-2.5 rounded-lg bg-[#18181D] border border-white/10 text-xs font-medium text-[#D2CEC5] cursor-pointer"
                  >
                    <option value={0.75}>0.75x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.25}>1.25x</option>
                    <option value={1.5}>1.5x</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                    className="w-9 h-9 rounded-lg hover:bg-white/[0.08] text-[#D2CEC5] flex items-center justify-center cursor-pointer"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Chapters & Up Next Sidebar */}
        {showSidebar && (
          <aside className="hidden lg:flex w-80 xl:w-96 flex-col bg-[#0E0E12] border-l border-white/[0.08] overflow-y-auto shrink-0">
            <div className="p-5 border-b border-white/[0.06] space-y-1.5">
              <p className="text-xs font-medium text-[#E5A93B]">
                {item.directorOrMinister}
              </p>
              <p className="text-xs text-[#A19E97] leading-relaxed">
                “{item.scriptureText}” ({item.scriptureRef})
              </p>
            </div>

            {item.chapters.length > 0 && (
              <div className="p-5 border-b border-white/[0.06] space-y-3">
                <h3 className="text-xs font-semibold text-[#D2CEC5]">
                  Capítulos ({item.chapters.length})
                </h3>
                <div className="space-y-1.5">
                  {item.chapters.map((ch, idx) => {
                    const isCurrent = activeChapter?.id === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          seekTo(ch.startTime);
                          setIsPlaying(true);
                        }}
                        className={`w-full px-3 py-2.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#E5A93B]/15 text-[#F5F3EF] border border-[#E5A93B]/40'
                            : 'hover:bg-white/[0.04] text-[#A19E97] border border-transparent'
                        }`}
                      >
                        <span className="text-xs font-medium truncate">
                          {idx + 1}. {ch.title}
                        </span>
                        <span className="tabular-time text-[11px] shrink-0">
                          {formatTimecode(ch.startTime)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Up Next */}
            <div className="p-5 space-y-3">
              <h3 className="text-xs font-semibold text-[#D2CEC5]">
                Próximos para Assistir
              </h3>
              <div className="space-y-2.5">
                {upNextItems.slice(0, 4).map((nextItem) => (
                  <button
                    key={nextItem.id}
                    type="button"
                    onClick={() => onSelectMedia(nextItem)}
                    className="w-full p-3 rounded-xl bg-[#16161B] hover:bg-[#1E1E25] border border-white/[0.06] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-[#E5A93B] font-medium">
                        {formatCategoryLabel(nextItem.category)} · {nextItem.durationLabel}
                      </p>
                      <p className="text-sm font-medium text-[#F5F3EF] truncate mt-0.5">
                        {nextItem.title}
                      </p>
                    </div>
                    <ChevronRight
                      className="w-4 h-4 text-[#A19E97] shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
