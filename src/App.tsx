import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { Shuffle, Trash2, Wrench } from 'lucide-react';
import { GOSPEL_CATALOG } from './catalog';
import { MediaCategory, MediaItem, PosterMotif, WatchProgressRecord } from './types/media';
import { CATALOG_TABS, FilterTab, TopBar } from './components/TopBar';
import { HeroSection } from './components/HeroSection';
import { MediaCard } from './components/MediaCard';
import { DetailModal } from './components/DetailModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { SearchModal } from './components/SearchModal';
import { MaintenanceModal } from './components/MaintenanceModal';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

const STORAGE_WATCHLIST = 'atosprime_watchlist_v1';
const STORAGE_PROGRESS = 'atosprime_progress_v1';

function shuffleWithSeed<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let state = seed >>> 0 || 1;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function App() {
  const catalogSectionRef = useRef<HTMLElement | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudVideos, setCloudVideos] = useState<MediaItem[]>([]);
  const [localSessionVideos, setLocalSessionVideos] = useState<MediaItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_WATCHLIST);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [progressMap, setProgressMap] = useState<Record<string, WatchProgressRecord>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS);
      return raw ? (JSON.parse(raw) as Record<string, WatchProgressRecord>) : {};
    } catch {
      return {};
    }
  });

  const [activeFilter, setActiveFilter] = useState<FilterTab>('Todos');
  const [shuffleSeed, setShuffleSeed] = useState<number>(() =>
    Math.floor(Math.random() * 1_000_000) + 1
  );
  const [selectedDetail, setSelectedDetail] = useState<MediaItem | null>(null);
  const [playingState, setPlayingState] = useState<{
    item: MediaItem;
    startTime: number;
  } | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMaintenanceOpen, setIsMaintenanceOpen] = useState(false);

  // Firebase Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Real-time public Firestore catalog sync (works across Vercel and all devices)
  useEffect(() => {
    const path = 'videos';
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: MediaItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          const rawCategory = String(data.category ?? 'Pregações');
          const normalizedCategory = (
            rawCategory === 'Louvor' ? 'Louvores' : rawCategory
          ) as MediaCategory;
          return {
            id: docSnap.id,
            title: String(data.title ?? ''),
            subtitle: String(data.subtitle ?? ''),
            category: normalizedCategory,
            year: typeof data.year === 'number' ? data.year : new Date().getFullYear(),
            durationLabel: String(data.durationLabel ?? 'Novo'),
            durationSeconds:
              typeof data.durationSeconds === 'number' ? data.durationSeconds : 180,
            ageRating: String(data.ageRating ?? 'Livre'),
            directorOrMinister: String(data.directorOrMinister ?? 'Ministério Atos Prime'),
            scriptureRef: String(data.scriptureRef ?? 'Salmos 119:105'),
            scriptureText: String(
              data.scriptureText ??
                'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.'
            ),
            synopsis: String(data.synopsis ?? ''),
            posterMotif: (data.posterMotif as PosterMotif) ?? 'sanctuary-arch',
            accentHex: String(data.accentHex ?? '#E5A93B'),
            imageUrl:
              typeof data.imageUrl === 'string' && data.imageUrl.trim()
                ? data.imageUrl
                : undefined,
            videoUrl: typeof data.videoUrl === 'string' ? data.videoUrl : undefined,
            isCustom: Boolean(data.isCustom),
            chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
            subtitles: [],
          };
        });
        setCloudVideos(items);
        setCatalogLoading(false);
      },
      (error) => {
        setCatalogLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, []);

  // Persist watchlist
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WATCHLIST, JSON.stringify(watchlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [watchlist]);

  // Persist progress
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(progressMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [progressMap]);

  // Cmd/Ctrl+K shortcut for search
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const allItems = useMemo(
    () => [...localSessionVideos, ...cloudVideos, ...GOSPEL_CATALOG],
    [localSessionVideos, cloudVideos]
  );

  const shuffledItems = useMemo(
    () => shuffleWithSeed(allItems, shuffleSeed),
    [allItems, shuffleSeed]
  );

  const featuredItem = useMemo(
    () => shuffledItems[0] ?? null,
    [shuffledItems]
  );

  const suggestedHomeItems = useMemo(() => {
    if (allItems.length <= 6) return shuffledItems;
    const withoutFeatured = featuredItem
      ? shuffledItems.filter((item) => item.id !== featuredItem.id)
      : shuffledItems;
    return withoutFeatured.slice(0, 6);
  }, [allItems.length, shuffledItems, featuredItem]);

  const continueWatchingItems = useMemo(() => {
    return Object.values(progressMap)
      .filter((rec) => rec.currentTime >= 3 && rec.currentTime < rec.durationSeconds - 3)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((rec) => allItems.find((m) => m.id === rec.mediaId))
      .filter((m): m is MediaItem => Boolean(m));
  }, [progressMap, allItems]);

  const filteredItems = useMemo(() => {
    if (activeFilter === 'Todos') return suggestedHomeItems;
    if (activeFilter === 'Minha Lista') {
      return allItems.filter((item) => watchlist.includes(item.id));
    }
    return allItems.filter((item) => item.category === activeFilter);
  }, [allItems, activeFilter, watchlist, suggestedHomeItems]);

  const reshuffleSuggestions = useCallback(() => {
    setShuffleSeed((prev) => {
      if (allItems.length <= 1) return prev + 1;
      const currentFirstId = shuffleWithSeed(allItems, prev)[0]?.id;
      let next = prev + Math.floor(Math.random() * 99_991) + 1;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const candidateFirstId = shuffleWithSeed(allItems, next)[0]?.id;
        if (candidateFirstId !== currentFirstId) {
          return next;
        }
        next += 7919;
      }
      return next;
    });
  }, [allItems]);

  const hasOpenModal = Boolean(
    selectedDetail || playingState || isSearchOpen || isMaintenanceOpen
  );

  // Rotate random home suggestions every 5 seconds
  useEffect(() => {
    if (activeFilter !== 'Todos' || allItems.length <= 1 || hasOpenModal) {
      return;
    }
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        reshuffleSuggestions();
      }
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [activeFilter, allItems.length, hasOpenModal, reshuffleSuggestions]);

  const handleSelectTab = (tab: FilterTab) => {
    setActiveFilter(tab);
    if (tab === 'Todos') {
      reshuffleSuggestions();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const toggleWatchlist = useCallback((id: string) => {
    setWatchlist((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleProgressUpdate = useCallback(
    (mediaId: string, currentTime: number, durationSeconds: number) => {
      setProgressMap((prev) => ({
        ...prev,
        [mediaId]: {
          mediaId,
          currentTime,
          durationSeconds,
          updatedAt: Date.now(),
        },
      }));
    },
    []
  );

  const handlePlay = useCallback(
    (item: MediaItem, startTime?: number) => {
      const saved = progressMap[item.id]?.currentTime ?? 0;
      const resumeAt = startTime !== undefined ? startTime : saved > 3 ? saved : 0;
      setPlayingState({ item, startTime: resumeAt });
    },
    [progressMap]
  );

  const handleAddLocalVideo = (newItem: MediaItem) => {
    setLocalSessionVideos((prev) => [newItem, ...prev]);
    setWatchlist((prev) => [newItem.id, ...prev]);
    setPlayingState({ item: newItem, startTime: 0 });
  };

  const handleUpdateLocalVideo = useCallback((updatedItem: MediaItem) => {
    setLocalSessionVideos((prev) =>
      prev.map((item) => (item.id === updatedItem.id ? updatedItem : item))
    );
    setSelectedDetail((prev) => (prev?.id === updatedItem.id ? updatedItem : prev));
    setPlayingState((prev) =>
      prev?.item.id === updatedItem.id ? { ...prev, item: updatedItem } : prev
    );
  }, []);

  const handleVideoUpdated = useCallback((updatedItem: MediaItem) => {
    setSelectedDetail((prev) => (prev?.id === updatedItem.id ? updatedItem : prev));
    setPlayingState((prev) =>
      prev?.item.id === updatedItem.id ? { ...prev, item: updatedItem } : prev
    );
  }, []);

  const handleVideoDeleted = useCallback((deletedId: string) => {
    if (deletedId.startsWith('local-')) {
      setLocalSessionVideos((prev) => prev.filter((item) => item.id !== deletedId));
    }
    setWatchlist((prev) => prev.filter((id) => id !== deletedId));
    setProgressMap((prev) => {
      if (!(deletedId in prev)) return prev;
      const next = { ...prev };
      delete next[deletedId];
      return next;
    });
    setSelectedDetail((prev) => (prev?.id === deletedId ? null : prev));
    setPlayingState((prev) => (prev?.item.id === deletedId ? null : prev));
  }, []);

  const upNextItems = useMemo(() => {
    if (!playingState) return [];
    return allItems.filter((m) => m.id !== playingState.item.id);
  }, [allItems, playingState]);

  const isShortsView = activeFilter === 'Shorts';

  return (
    <div className="min-h-screen flex flex-col bg-[#08080A] text-[#F5F3EF]">
      <TopBar
        activeTab={activeFilter}
        onSelectTab={handleSelectTab}
        onOpenSearch={() => setIsSearchOpen(true)}
      />

      {/* Mobile / Tablet Tabs Strip (non-sticky so sticky height remains <= 15% of viewport) */}
      <div className="lg:hidden border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto">
        {CATALOG_TABS.map((tab) => {
          const isActive = activeFilter === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleSelectTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-[#E5A93B] text-[#08080A] font-semibold'
                  : 'text-[#A19E97] hover:text-[#F5F3EF]'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      <main className="flex-1">
        {/* Dominant Hero Focal Anchor */}
        <HeroSection
          item={featuredItem}
          inWatchlist={featuredItem ? watchlist.includes(featuredItem.id) : false}
          resumeTime={featuredItem ? progressMap[featuredItem.id]?.currentTime : undefined}
          onPlay={handlePlay}
          onToggleWatchlist={toggleWatchlist}
          onOpenDetails={setSelectedDetail}
          onOpenMaintenance={() => setIsMaintenanceOpen(true)}
        />

        {/* Continue Watching Section (only visible with active watch history) */}
        {continueWatchingItems.length > 0 && (
          <section
            aria-label="Continuar assistindo"
            className="max-w-[1360px] mx-auto px-5 sm:px-8 pt-12 pb-4 space-y-6"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5F3EF]">
                  Continuar Assistindo
                </h2>
                <p className="text-sm text-[#A19E97] mt-1">
                  Retome exatamente do ponto onde você parou.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProgressMap({})}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#A19E97] hover:text-[#F5F3EF] hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Limpar histórico</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {continueWatchingItems.slice(0, 3).map((item) => (
                <MediaCard
                  key={`resume-${item.id}`}
                  item={item}
                  inWatchlist={watchlist.includes(item.id)}
                  progressSeconds={progressMap[item.id]?.currentTime}
                  onPlay={handlePlay}
                  onOpenDetails={setSelectedDetail}
                  onToggleWatchlist={toggleWatchlist}
                />
              ))}
            </div>
          </section>
        )}

        {/* Primary Catalog & Maintenance Bar */}
        <section
          ref={catalogSectionRef}
          id="catalogo"
          aria-label="Catálogo Atos Prime"
          className="max-w-[1360px] mx-auto px-5 sm:px-8 py-14 space-y-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-1.5">
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5F3EF]">
                {activeFilter === 'Minha Lista'
                  ? 'Minha Lista Salva'
                  : activeFilter === 'Todos'
                  ? 'Sugestões para Você'
                  : activeFilter}
              </h2>
              <p className="text-sm text-[#A19E97]">
                {activeFilter === 'Todos'
                  ? 'Sugestões aleatórias atualizadas automaticamente a cada 5 segundos.'
                  : 'Filmes de fé, shorts edificantes, louvor, pregações e conteúdos cristãos.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {activeFilter === 'Todos' && allItems.length > 1 && (
                <button
                  type="button"
                  onClick={reshuffleSuggestions}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-semibold text-[#F5F3EF] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                >
                  <Shuffle className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                  <span>Novas sugestões</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMaintenanceOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-semibold text-[#F5F3EF] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
              >
                <Wrench className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                <span>Manutenção</span>
              </button>
            </div>
          </div>

          {catalogLoading ? (
            <div className="py-16 px-6 text-center rounded-2xl bg-[#111115] border border-white/[0.07]">
              <p className="text-sm text-[#A19E97]">Carregando catálogo...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-16 px-6 text-center rounded-2xl bg-[#111115] border border-white/[0.07] space-y-4">
              {allItems.length === 0 ? (
                <>
                  <p className="font-editorial text-xl text-[#F5F3EF]">
                    Nenhum vídeo cadastrado ainda
                  </p>
                  <p className="text-sm text-[#A19E97] max-w-md mx-auto">
                    O catálogo do Atos Prime está pronto. Entre na área de Manutenção para cadastrar filmes, shorts, louvores ou pregações na nuvem.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsMaintenanceOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
                  >
                    <Wrench className="w-4 h-4" aria-hidden="true" />
                    <span>Abrir Manutenção</span>
                  </button>
                </>
              ) : activeFilter === 'Minha Lista' ? (
                <>
                  <p className="font-editorial text-xl text-[#F5F3EF]">
                    Sua lista ainda está vazia
                  </p>
                  <p className="text-sm text-[#A19E97] max-w-md mx-auto">
                    Salve filmes, shorts ou pregações clicando no ícone de marcador para assistir quando desejar.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('Todos')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E5A93B] text-[#08080A] font-semibold text-sm cursor-pointer"
                  >
                    <span>Explorar catálogo</span>
                  </button>
                </>
              ) : (
                <>
                  <p className="font-editorial text-xl text-[#F5F3EF]">
                    Nenhum vídeo na aba {activeFilter}
                  </p>
                  <p className="text-sm text-[#A19E97] max-w-md mx-auto">
                    Você pode cadastrar um novo conteúdo nesta categoria pela área de Manutenção.
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsMaintenanceOpen(true)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E5A93B] text-[#08080A] font-semibold text-sm cursor-pointer"
                    >
                      <span>Adicionar em Manutenção</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectTab('Todos')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-[#F5F3EF] font-medium text-sm cursor-pointer"
                    >
                      <span>Ver todos</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              className={
                isShortsView
                  ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5'
                  : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
              }
            >
              {filteredItems.map((item) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  inWatchlist={watchlist.includes(item.id)}
                  progressSeconds={progressMap[item.id]?.currentTime}
                  isVertical={isShortsView}
                  onPlay={handlePlay}
                  onOpenDetails={setSelectedDetail}
                  onToggleWatchlist={toggleWatchlist}
                />
              ))}
            </div>
          )}

          {activeFilter === 'Todos' && !catalogLoading && allItems.length > 6 && (
            <div className="pt-10 border-t border-white/[0.06] space-y-6">
              <div className="space-y-1">
                <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-[#F5F3EF]">
                  Catálogo Completo
                </h3>
                <p className="text-sm text-[#A19E97]">
                  Todos os títulos disponíveis no Atos Prime.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {allItems.map((item) => (
                  <MediaCard
                    key={`all-${item.id}`}
                    item={item}
                    inWatchlist={watchlist.includes(item.id)}
                    progressSeconds={progressMap[item.id]?.currentTime}
                    onPlay={handlePlay}
                    onOpenDetails={setSelectedDetail}
                    onToggleWatchlist={toggleWatchlist}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/[0.06] bg-[#08080A]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A19E97]">
          <div className="flex items-center gap-3">
            <span className="font-editorial text-base font-bold text-[#F5F3EF]">
              Atos Prime
            </span>
            <span aria-hidden="true">·</span>
            <span>Filmes, shorts, louvor e pregações para edificação cristã.</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleSelectTab('Filmes')}
              className="hover:text-[#F5F3EF] transition-colors cursor-pointer"
            >
              Filmes
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('Shorts')}
              className="hover:text-[#F5F3EF] transition-colors cursor-pointer"
            >
              Shorts
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('Louvores')}
              className="hover:text-[#F5F3EF] transition-colors cursor-pointer"
            >
              Louvores
            </button>
            <button
              type="button"
              onClick={() => setIsMaintenanceOpen(true)}
              className="hover:text-[#E5A93B] transition-colors cursor-pointer"
            >
              Manutenção
            </button>
          </div>
        </div>
      </footer>

      {/* Modals & Cinema Player */}
      <DetailModal
        item={selectedDetail}
        inWatchlist={selectedDetail ? watchlist.includes(selectedDetail.id) : false}
        progressSeconds={selectedDetail ? progressMap[selectedDetail.id]?.currentTime : undefined}
        onClose={() => setSelectedDetail(null)}
        onPlay={handlePlay}
        onToggleWatchlist={toggleWatchlist}
      />

      <VideoPlayerModal
        item={playingState?.item ?? null}
        initialTime={playingState?.startTime ?? 0}
        upNextItems={upNextItems}
        onClose={() => setPlayingState(null)}
        onProgressUpdate={handleProgressUpdate}
        onSelectMedia={(next) => handlePlay(next)}
      />

      <SearchModal
        isOpen={isSearchOpen}
        items={allItems}
        onClose={() => setIsSearchOpen(false)}
        onPlay={(item) => handlePlay(item)}
        onOpenDetails={setSelectedDetail}
      />

      <MaintenanceModal
        isOpen={isMaintenanceOpen}
        user={authUser}
        authReady={authReady}
        cloudVideos={cloudVideos}
        localVideos={localSessionVideos}
        onClose={() => setIsMaintenanceOpen(false)}
        onAddLocalVideo={handleAddLocalVideo}
        onUpdateLocalVideo={handleUpdateLocalVideo}
        onVideoUpdated={handleVideoUpdated}
        onVideoDeleted={handleVideoDeleted}
        onPlayVideo={(item) => handlePlay(item)}
      />
    </div>
  );
}
