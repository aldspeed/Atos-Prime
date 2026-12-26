import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Play, ThumbsUp, X } from 'lucide-react';
import { MediaItem } from '../types/media';
import { EditorialPoster } from './EditorialPoster';
import { formatCategoryLabel, formatTimecode } from '../utils/formatters';

interface DetailModalProps {
  item: MediaItem | null;
  inWatchlist: boolean;
  isLiked?: boolean;
  likesCount?: number;
  progressSeconds?: number;
  onClose: () => void;
  onPlay: (item: MediaItem, startTime?: number) => void;
  onToggleWatchlist: (id: string) => void;
  onToggleLike?: (item: MediaItem) => void;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  item,
  inWatchlist,
  isLiked = false,
  likesCount = 0,
  progressSeconds,
  onClose,
  onPlay,
  onToggleWatchlist,
  onToggleLike,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [item?.id, item?.imageUrl]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111115] border border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes"
          className="absolute top-4 right-4 z-20 w-10 h-10 rounded-lg bg-[#08080A]/80 hover:bg-[#18181D] border border-white/15 flex items-center justify-center text-[#F5F3EF] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Top Media Header */}
        <div className="relative aspect-[16/9] w-full bg-[#18181D] overflow-hidden">
          {item.imageUrl && !imgError ? (
            <img
              src={item.imageUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <EditorialPoster
              title={item.title}
              scriptureRef={item.scriptureRef}
              motif={item.posterMotif}
              accentHex={item.accentHex}
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#111115] via-[#111115]/40 to-transparent"
          />

          <div className="absolute bottom-5 left-6 right-6 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#D2CEC5]">
              <span className="text-[#E5A93B] font-semibold">{formatCategoryLabel(item.category)}</span>
              <span aria-hidden="true">·</span>
              <span>{item.year}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-time">{item.durationLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{item.ageRating}</span>
              <span aria-hidden="true">·</span>
              <span>{item.directorOrMinister}</span>
            </div>
            <h2
              id="detail-modal-title"
              className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F3EF]"
            >
              {item.title}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Primary Action Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onPlay(item, progressSeconds);
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] text-[#08080A] font-semibold text-sm transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>
                {progressSeconds && progressSeconds > 5
                  ? `Continuar (${formatTimecode(progressSeconds)})`
                  : 'Assistir Agora'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleWatchlist(item.id)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/10 text-[#F5F3EF] font-medium text-sm transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
            >
              {inWatchlist ? (
                <>
                  <Check className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
                  <span>Salvo na Minha Lista</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4 text-[#D2CEC5]" aria-hidden="true" />
                  <span>Adicionar à Minha Lista</span>
                </>
              )}
            </button>
            {onToggleLike && (
              <button
                type="button"
                onClick={() => onToggleLike(item)}
                aria-label={isLiked ? 'Remover curtida' : 'Curtir vídeo'}
                aria-pressed={isLiked}
                className={`inline-flex items-center gap-2 px-4 py-3 rounded-lg border font-medium text-sm transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] ${
                  isLiked
                    ? 'bg-[#E5A93B]/20 border-[#E5A93B]/60 text-[#E5A93B]'
                    : 'bg-[#18181D] hover:bg-[#222229] border-white/10 text-[#F5F3EF]'
                }`}
              >
                <ThumbsUp
                  className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span className="tabular-nums">{likesCount}</span>
              </button>
            )}
          </div>

          {/* Synopsis & Verse */}
          <div className="space-y-4">
            <p className="text-sm sm:text-base text-[#D2CEC5] leading-relaxed">
              {item.synopsis}
            </p>
            <div className="p-4 rounded-xl bg-[#18181D] border border-white/[0.06]">
              <p className="text-xs font-medium text-[#E5A93B] mb-1">
                Base Bíblica · {item.scriptureRef}
              </p>
              <p className="text-sm text-[#D2CEC5] italic leading-relaxed">
                “{item.scriptureText}”
              </p>
            </div>
          </div>

          {/* Chapters List */}
          {item.chapters.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <h3 className="text-sm font-semibold text-[#F5F3EF]">
                Capítulos e Cenas ({item.chapters.length})
              </h3>
              <div className="divide-y divide-white/[0.06] rounded-xl bg-[#18181D] border border-white/[0.06] overflow-hidden">
                {item.chapters.map((chapter, idx) => (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onPlay(item, chapter.startTime);
                    }}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.04] transition-colors duration-150 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F5F3EF] truncate">
                        {String(idx + 1).padStart(2, '0')}. {chapter.title}
                      </p>
                      {chapter.verse && (
                        <p className="text-xs text-[#A19E97] mt-0.5">
                          {chapter.verse}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="tabular-time text-xs text-[#A19E97]">
                        {formatTimecode(chapter.startTime)}
                      </span>
                      <Play className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
