import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Pause,
  Play,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MediaItem } from '../types/media';
import { EditorialPoster } from './EditorialPoster';
import { extractYouTubeId } from '../utils/formatters';

interface ShortsPlayerProps {
  items: MediaItem[];
  watchlist: string[];
  likedIds: string[];
  localLikesMap: Record<string, number>;
  pausedByModal: boolean;
  onToggleWatchlist: (id: string) => void;
  onToggleLike: (item: MediaItem) => void;
  initialItemId?: string | null;
  sessionKey: number;
}

function shuffleArray<T extends { id: string }>(
  list: T[],
  avoidFirstId?: string
): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (avoidFirstId && copy.length > 1 && copy[0].id === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (copy.length - 1));
    [copy[0], copy[swapIdx]] = [copy[swapIdx], copy[0]];
  }
  return copy;
}

export const ShortsPlayer: React.FC<ShortsPlayerProps> = ({
  items,
  watchlist,
  likedIds,
  localLikesMap,
  pausedByModal,
  onToggleWatchlist,
  onToggleLike,
  initialItemId,
  sessionKey,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const itemsRef = useRef<MediaItem[]>(items);
  itemsRef.current = items;
  const isMutedRef = useRef<boolean>(false);
  const poolRef = useRef<MediaItem[]>([]);
  const swipeYRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    locked: 'vertical' | 'horizontal' | null;
  } | null>(null);

  const [historyIds, setHistoryIds] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  isMutedRef.current = isMuted;
  const [videoFailedId, setVideoFailedId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  // Initialize randomized history on entry to the Shorts tab
  useEffect(() => {
    const latestItems = itemsRef.current;
    if (latestItems.length === 0) {
      setHistoryIds([]);
      setHistoryIndex(0);
      poolRef.current = [];
      return;
    }

    const shuffled = shuffleArray(latestItems);
    let first = shuffled[0];
    if (initialItemId) {
      const picked = latestItems.find((i) => i.id === initialItemId);
      if (picked) {
        first = picked;
      }
    }
    poolRef.current = shuffled.filter((i) => i.id !== first.id);

    setHistoryIds([first.id]);
    setHistoryIndex(0);
    setIsPlaying(true);
    setVideoFailedId(null);
    setDragOffsetY(0);
  }, [sessionKey, initialItemId, items.length]);

  const itemById = useMemo(() => {
    const map = new Map<string, MediaItem>();
    items.forEach((item) => map.set(item.id, item));
    return map;
  }, [items]);

  const currentItemId = historyIds[historyIndex] ?? null;
  const currentItem = currentItemId ? itemById.get(currentItemId) ?? items[0] ?? null : null;

  const youTubeId = useMemo(
    () => (currentItem?.videoUrl ? extractYouTubeId(currentItem.videoUrl) : null),
    [currentItem?.videoUrl]
  );

  const hasNativeVideo = Boolean(
    currentItem?.videoUrl && !youTubeId && videoFailedId !== currentItem.id
  );

  const drawNextRandomItem = useCallback((avoidId?: string): MediaItem | null => {
    const latest = itemsRef.current;
    if (latest.length === 0) return null;
    if (latest.length === 1) return latest[0];

    const validIds = new Set(latest.map((i) => i.id));
    poolRef.current = poolRef.current.filter((i) => validIds.has(i.id));

    if (poolRef.current.length === 0) {
      poolRef.current = shuffleArray(latest, avoidId);
    }

    let next = poolRef.current.shift() ?? latest[0];
    if (next.id === avoidId && latest.length > 1) {
      poolRef.current = shuffleArray(latest, avoidId);
      next = poolRef.current.shift() ?? latest[0];
    }
    return next;
  }, []);

  // Swipe UP (bottom -> top): advance forward in history or pick a new random Short
  const goToNextBySwipe = useCallback(() => {
    setVideoFailedId(null);
    setIsPlaying(true);

    if (historyIndex + 1 < historyIds.length) {
      setHistoryIndex((idx) => idx + 1);
      return;
    }

    const next = drawNextRandomItem(currentItem?.id);
    if (!next) return;

    setHistoryIds((prev) => [...prev, next.id]);
    setHistoryIndex((idx) => idx + 1);
  }, [historyIndex, historyIds.length, drawNextRandomItem, currentItem?.id]);

  // Swipe DOWN (top -> bottom): return to the exact last played Short
  const goToPrevBySwipe = useCallback(() => {
    if (historyIndex <= 0) return;
    setVideoFailedId(null);
    setIsPlaying(true);
    setHistoryIndex((idx) => Math.max(0, idx - 1));
  }, [historyIndex]);

  // Send YouTube postMessage commands
  const sendYouTubeCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }, []);

  const handleYouTubeLoad = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const syncMute = () => {
      try {
        if (isMutedRef.current) {
          win.postMessage(
            JSON.stringify({ event: 'command', func: 'mute', args: [] }),
            '*'
          );
        }
      } catch {
        // Ignore cross-origin postMessage restrictions
      }
    };
    syncMute();
    window.setTimeout(syncMute, 500);
  };

  // Pause/Resume when a modal opens or closes
  useEffect(() => {
    if (youTubeId) {
      if (pausedByModal || !isPlaying) {
        sendYouTubeCommand('pauseVideo');
      } else {
        sendYouTubeCommand('playVideo');
      }
    }
    if (videoRef.current && hasNativeVideo) {
      videoRef.current.muted = isMuted;
      if (pausedByModal || !isPlaying) {
        videoRef.current.pause();
      } else {
        void videoRef.current.play().catch(() => {
          if (videoRef.current && !isMuted) {
            videoRef.current.muted = true;
            setIsMuted(true);
            void videoRef.current.play().catch(() => {
              setIsPlaying(false);
            });
          } else {
            setIsPlaying(false);
          }
        });
      }
    }
  }, [youTubeId, hasNativeVideo, isPlaying, isMuted, pausedByModal, currentItem?.id, sendYouTubeCommand]);

  // Sync mute state to YouTube iframe
  useEffect(() => {
    if (!youTubeId) return;
    sendYouTubeCommand(isMuted ? 'mute' : 'unMute');
  }, [isMuted, youTubeId, sendYouTubeCommand]);

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      swipeYRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeYRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      locked: null,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const state = swipeYRef.current;
    if (!state || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;

    if (!state.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      state.locked = Math.abs(dy) > Math.abs(dx) * 1.15 ? 'vertical' : 'horizontal';
    }

    if (state.locked === 'vertical') {
      const atFirst = historyIndex === 0 && dy > 0;
      const damp = atFirst ? 0.2 : 0.4;
      setDragOffsetY(Math.max(-52, Math.min(52, dy * damp)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>, allowTapToggle = false) => {
    const state = swipeYRef.current;
    swipeYRef.current = null;
    setDragOffsetY(0);

    if (!state) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    const dt = Date.now() - state.startTime;

    if (!state.locked && allowTapToggle && Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 300) {
      if (youTubeId) {
        if (isPlaying) {
          sendYouTubeCommand('pauseVideo');
          setIsPlaying(false);
        } else {
          sendYouTubeCommand('playVideo');
          setIsPlaying(true);
        }
      } else {
        setIsPlaying((p) => !p);
      }
      return;
    }

    if (state.locked !== 'vertical') return;

    // Bottom-to-top swipe (dy < -50): new video
    if (dy < -50) {
      goToNextBySwipe();
    } else if (dy > 50) {
      // Top-to-bottom swipe (dy > 50): last played video
      goToPrevBySwipe();
    }
  };

  const handleTouchCancel = () => {
    swipeYRef.current = null;
    setDragOffsetY(0);
  };

  if (!currentItem) {
    return null;
  }

  const inWatchlist = watchlist.includes(currentItem.id);
  const isLiked = likedIds.includes(currentItem.id);
  const likesCount =
    currentItem.id.startsWith('local-')
      ? localLikesMap[currentItem.id] ?? currentItem.likesCount ?? 0
      : currentItem.likesCount ?? 0;

  // Keep current Short looping until the user swipes up (new video) or down (previous video)
  const youtubeEmbedUrl = youTubeId
    ? `https://www.youtube.com/embed/${youTubeId}?autoplay=1&loop=1&playlist=${youTubeId}&rel=0&playsinline=1&enablejsapi=1&modestbranding=1&origin=${encodeURIComponent(
        window.location.origin
      )}`
    : null;

  return (
    <section
      aria-label="Shorts"
      className="max-w-[1360px] mx-auto w-full px-4 sm:px-8 pt-5 pb-10 flex flex-col items-center gap-3 select-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={(e) =>
        handleTouchEnd(
          e,
          Boolean((e.target as HTMLElement | null)?.dataset?.shortsOverlay)
        )
      }
      onTouchCancel={handleTouchCancel}
    >
      {/* Minimal Header (no next/prev/shuffle buttons) */}
      <div className="w-full max-w-[460px] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#F5F3EF] truncate">
            Shorts
          </h2>
          <p className="text-xs text-[#A19E97]">
            Deslize para cima para novo vídeo · para baixo para o anterior
          </p>
        </div>
      </div>

      {/* Main Vertical Shorts Stage + Non-Navigation Actions (Like, Sound, Play, Watchlist) */}
      <div className="w-full flex items-center justify-center gap-3 sm:gap-5">
        <div
          className={`relative w-full max-w-[400px] h-[calc(100svh-14rem)] min-h-[460px] max-h-[760px] rounded-2xl overflow-hidden bg-black border border-white/10 shadow-2xl flex items-center justify-center overscroll-contain ${
            dragOffsetY === 0 ? 'transition-transform duration-200 ease-out' : ''
          }`}
          style={dragOffsetY !== 0 ? { transform: `translateY(${dragOffsetY}px)` } : undefined}
        >
          {youtubeEmbedUrl ? (
            <iframe
              key={`${currentItem.id}-${sessionKey}-${historyIndex}`}
              ref={iframeRef}
              src={youtubeEmbedUrl}
              title={currentItem.title}
              onLoad={handleYouTubeLoad}
              className="w-full h-full border-0"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
            />
          ) : hasNativeVideo ? (
            <video
              key={`${currentItem.id}-${sessionKey}-${historyIndex}`}
              ref={videoRef}
              src={currentItem.videoUrl}
              autoPlay
              loop
              playsInline
              muted={isMuted}
              onError={() => setVideoFailedId(currentItem.id)}
              onClick={() => setIsPlaying((p) => !p)}
              className="w-full h-full object-cover cursor-pointer"
            />
          ) : (
            <div
              onClick={() => setIsPlaying((p) => !p)}
              className="relative w-full h-full cursor-pointer"
            >
              {currentItem.imageUrl ? (
                <img
                  src={currentItem.imageUrl}
                  alt={currentItem.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <EditorialPoster
                  title={currentItem.title}
                  scriptureRef={currentItem.scriptureRef}
                  motif={currentItem.posterMotif}
                  accentHex={currentItem.accentHex}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
              {!isPlaying && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <div className="w-16 h-16 rounded-full bg-[#E5A93B] text-[#08080A] flex items-center justify-center shadow-xl">
                    <Play className="w-7 h-7 fill-current ml-0.5" aria-hidden="true" />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Full-width vertical swipe capture overlay for YouTube embeds on touch screens
              (keeps bottom 64px YouTube control bar including fullscreen completely clear) */}
          {youtubeEmbedUrl && (
            <div
              aria-hidden="true"
              data-shorts-overlay="true"
              className="absolute inset-x-0 top-0 bottom-16 z-10 touch-none [@media(pointer:fine)]:pointer-events-none"
            />
          )}

          {/* Minimal Bottom Info Gradient (only on native/fallback so YouTube controls stay clear) */}
          {!youtubeEmbedUrl && (
            <div className="absolute inset-x-0 bottom-0 p-4 pt-12 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-none space-y-1">
              <p className="text-xs font-medium text-[#E5A93B]">
                {currentItem.directorOrMinister}
              </p>
              <h3 className="font-editorial text-lg font-semibold text-[#F5F3EF] leading-snug line-clamp-2">
                {currentItem.title}
              </h3>
              {currentItem.synopsis && (
                <p className="text-xs text-[#D2CEC5]/90 line-clamp-2">
                  {currentItem.synopsis}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right Side Actions (Like, Sound, Play/Pause, Save — NO Next/Previous/Shuffle buttons) */}
        <div className="flex flex-col items-center gap-3.5 shrink-0">
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleLike(currentItem)}
              aria-label={isLiked ? 'Remover curtida' : 'Curtir vídeo'}
              aria-pressed={isLiked}
              title={isLiked ? 'Curtido' : 'Curtir'}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                isLiked
                  ? 'bg-[#E5A93B] border-[#E5A93B] text-[#08080A]'
                  : 'bg-[#18181D] hover:bg-[#24242C] border-white/10 text-[#F5F3EF]'
              }`}
            >
              <ThumbsUp
                className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>
            <span className="text-[11px] font-medium text-[#D2CEC5] tabular-nums">
              {likesCount}
            </span>
          </div>

          {!youtubeEmbedUrl && (
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? 'Pausar short' : 'Reproduzir short'}
              title={isPlaying ? 'Pausar' : 'Reproduzir'}
              className="w-11 h-11 rounded-full bg-[#18181D] hover:bg-[#24242C] border border-white/10 text-[#F5F3EF] flex items-center justify-center transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
            title={isMuted ? 'Ativar som' : 'Silenciar'}
            className="w-11 h-11 rounded-full bg-[#18181D] hover:bg-[#24242C] border border-white/10 text-[#F5F3EF] flex items-center justify-center transition-colors cursor-pointer"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleWatchlist(currentItem.id)}
            aria-label={inWatchlist ? 'Remover da Minha Lista' : 'Salvar na Minha Lista'}
            title={inWatchlist ? 'Na Minha Lista' : 'Salvar'}
            className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              inWatchlist
                ? 'bg-[#E5A93B]/15 border-[#E5A93B]/50 text-[#E5A93B]'
                : 'bg-[#18181D] hover:bg-[#24242C] border-white/10 text-[#F5F3EF]'
            }`}
          >
            {inWatchlist ? (
              <Check className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Bookmark className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Caption bar beneath YouTube embeds */}
      {youtubeEmbedUrl && (
        <div className="w-full max-w-[460px] text-center space-y-0.5 px-2">
          <p className="text-sm font-semibold text-[#F5F3EF] line-clamp-1">
            {currentItem.title}
          </p>
          <p className="text-xs text-[#A19E97]">
            {currentItem.directorOrMinister}
          </p>
        </div>
      )}
    </section>
  );
};
