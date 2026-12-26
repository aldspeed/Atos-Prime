import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Info, Play, ThumbsUp } from 'lucide-react';
import { MediaItem } from '../types/media';
import { EditorialPoster } from './EditorialPoster';
import { formatCategoryLabel } from '../utils/formatters';

interface HeroSectionProps {
  item: MediaItem | null;
  inWatchlist: boolean;
  isLiked?: boolean;
  likesCount?: number;
  resumeTime?: number;
  isHomeOnly?: boolean;
  onPlay: (item: MediaItem, startTime?: number) => void;
  onToggleWatchlist: (id: string) => void;
  onToggleLike?: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
}

const HERO_FALLBACK_IMAGE = '/src/assets/images/hero_evangelico_graca_1797510620366.jpg';

export const HeroSection: React.FC<HeroSectionProps> = ({
  item,
  inWatchlist,
  isLiked = false,
  likesCount = 0,
  resumeTime,
  isHomeOnly = false,
  onPlay,
  onToggleWatchlist,
  onToggleLike,
  onOpenDetails,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [item?.imageUrl]);

  if (!item) {
    return (
      <section
        aria-label="Boas-vindas ao Atos Prime"
        className={`relative w-full ${
          isHomeOnly ? 'min-h-[calc(100vh-9.5rem)]' : 'min-h-[460px] lg:min-h-[540px]'
        } flex items-end overflow-hidden bg-[#08080A] border-b border-white/[0.06]`}
      >
        <div className="absolute inset-0">
          {!imgError ? (
            <img
              src={HERO_FALLBACK_IMAGE}
              alt="Atos Prime"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-center opacity-70"
            />
          ) : (
            <EditorialPoster
              title="Atos Prime"
              scriptureRef="Atos 1:8"
              motif="sanctuary-arch"
              accentHex="#E5A93B"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/70 to-[#08080A]/30"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#08080A]/90 via-[#08080A]/55 to-transparent"
          />
        </div>

        <div className="relative z-10 w-full max-w-[1360px] mx-auto px-5 sm:px-8 pt-20 pb-12 sm:pb-14">
          <div className="max-w-2xl space-y-5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-medium text-[#D2CEC5]">
              <span className="text-[#E5A93B]">Atos Prime</span>
              <span aria-hidden="true">·</span>
              <span>Filmes</span>
              <span aria-hidden="true">·</span>
              <span>Reels</span>
              <span aria-hidden="true">·</span>
              <span>Louvores</span>
              <span aria-hidden="true">·</span>
              <span>Pregações</span>
            </div>

            <h1 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F5F3EF] leading-[1.06]">
              Sua plataforma cristã de vídeos e filmes
            </h1>

            <p className="text-base sm:text-lg text-[#D2CEC5] leading-relaxed max-w-xl">
              O catálogo está pronto para receber seus conteúdos. Acesse a área de manutenção na barra de abas para cadastrar filmes, reels, louvores e pregações.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Destaque principal"
      className={`relative w-full ${
        isHomeOnly
          ? 'min-h-[calc(100vh-9.5rem)]'
          : 'min-h-[540px] lg:min-h-[640px]'
      } flex items-end overflow-hidden bg-[#08080A] border-b border-white/[0.06]`}
    >
      {/* Background visual */}
      <div className="absolute inset-0">
        {item.imageUrl && !imgError ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center opacity-85"
          />
        ) : (
          <EditorialPoster
            title={item.title}
            scriptureRef={item.scriptureRef}
            motif={item.posterMotif}
            accentHex={item.accentHex}
          />
        )}

        {/* Measured cinema scrims for WCAG AA text contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/60 to-[#08080A]/25"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#08080A]/90 via-[#08080A]/45 to-transparent"
        />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 w-full max-w-[1360px] mx-auto px-5 sm:px-8 pt-24 pb-12 sm:pb-16">
        <div className="max-w-2xl space-y-5">
          {/* Unboxed Editorial Kicker & Metadata */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-medium text-[#D2CEC5]">
            <span className="text-[#E5A93B]">Em Destaque</span>
            <span aria-hidden="true">·</span>
            <span>{formatCategoryLabel(item.category)}</span>
            <span aria-hidden="true">·</span>
            <span>{item.year}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-time">{item.durationLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{item.ageRating}</span>
          </div>

          {/* Dominant Fraunces Display Headline */}
          <h1 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F5F3EF] leading-[1.06]">
            {item.title}
          </h1>

          {/* Synopsis */}
          <p className="text-base sm:text-lg text-[#D2CEC5] leading-relaxed max-w-xl">
            {item.synopsis}
          </p>

          {/* Scripture Anchor */}
          <p className="text-sm text-[#A19E97] italic">
            “{item.scriptureText}” — <span className="not-italic text-[#D2CEC5]">{item.scriptureRef}</span>
          </p>

          {/* Action Row */}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onPlay(item, resumeTime)}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] text-[#08080A] font-semibold text-sm sm:text-base transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5F3EF]"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>{resumeTime && resumeTime > 5 ? 'Continuar' : 'Assistir Agora'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleWatchlist(item.id)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#18181D]/90 hover:bg-[#24242B] border border-white/15 text-[#F5F3EF] font-medium text-sm sm:text-base transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
            >
              {inWatchlist ? (
                <>
                  <Check className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
                  <span>Na Minha Lista</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4 text-[#D2CEC5]" aria-hidden="true" />
                  <span>Minha Lista</span>
                </>
              )}
            </button>

            {onToggleLike && (
              <button
                type="button"
                onClick={() => onToggleLike(item)}
                aria-label={isLiked ? 'Remover curtida' : 'Curtir vídeo'}
                aria-pressed={isLiked}
                className={`inline-flex items-center gap-2 px-4 py-3 rounded-lg border font-medium text-sm sm:text-base transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B] ${
                  isLiked
                    ? 'bg-[#E5A93B]/20 border-[#E5A93B]/60 text-[#E5A93B]'
                    : 'bg-[#18181D]/90 hover:bg-[#24242B] border-white/15 text-[#F5F3EF]'
                }`}
              >
                <ThumbsUp
                  className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span className="tabular-nums">{likesCount}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenDetails(item)}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-[#D2CEC5] hover:text-[#F5F3EF] hover:bg-white/[0.06] font-medium text-sm sm:text-base transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
            >
              <Info className="w-4 h-4" aria-hidden="true" />
              <span>Capítulos</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
