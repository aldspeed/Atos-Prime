import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Play, ThumbsUp } from 'lucide-react';
import { MediaItem } from '../types/media';
import { EditorialPoster } from './EditorialPoster';
import { formatCategoryLabel, formatTimecode } from '../utils/formatters';

interface MediaCardProps {
  item: MediaItem;
  inWatchlist: boolean;
  isLiked?: boolean;
  likesCount?: number;
  progressSeconds?: number;
  isVertical?: boolean;
  onPlay: (item: MediaItem, startTime?: number) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (id: string) => void;
  onToggleLike?: (item: MediaItem) => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  inWatchlist,
  isLiked = false,
  likesCount = 0,
  progressSeconds,
  isVertical = false,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  onToggleLike,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [item.imageUrl]);

  const progressRatio =
    progressSeconds && item.durationSeconds > 0
      ? Math.min(1, Math.max(0, progressSeconds / item.durationSeconds))
      : 0;

  return (
    <article className="group flex flex-col bg-[#111115] rounded-xl overflow-hidden border border-white/[0.07] hover:border-white/[0.16] transition-colors duration-200">
      {/* Media Frame */}
      <div
        className={`relative w-full overflow-hidden bg-[#18181D] ${
          isVertical ? 'aspect-[9/16]' : 'aspect-[4/3]'
        }`}
      >
        <button
          type="button"
          onClick={() => onOpenDetails(item)}
          className="block w-full h-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#E5A93B]"
          aria-label={`Ver detalhes de ${item.title}`}
        >
          {item.imageUrl && !imgError ? (
            <img
              src={item.imageUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full transition-transform duration-300 ease-out group-hover:scale-[1.03]">
              <EditorialPoster
                title={item.title}
                scriptureRef={item.scriptureRef}
                motif={item.posterMotif}
                accentHex={item.accentHex}
                compact
              />
            </div>
          )}

          {/* Subtle bottom gradient for play icon legibility */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#08080A]/80 via-transparent to-transparent opacity-60 group-hover:opacity-80 transition-opacity duration-200"
          />
        </button>

        {/* Direct Play Button Overlay */}
        <button
          type="button"
          onClick={() => onPlay(item, progressSeconds)}
          aria-label={`Assistir ${item.title}`}
          className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#08080A]/85 hover:bg-[#E5A93B] text-[#F5F3EF] hover:text-[#08080A] border border-white/15 hover:border-[#E5A93B] text-xs font-semibold transition-colors duration-200 cursor-pointer min-h-[36px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
        >
          <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
          <span>{progressRatio > 0.02 ? 'Retomar' : 'Assistir'}</span>
        </button>

        {/* Watchlist Toggle */}
        <button
          type="button"
          onClick={() => onToggleWatchlist(item.id)}
          aria-label={
            inWatchlist
              ? `Remover ${item.title} da Minha Lista`
              : `Adicionar ${item.title} à Minha Lista`
          }
          className="absolute top-3 right-3 w-9 h-9 rounded-lg bg-[#08080A]/80 hover:bg-[#18181D] border border-white/15 flex items-center justify-center text-[#F5F3EF] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
        >
          {inWatchlist ? (
            <Check className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
          ) : (
            <Bookmark className="w-4 h-4 text-[#D2CEC5]" aria-hidden="true" />
          )}
        </button>

        {/* Resume Progress Track */}
        {progressRatio > 0.01 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
            <div
              className="h-full bg-[#E5A93B]"
              style={{ width: `${Math.round(progressRatio * 100)}%` }}
            />
          </div>
        )}
      </div>

      {/* Card Body: Unboxed Metadata & Typography */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs text-[#A19E97]">
            <span className="text-[#E5A93B] font-medium">{formatCategoryLabel(item.category)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-time">{item.durationLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{item.year}</span>
          </div>

          <button
            type="button"
            onClick={() => onOpenDetails(item)}
            className="text-left block w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
          >
            <h3 className="font-editorial text-lg font-semibold text-[#F5F3EF] group-hover:text-[#E5A93B] transition-colors duration-200 leading-snug line-clamp-1">
              {item.title}
            </h3>
          </button>

          <p className="text-sm text-[#A19E97] leading-relaxed line-clamp-2">
            {item.subtitle}
          </p>
        </div>

        <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs text-[#A19E97]">
          <span className="truncate">{item.directorOrMinister}</span>
          <div className="flex items-center gap-2 shrink-0">
            {progressSeconds && progressSeconds > 0 && (
              <span className="tabular-time text-[#E5A93B]">
                em {formatTimecode(progressSeconds)}
              </span>
            )}
            {onToggleLike && (
              <button
                type="button"
                onClick={() => onToggleLike(item)}
                aria-label={
                  isLiked
                    ? `Remover curtida de ${item.title}`
                    : `Curtir ${item.title}`
                }
                aria-pressed={isLiked}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer min-h-[28px] ${
                  isLiked
                    ? 'bg-[#E5A93B]/15 border-[#E5A93B]/50 text-[#E5A93B]'
                    : 'bg-transparent hover:bg-white/[0.06] border-white/10 text-[#D2CEC5] hover:text-[#F5F3EF]'
                }`}
              >
                <ThumbsUp
                  className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span className="tabular-nums">{likesCount}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
