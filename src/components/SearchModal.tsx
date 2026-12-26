import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Search, X } from 'lucide-react';
import { MediaItem } from '../types/media';
import { formatCategoryLabel } from '../utils/formatters';

interface SearchModalProps {
  isOpen: boolean;
  items: MediaItem[];
  onClose: () => void;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  items,
  onClose,
  onPlay,
  onOpenDetails,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 6);
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        formatCategoryLabel(item.category).toLowerCase().includes(q) ||
        item.directorOrMinister.toLowerCase().includes(q) ||
        item.scriptureRef.toLowerCase().includes(q) ||
        item.synopsis.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscar no catálogo"
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#111115] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-white/[0.08]">
          <Search className="w-5 h-5 text-[#E5A93B] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar filme, louvor, pregação ou versículo..."
            className="w-full bg-transparent text-[#F5F3EF] placeholder:text-[#A19E97] text-base focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca"
            className="w-9 h-9 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-white/[0.06]">
          {results.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#A19E97]">
              Nenhum título encontrado para “{query}”. Tente buscar por Filmes, Louvores ou Salmos.
            </div>
          ) : (
            results.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDetails(item);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-xs text-[#E5A93B] font-medium">
                    {formatCategoryLabel(item.category)} · {item.durationLabel} · {item.scriptureRef}
                  </p>
                  <p className="font-editorial text-base font-semibold text-[#F5F3EF] truncate mt-0.5">
                    {item.title}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPlay(item);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18181D] hover:bg-[#E5A93B] text-[#F5F3EF] hover:text-[#08080A] border border-white/10 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Assistir</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
