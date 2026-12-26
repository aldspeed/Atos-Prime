import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { Trash2, Wrench } from 'lucide-react';
import { GOSPEL_CATALOG } from './catalog';
import { MediaCategory, MediaItem, PosterMotif, WatchProgressRecord } from './types/media';
import { CATALOG_TABS, FilterTab, TopBar } from './components/TopBar';
import { HeroSection } from './components/HeroSection';
import { MediaCard } from './components/MediaCard';
import { DetailModal } from './components/DetailModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { SearchModal } from './components/SearchModal';
import { MaintenanceModal } from './components/MaintenanceModal';
import { ShortsPlayer } from './components/ShortsPlayer';
import { formatCategoryLabel } from './utils/formatters';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

const STORAGE_WATCHLIST = 'atosprime_watchlist_v1';
const STORAGE_PROGRESS = 'atosprime_progress_v1';
const STORAGE_LIKED = 'atosprime_liked_v1';
const STORAGE_LOCAL_LIKES = 'atosprime_local_likes_v1';
const STORAGE_LOCAL_VIEWS = 'atosprime_local_views_v1';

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
  const mobileTabRefs = useRef<Partial<Record<FilterTab, HTMLButtonElement | null>>>({});
  const swipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    locked: 'horizontal' | 'vertical' | null;
  } | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);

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

  const [likedIds, setLikedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_LIKED);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [localLikesMap, setLocalLikesMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_LOCAL_LIKES);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  const [localViewsMap, setLocalViewsMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_LOCAL_VIEWS);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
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
  const [shortsViewMode, setShortsViewMode] = useState<'player' | 'grid'>('player');
  const [shortsSessionKey, setShortsSessionKey] = useState(0);
  const [shortsInitialId, setShortsInitialId] = useState<string | null>(null);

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
      orderBy('createdAt', 'desc')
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
          const rawCreatedAt = data.createdAt;
          let createdAtMs: number | undefined;
          if (
            rawCreatedAt &&
            typeof (rawCreatedAt as { toMillis?: () => number }).toMillis === 'function'
          ) {
            createdAtMs = (rawCreatedAt as { toMillis: () => number }).toMillis();
          } else if (rawCreatedAt instanceof Date) {
            createdAtMs = rawCreatedAt.getTime();
          } else if (typeof rawCreatedAt === 'number' && Number.isFinite(rawCreatedAt)) {
            createdAtMs = rawCreatedAt;
          } else if (typeof rawCreatedAt === 'string') {
            const parsed = Date.parse(rawCreatedAt);
            if (Number.isFinite(parsed)) createdAtMs = parsed;
          }
          if (!createdAtMs) {
            const idMatch = /^(?:video|local)-(\d{10,})$/.exec(docSnap.id);
            if (idMatch) createdAtMs = Number(idMatch[1]);
          }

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
            createdAtMs,
            likesCount:
              typeof data.likesCount === 'number' && Number.isFinite(data.likesCount)
                ? Math.max(0, Math.floor(data.likesCount))
                : 0,
            viewsCount:
              typeof data.viewsCount === 'number' && Number.isFinite(data.viewsCount)
                ? Math.max(0, Math.floor(data.viewsCount))
                : 0,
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

  // Persist liked IDs and local video like counts
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIKED, JSON.stringify(likedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOCAL_LIKES, JSON.stringify(localLikesMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [localLikesMap]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOCAL_VIEWS, JSON.stringify(localViewsMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [localViewsMap]);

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

  const featuredPool = useMemo(
    () => allItems.filter((item) => item.category !== 'Shorts'),
    [allItems]
  );

  const shuffledItems = useMemo(
    () => shuffleWithSeed(featuredPool, shuffleSeed),
    [featuredPool, shuffleSeed]
  );

  const featuredItem = useMemo(
    () => shuffledItems[0] ?? null,
    [shuffledItems]
  );

  const continueWatchingItems = useMemo(() => {
    return Object.values(progressMap)
      .filter((rec) => rec.currentTime >= 3 && rec.currentTime < rec.durationSeconds - 3)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((rec) => allItems.find((m) => m.id === rec.mediaId))
      .filter((m): m is MediaItem => Boolean(m));
  }, [progressMap, allItems]);

  const filteredItems = useMemo(() => {
    if (activeFilter === 'Todos') return [];
    if (activeFilter === 'Minha Lista') {
      return allItems.filter((item) => watchlist.includes(item.id));
    }
    return allItems.filter((item) => item.category === activeFilter);
  }, [allItems, activeFilter, watchlist]);

  const reshuffleSuggestions = useCallback(() => {
    setShuffleSeed((prev) => {
      if (featuredPool.length <= 1) return prev + 1;
      const currentFirstId = shuffleWithSeed(featuredPool, prev)[0]?.id;
      let next = prev + Math.floor(Math.random() * 99_991) + 1;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const candidateFirstId = shuffleWithSeed(featuredPool, next)[0]?.id;
        if (candidateFirstId !== currentFirstId) {
          return next;
        }
        next += 7919;
      }
      return next;
    });
  }, [featuredPool]);

  const hasOpenModal = Boolean(
    selectedDetail || playingState || isSearchOpen || isMaintenanceOpen
  );

  // Rotate random home suggestions every 5 seconds
  useEffect(() => {
    if (activeFilter !== 'Todos' || featuredPool.length <= 1 || hasOpenModal) {
      return;
    }
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        reshuffleSuggestions();
      }
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [activeFilter, featuredPool.length, hasOpenModal, reshuffleSuggestions]);

  const handleSelectTab = useCallback((tab: FilterTab) => {
    setActiveFilter(tab);
    if (tab === 'Todos') {
      reshuffleSuggestions();
    } else if (tab === 'Shorts') {
      setShortsInitialId(null);
      setShortsViewMode('player');
      setShortsSessionKey((k) => k + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [reshuffleSuggestions]);

  // Keep active mobile tab visible when switching tabs via click or swipe
  useEffect(() => {
    const activeBtn = mobileTabRefs.current[activeFilter];
    if (activeBtn) {
      activeBtn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeFilter]);

  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (hasOpenModal || e.touches.length !== 1) {
      swipeRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select, [data-no-swipe]')) {
      swipeRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      locked: null,
    };
  };

  const handleMainTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const state = swipeRef.current;
    if (!state || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;

    if (!state.locked) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      state.locked = Math.abs(dx) > Math.abs(dy) * 1.35 ? 'horizontal' : 'vertical';
    }

    if (state.locked === 'horizontal') {
      const idx = CATALOG_TABS.indexOf(activeFilter);
      const atStart = idx === 0 && dx > 0;
      const atEnd = idx === CATALOG_TABS.length - 1 && dx < 0;
      const damp = atStart || atEnd ? 0.2 : 0.45;
      setSwipeOffset(Math.max(-36, Math.min(36, dx * damp)));
    }
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const state = swipeRef.current;
    swipeRef.current = null;
    setSwipeOffset(0);

    if (!state || state.locked !== 'horizontal' || hasOpenModal) return;
    const touch = e.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    const dt = Date.now() - state.startTime;

    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.3 || dt > 750) {
      return;
    }

    const currentIndex = CATALOG_TABS.indexOf(activeFilter);
    if (dx < 0 && currentIndex < CATALOG_TABS.length - 1) {
      handleSelectTab(CATALOG_TABS[currentIndex + 1]);
    } else if (dx > 0 && currentIndex > 0) {
      handleSelectTab(CATALOG_TABS[currentIndex - 1]);
    }
  };

  const handleMainTouchCancel = () => {
    swipeRef.current = null;
    setSwipeOffset(0);
  };

  const toggleWatchlist = useCallback((id: string) => {
    setWatchlist((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const getItemLikesCount = useCallback(
    (item: MediaItem | null | undefined): number => {
      if (!item) return 0;
      if (item.id.startsWith('local-')) {
        return localLikesMap[item.id] ?? item.likesCount ?? 0;
      }
      return item.likesCount ?? 0;
    },
    [localLikesMap]
  );

  const handleToggleLike = useCallback(
    (item: MediaItem) => {
      const alreadyLiked = likedIds.includes(item.id);
      const delta = alreadyLiked ? -1 : 1;

      setLikedIds((prev) =>
        alreadyLiked ? prev.filter((id) => id !== item.id) : [...prev, item.id]
      );

      if (item.id.startsWith('local-')) {
        setLocalLikesMap((prev) => {
          const current = prev[item.id] ?? item.likesCount ?? 0;
          return { ...prev, [item.id]: Math.max(0, current + delta) };
        });
        return;
      }

      const currentCloudCount = item.likesCount ?? 0;
      if (delta === -1 && currentCloudCount <= 0) {
        return;
      }

      const nextCount = Math.max(0, currentCloudCount + delta);

      // Optimistic update across catalog and open modals
      setCloudVideos((prev) =>
        prev.map((v) => (v.id === item.id ? { ...v, likesCount: nextCount } : v))
      );
      setSelectedDetail((prev) =>
        prev?.id === item.id ? { ...prev, likesCount: nextCount } : prev
      );
      setPlayingState((prev) =>
        prev?.item.id === item.id
          ? { ...prev, item: { ...prev.item, likesCount: nextCount } }
          : prev
      );

      void updateDoc(doc(db, 'videos', item.id), {
        likesCount: increment(delta),
      }).catch((error) => {
        // Revert optimistic update on failure
        setLikedIds((prev) =>
          alreadyLiked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
        );
        setCloudVideos((prev) =>
          prev.map((v) =>
            v.id === item.id ? { ...v, likesCount: currentCloudCount } : v
          )
        );
        setSelectedDetail((prev) =>
          prev?.id === item.id ? { ...prev, likesCount: currentCloudCount } : prev
        );
        setPlayingState((prev) =>
          prev?.item.id === item.id
            ? { ...prev, item: { ...prev.item, likesCount: currentCloudCount } }
            : prev
        );
        try {
          handleFirestoreError(error, OperationType.UPDATE, `videos/${item.id}`);
        } catch {
          // Swallow after structured error logging
        }
      });
    },
    [likedIds]
  );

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

  const handleRecordView = useCallback((item: MediaItem) => {
    if (item.id.startsWith('local-')) {
      setLocalViewsMap((prev) => {
        const current = prev[item.id] ?? item.viewsCount ?? 0;
        return { ...prev, [item.id]: current + 1 };
      });
      return;
    }

    // Optimistic increment across catalog and open modals
    setCloudVideos((prev) =>
      prev.map((v) =>
        v.id === item.id ? { ...v, viewsCount: (v.viewsCount ?? 0) + 1 } : v
      )
    );
    setSelectedDetail((prev) =>
      prev?.id === item.id
        ? { ...prev, viewsCount: (prev.viewsCount ?? 0) + 1 }
        : prev
    );
    setPlayingState((prev) =>
      prev?.item.id === item.id
        ? {
            ...prev,
            item: { ...prev.item, viewsCount: (prev.item.viewsCount ?? 0) + 1 },
          }
        : prev
    );

    void updateDoc(doc(db, 'videos', item.id), {
      viewsCount: increment(1),
    }).catch((error) => {
      // Revert optimistic increment on failure
      setCloudVideos((prev) =>
        prev.map((v) =>
          v.id === item.id
            ? { ...v, viewsCount: Math.max(0, (v.viewsCount ?? 1) - 1) }
            : v
        )
      );
      setSelectedDetail((prev) =>
        prev?.id === item.id
          ? { ...prev, viewsCount: Math.max(0, (prev.viewsCount ?? 1) - 1) }
          : prev
      );
      setPlayingState((prev) =>
        prev?.item.id === item.id
          ? {
              ...prev,
              item: {
                ...prev.item,
                viewsCount: Math.max(0, (prev.item.viewsCount ?? 1) - 1),
              },
            }
          : prev
      );
      try {
        handleFirestoreError(error, OperationType.UPDATE, `videos/${item.id}`);
      } catch {
        // Swallow after structured error logging
      }
    });
  }, []);

  const handlePlay = useCallback(
    (item: MediaItem, startTime?: number) => {
      const saved = progressMap[item.id]?.currentTime ?? 0;
      const resumeAt = startTime !== undefined ? startTime : saved > 3 ? saved : 0;
      setPlayingState({ item, startTime: resumeAt });
      handleRecordView(item);
    },
    [progressMap, handleRecordView]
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

  const handleViewsReset = useCallback(() => {
    setLocalViewsMap({});
    setCloudVideos((prev) => prev.map((v) => ({ ...v, viewsCount: 0 })));
    setLocalSessionVideos((prev) => prev.map((v) => ({ ...v, viewsCount: 0 })));
    setSelectedDetail((prev) => (prev ? { ...prev, viewsCount: 0 } : prev));
    setPlayingState((prev) =>
      prev ? { ...prev, item: { ...prev.item, viewsCount: 0 } } : prev
    );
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
        onOpenMaintenance={() => setIsMaintenanceOpen(true)}
      />

      {/* Mobile / Tablet Tabs Strip (non-sticky so sticky height remains <= 15% of viewport) */}
      <div
        data-no-swipe
        className="lg:hidden border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto"
      >
        {CATALOG_TABS.map((tab) => {
          const isActive = activeFilter === tab;
          return (
            <button
              key={tab}
              ref={(el) => {
                mobileTabRefs.current[tab] = el;
              }}
              type="button"
              onClick={() => handleSelectTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-[#E5A93B] text-[#08080A] font-semibold'
                  : 'text-[#A19E97] hover:text-[#F5F3EF]'
              }`}
            >
              {formatCategoryLabel(tab)}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setIsMaintenanceOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#A19E97] hover:text-[#F5F3EF] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Wrench className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
          <span>Manutenção</span>
        </button>
      </div>

      <main
        className="flex-1 flex flex-col overflow-x-hidden"
        onTouchStart={handleMainTouchStart}
        onTouchMove={handleMainTouchMove}
        onTouchEnd={handleMainTouchEnd}
        onTouchCancel={handleMainTouchCancel}
      >
        <div
          className={`flex-1 flex flex-col ${
            swipeOffset === 0 ? 'transition-transform duration-200 ease-out' : ''
          }`}
          style={
            swipeOffset !== 0 ? { transform: `translateX(${swipeOffset}px)` } : undefined
          }
        >
        {/* Dominant Hero Focal Anchor (Home tab only) */}
        {activeFilter === 'Todos' && (
          <HeroSection
            item={featuredItem}
            inWatchlist={featuredItem ? watchlist.includes(featuredItem.id) : false}
            isLiked={featuredItem ? likedIds.includes(featuredItem.id) : false}
            likesCount={getItemLikesCount(featuredItem)}
            resumeTime={featuredItem ? progressMap[featuredItem.id]?.currentTime : undefined}
            isHomeOnly
            onPlay={handlePlay}
            onToggleWatchlist={toggleWatchlist}
            onToggleLike={handleToggleLike}
            onOpenDetails={setSelectedDetail}
          />
        )}

        {/* Automatic Continuous Random Shorts Player (swipe up = new, swipe down = previous) */}
        {isShortsView && !catalogLoading && filteredItems.length > 0 && shortsViewMode === 'player' && (
          <ShortsPlayer
            items={filteredItems}
            likedIds={likedIds}
            localLikesMap={localLikesMap}
            pausedByModal={hasOpenModal}
            onToggleLike={handleToggleLike}
            onRecordView={handleRecordView}
            initialItemId={shortsInitialId}
            sessionKey={shortsSessionKey}
          />
        )}

        {/* Continue Watching Section (category tabs only; hidden in Shorts player mode) */}
        {activeFilter !== 'Todos' &&
          !(isShortsView && shortsViewMode === 'player' && filteredItems.length > 0) &&
          continueWatchingItems.length > 0 && (
          <section
            aria-label="Continuar assistindo"
            className="max-w-[1360px] mx-auto w-full px-5 sm:px-8 pt-10 pb-2 space-y-6"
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
                  isLiked={likedIds.includes(item.id)}
                  likesCount={getItemLikesCount(item)}
                  progressSeconds={progressMap[item.id]?.currentTime}
                  onPlay={handlePlay}
                  onOpenDetails={setSelectedDetail}
                  onToggleWatchlist={toggleWatchlist}
                  onToggleLike={handleToggleLike}
                />
              ))}
            </div>
          </section>
        )}

        {/* Category Catalog & Maintenance Bar (hidden on Home tab and while Shorts auto-player is active) */}
        {activeFilter !== 'Todos' &&
          !(isShortsView && shortsViewMode === 'player' && !catalogLoading && filteredItems.length > 0) && (
          <section
            id="catalogo"
            aria-label="Catálogo Atos Prime"
            className="max-w-[1360px] mx-auto w-full px-5 sm:px-8 pt-10 pb-14 space-y-8"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5F3EF]">
                  {activeFilter === 'Minha Lista'
                    ? 'Minha Lista Salva'
                    : formatCategoryLabel(activeFilter)}
                </h2>
                <p className="text-sm text-[#A19E97]">
                  Filmes de fé, reels edificantes, louvores, pregações e conteúdos cristãos.
                </p>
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
                    O catálogo do Atos Prime está pronto. Acesse a área de manutenção na barra de abas para cadastrar filmes, reels, louvores ou pregações na nuvem.
                  </p>
                </>
              ) : activeFilter === 'Minha Lista' ? (
                <>
                  <p className="font-editorial text-xl text-[#F5F3EF]">
                    Sua lista ainda está vazia
                  </p>
                  <p className="text-sm text-[#A19E97] max-w-md mx-auto">
                    Salve filmes, reels ou pregações clicando no ícone de marcador para assistir quando desejar.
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
                    Nenhum vídeo na aba {formatCategoryLabel(activeFilter)}
                  </p>
                  <p className="text-sm text-[#A19E97] max-w-md mx-auto">
                    Você pode cadastrar um novo conteúdo nesta categoria pela área de manutenção na barra de abas.
                  </p>
                  <div className="flex items-center justify-center">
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
                  isLiked={likedIds.includes(item.id)}
                  likesCount={getItemLikesCount(item)}
                  progressSeconds={progressMap[item.id]?.currentTime}
                  isVertical={isShortsView}
                  onPlay={(media) => {
                    if (isShortsView) {
                      setShortsInitialId(media.id);
                      setShortsViewMode('player');
                      setShortsSessionKey((k) => k + 1);
                      return;
                    }
                    handlePlay(media);
                  }}
                  onOpenDetails={setSelectedDetail}
                  onToggleWatchlist={toggleWatchlist}
                  onToggleLike={handleToggleLike}
                />
              ))}
            </div>
          )}

          </section>
        )}
        </div>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/[0.06] bg-[#08080A]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A19E97]">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/assets/logo-atos-prime-icon.png"
              alt="Ícone Atos Prime"
              className="w-11 h-11 object-contain shrink-0"
            />
            <img
              src="/assets/logo-atos-prime-wordmark.png"
              alt="Atos Prime"
              className="h-4 sm:h-[18px] w-auto object-contain shrink-0"
            />
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span>Filmes, reels, louvores e pregações para edificação cristã.</span>
          </div>
        </div>
      </footer>

      {/* Modals & Cinema Player */}
      <DetailModal
        item={selectedDetail}
        inWatchlist={selectedDetail ? watchlist.includes(selectedDetail.id) : false}
        isLiked={selectedDetail ? likedIds.includes(selectedDetail.id) : false}
        likesCount={getItemLikesCount(selectedDetail)}
        progressSeconds={selectedDetail ? progressMap[selectedDetail.id]?.currentTime : undefined}
        onClose={() => setSelectedDetail(null)}
        onPlay={handlePlay}
        onToggleWatchlist={toggleWatchlist}
        onToggleLike={handleToggleLike}
      />

      <VideoPlayerModal
        item={playingState?.item ?? null}
        initialTime={playingState?.startTime ?? 0}
        upNextItems={upNextItems}
        isLiked={playingState ? likedIds.includes(playingState.item.id) : false}
        likesCount={getItemLikesCount(playingState?.item)}
        onClose={() => setPlayingState(null)}
        onProgressUpdate={handleProgressUpdate}
        onSelectMedia={(next) => handlePlay(next)}
        onToggleLike={handleToggleLike}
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
        localLikesMap={localLikesMap}
        localViewsMap={localViewsMap}
        onClose={() => setIsMaintenanceOpen(false)}
        onAddLocalVideo={handleAddLocalVideo}
        onUpdateLocalVideo={handleUpdateLocalVideo}
        onVideoUpdated={handleVideoUpdated}
        onVideoDeleted={handleVideoDeleted}
        onViewsReset={handleViewsReset}
        onPlayVideo={(item) => handlePlay(item)}
      />
    </div>
  );
}
