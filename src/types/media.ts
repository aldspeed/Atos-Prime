export type MediaCategory =
  | 'Filmes'
  | 'Shorts'
  | 'Louvores'
  | 'Pregações'
  | 'Documentários'
  | 'Infantil';

export type PosterMotif =
  | 'sanctuary-arch'
  | 'olive-dawn'
  | 'acoustic-waves'
  | 'desert-scrolls'
  | 'golden-harp'
  | 'vigil-embers';

export interface Chapter {
  id: string;
  title: string;
  startTime: number; // seconds
  verse?: string;
}

export interface SubtitleCue {
  startTime: number;
  endTime: number;
  text: string;
}

export interface MediaItem {
  id: string;
  title: string;
  subtitle: string;
  category: MediaCategory;
  year: number;
  durationLabel: string;
  durationSeconds: number;
  ageRating: string;
  directorOrMinister: string;
  scriptureRef: string;
  scriptureText: string;
  synopsis: string;
  imageUrl?: string;
  posterMotif: PosterMotif;
  accentHex: string;
  featured?: boolean;
  chapters: Chapter[];
  subtitles: SubtitleCue[];
  videoUrl?: string;
  isCustom?: boolean;
  createdAtMs?: number;
  likesCount?: number;
  viewsCount?: number;
}

export interface WatchProgressRecord {
  mediaId: string;
  currentTime: number;
  durationSeconds: number;
  updatedAt: number;
}
