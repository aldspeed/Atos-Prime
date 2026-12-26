import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Clock, Eye, Image as ImageIcon, Lock, LogOut, Pencil, Plus, RotateCcw, Search, ShieldCheck, ThumbsUp, Trash2, Upload, X } from 'lucide-react';
import { MediaCategory, MediaItem } from '../types/media';
import { formatCategoryLabel } from '../utils/formatters';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';

interface MaintenanceModalProps {
  isOpen: boolean;
  user: User | null;
  authReady: boolean;
  cloudVideos: MediaItem[];
  localVideos: MediaItem[];
  localLikesMap?: Record<string, number>;
  localViewsMap?: Record<string, number>;
  onClose: () => void;
  onAddLocalVideo: (item: MediaItem) => void;
  onUpdateLocalVideo: (item: MediaItem) => void;
  onVideoUpdated: (item: MediaItem) => void;
  onVideoDeleted: (videoId: string) => void;
  onViewsReset?: () => void;
  onPlayVideo: (item: MediaItem) => void;
}

const CATEGORIES: MediaCategory[] = [
  'Filmes',
  'Shorts',
  'Louvores',
  'Pregações',
  'Documentários',
  'Infantil',
];

const AGE_RATINGS = ['Livre', '10+', '12+', '14+', '16+'];

const FIREBASE_AUTH_PROVIDERS_URL =
  'https://console.firebase.google.com/project/gen-lang-client-0282499255/authentication/providers';

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const RASTER_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function isValidCoverValue(value: string): boolean {
  if (!value) return true;
  if (RASTER_DATA_URL_REGEX.test(value)) {
    return value.length <= 250000;
  }
  return value.length <= 1000 && isValidHttpUrl(value);
}

function compressCoverImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const tempUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 800;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let result = canvas.toDataURL('image/jpeg', 0.82);
        if (result.length > 230000) {
          result = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (result.length > 245000) {
          reject(new Error('Image too large'));
          return;
        }
        resolve(result);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Invalid image file'));
    };
    img.src = tempUrl;
  });
}

function toAuthEmail(rawInput: string): string {
  const trimmed = rawInput.trim().toLowerCase();
  if (trimmed.includes('@')) return trimmed;
  const sanitized = trimmed.replace(/[^a-z0-9._-]/g, '');
  return sanitized ? `${sanitized}@atosprime.app` : '';
}

const ptBrDateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatInclusionDateTime(createdAtMs?: number, id?: string): string {
  let ms = typeof createdAtMs === 'number' && Number.isFinite(createdAtMs) ? createdAtMs : 0;
  if (!ms && id) {
    const match = /^(?:video|local)-(\d{10,})$/.exec(id);
    if (match) ms = Number(match[1]);
  }
  if (!ms) return 'Sem data';
  try {
    return ptBrDateTimeFormatter.format(new Date(ms));
  } catch {
    return 'Sem data';
  }
}

export const MaintenanceModal: React.FC<MaintenanceModalProps> = ({
  isOpen,
  user,
  authReady,
  cloudVideos,
  localVideos,
  localLikesMap = {},
  localViewsMap = {},
  onClose,
  onAddLocalVideo,
  onUpdateLocalVideo,
  onVideoUpdated,
  onVideoDeleted,
  onViewsReset,
  onPlayVideo,
}) => {
  const claimingRef = useRef(false);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);

  const [configLoading, setConfigLoading] = useState(false);
  const [maintenanceClaimed, setMaintenanceClaimed] = useState(false);
  const [registeredUsername, setRegisteredUsername] = useState<string | null>(null);
  const [isAdminDocValid, setIsAdminDocValid] = useState(false);
  const [authMode, setAuthMode] = useState<'register' | 'login'>('login');

  // Credentials inputs
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [showConsoleHelp, setShowConsoleHelp] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Add / Edit video form fields
  const [editingVideo, setEditingVideo] = useState<MediaItem | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MediaCategory>('Pregações');
  const [minister, setMinister] = useState('');
  const [yearInput, setYearInput] = useState(String(new Date().getFullYear()));
  const [ageRating, setAgeRating] = useState('Livre');
  const [imageUrl, setImageUrl] = useState('');
  const [coverPreviewError, setCoverPreviewError] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [videoError, setVideoError] = useState('');
  const [videoSuccess, setVideoSuccess] = useState('');
  const [videoSubmitting, setVideoSubmitting] = useState(false);

  // Catalog management state
  const [catalogFilter, setCatalogFilter] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmResetViews, setConfirmResetViews] = useState(false);
  const [resettingViews, setResettingViews] = useState(false);

  const resetVideoForm = () => {
    setEditingVideo(null);
    setTitle('');
    setCategory('Pregações');
    setMinister('');
    setYearInput(String(new Date().getFullYear()));
    setAgeRating('Livre');
    setImageUrl('');
    setCoverPreviewError(false);
    setVideoUrl('');
    setSynopsis('');
    setVideoError('');
  };

  const handleClose = useCallback(() => {
    setPassword('');
    setConfirmPassword('');
    setAuthError('');
    setVideoError('');
    setVideoSuccess('');
    setConfirmDeleteId(null);
    setConfirmResetViews(false);
    resetVideoForm();
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setAuthError('');
    setVideoError('');
    setVideoSuccess('');
    setConfirmDeleteId(null);
    setConfirmResetViews(false);
    setShowConsoleHelp(false);

    const loadStatus = async () => {
      if (claimingRef.current) return;
      setConfigLoading(true);
      try {
        const lockSnap = await getDoc(doc(db, 'app_config', 'maintenance'));
        if (cancelled || claimingRef.current) return;
        if (lockSnap.exists()) {
          const lockData = lockSnap.data() as { username?: string };
          setMaintenanceClaimed(true);
          setRegisteredUsername(lockData.username ?? null);
          setAuthMode('login');
        } else {
          setMaintenanceClaimed(false);
          setRegisteredUsername(null);
          setAuthMode('register');
        }

        if (user) {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          if (cancelled || claimingRef.current) return;
          setIsAdminDocValid(adminSnap.exists());
        } else {
          setIsAdminDocValid(false);
        }
      } catch {
        if (!cancelled && !claimingRef.current) {
          setIsAdminDocValid(false);
        }
      } finally {
        if (!cancelled) {
          setConfigLoading(false);
        }
      }
    };

    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, handleClose]);

  const managedVideos = useMemo(
    () => [...localVideos, ...cloudVideos],
    [localVideos, cloudVideos]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<MediaCategory, number> = {
      Filmes: 0,
      Shorts: 0,
      Louvores: 0,
      Pregações: 0,
      Documentários: 0,
      Infantil: 0,
    };
    for (const item of managedVideos) {
      const normalized =
        (item.category as string) === 'Louvor' ? 'Louvores' : item.category;
      if (normalized in counts) {
        counts[normalized as MediaCategory] += 1;
      }
    }
    return counts;
  }, [managedVideos]);

  const totalViewsCount = useMemo(() => {
    return managedVideos.reduce((sum, item) => {
      const views = item.id.startsWith('local-')
        ? localViewsMap[item.id] ?? item.viewsCount ?? 0
        : item.viewsCount ?? 0;
      return sum + views;
    }, 0);
  }, [managedVideos, localViewsMap]);

  const filteredManagedVideos = useMemo(() => {
    const q = catalogFilter.trim().toLowerCase();
    if (!q) return managedVideos;
    return managedVideos.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        formatCategoryLabel(item.category).toLowerCase().includes(q) ||
        item.directorOrMinister.toLowerCase().includes(q)
    );
  }, [managedVideos, catalogFilter]);

  if (!isOpen) return null;

  const isGoogleBootstrappedAdmin = Boolean(
    user && user.email === ADMIN_EMAIL && user.emailVerified
  );
  const isAuthorizedAdmin = Boolean(user && (isGoogleBootstrappedAdmin || isAdminDocValid));

  const mapAuthError = (error: unknown) => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const msg = error instanceof Error ? error.message : '';

    if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
      setShowConsoleHelp(true);
      setAuthError(
        'O login por E-mail/Senha ainda não foi ativado no Firebase Console. Ative "E-mail/senha" no link abaixo ou entre usando "Entrar com Google".'
      );
      return;
    }
    if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
      setAuthError(
        'Este domínio ainda não está autorizado no Firebase Console (Authentication > Settings > Authorized domains).'
      );
      return;
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      setAuthError('Usuário ou senha incorretos.');
      return;
    }
    if (code === 'auth/email-already-in-use') {
      setAuthError('Este usuário já existe. Selecione "Entrar" e informe sua senha.');
      setAuthMode('login');
      return;
    }
    if (code === 'auth/weak-password') {
      setAuthError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (code === 'auth/invalid-email') {
      setAuthError('Informe um usuário válido (letras e números) ou e-mail.');
      return;
    }
    if (code === 'auth/popup-blocked') {
      setAuthError('O navegador bloqueou a janela do Google. Permita pop-ups ou use Usuário e Senha.');
      return;
    }
    if (code === 'auth/popup-closed-by-user') {
      setAuthError('Login cancelado antes da conclusão.');
      return;
    }
    setAuthError('Não foi possível autenticar. Verifique os dados e tente novamente.');
  };

  const claimAdminIfUnclaimed = async (signedInUser: User, displayUser: string) => {
    const cleanDisplay = displayUser.trim().slice(0, 40);
    const lockRef = doc(db, 'app_config', 'maintenance');
    const lockSnap = await getDoc(lockRef);
    if (!lockSnap.exists() && cleanDisplay.length >= 3) {
      const batch = writeBatch(db);
      batch.set(lockRef, {
        adminUid: signedInUser.uid,
        username: cleanDisplay,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'admins', signedInUser.uid), {
        role: 'admin',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setMaintenanceClaimed(true);
      setRegisteredUsername(cleanDisplay);
      setIsAdminDocValid(true);
    } else {
      const adminSnap = await getDoc(doc(db, 'admins', signedInUser.uid));
      setIsAdminDocValid(adminSnap.exists());
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setShowConsoleHelp(false);

    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setAuthError('O usuário deve ter pelo menos 3 caracteres.');
      return;
    }
    if (password.length < 6) {
      setAuthError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('As senhas não conferem.');
      return;
    }

    const email = toAuthEmail(cleanUser);
    if (!email) {
      setAuthError('Informe um nome de usuário válido.');
      return;
    }

    setAuthSubmitting(true);
    claimingRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await claimAdminIfUnclaimed(cred.user, cleanUser);
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      mapAuthError(error);
    } finally {
      claimingRef.current = false;
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setShowConsoleHelp(false);

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setAuthError('Preencha usuário e senha.');
      return;
    }

    const email = toAuthEmail(cleanUser);
    if (!email) {
      setAuthError('Informe um usuário válido.');
      return;
    }

    setAuthSubmitting(true);
    claimingRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await claimAdminIfUnclaimed(cred.user, cleanUser);
      setPassword('');
    } catch (error) {
      mapAuthError(error);
    } finally {
      claimingRef.current = false;
      setAuthSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setShowConsoleHelp(false);
    setAuthSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      mapAuthError(error);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setAuthError('');
      setIsAdminDocValid(false);
      resetVideoForm();
    } catch {
      setAuthError('Erro ao sair da conta.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setVideoUrl(objectUrl);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
    }
    setVideoError('');
    setVideoSuccess('');
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVideoError('');
    setVideoSuccess('');
    setCoverPreviewError(false);
    try {
      const compressed = await compressCoverImage(file);
      setImageUrl(compressed);
    } catch {
      setVideoError(
        'Não foi possível processar esta imagem de capa. Tente outro arquivo JPG, PNG ou WebP menor, ou cole um link da imagem.'
      );
    }
  };

  const startEditingVideo = (item: MediaItem) => {
    setEditingVideo(item);
    setTitle(item.title);
    const normalizedCategory =
      (item.category as string) === 'Louvor' ? 'Louvores' : item.category;
    setCategory(normalizedCategory);
    setMinister(item.directorOrMinister);
    setYearInput(String(item.year || new Date().getFullYear()));
    setAgeRating(AGE_RATINGS.includes(item.ageRating) ? item.ageRating : 'Livre');
    setImageUrl(item.imageUrl || '');
    setCoverPreviewError(false);
    setVideoUrl(item.videoUrl || '');
    setSynopsis(item.synopsis || '');
    setVideoError('');
    setVideoSuccess('');
    setConfirmDeleteId(null);
    modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const parseSafeYear = (): number => {
    const parsed = Number.parseInt(yearInput.trim(), 10);
    if (Number.isNaN(parsed)) return new Date().getFullYear();
    return Math.min(2100, Math.max(1900, parsed));
  };

  const handleVideoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVideoError('');
    setVideoSuccess('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle || trimmedTitle.length > 120) {
      setVideoError('Informe um título válido (até 120 caracteres).');
      return;
    }
    if (!user || !isAuthorizedAdmin) {
      setVideoError('Acesso restrito ao administrador autorizado.');
      return;
    }

    const trimmedUrl = videoUrl.trim();
    const trimmedImageUrl = imageUrl.trim();

    if (trimmedImageUrl && !isValidCoverValue(trimmedImageUrl)) {
      setVideoError(
        'Informe um link de imagem válido começando com https:// ou http://, ou escolha uma imagem JPG/PNG/WebP.'
      );
      return;
    }

    const safeYear = parseSafeYear();
    const fallbackDurationLabel =
      category === 'Shorts' ? 'Reel' : category === 'Filmes' ? 'Filme' : 'Novo';
    const cleanDurationLabel = (
      editingVideo?.durationLabel || fallbackDurationLabel
    ).slice(0, 32);
    const cleanMinister = (minister.trim() || 'Ministério Atos Prime').slice(0, 80);
    const cleanScriptureRef = (
      editingVideo?.scriptureRef || 'Atos Prime'
    ).slice(0, 60);
    const cleanScriptureText = (
      editingVideo?.scriptureText ||
      'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.'
    ).slice(0, 240);
    const cleanSynopsis = (
      synopsis.trim() || 'Conteúdo cristão cadastrado pela administração do Atos Prime.'
    ).slice(0, 500);
    const cleanSubtitle = cleanSynopsis.slice(0, 280);
    const cleanAgeRating = (ageRating.trim() || 'Livre').slice(0, 24);

    // Editing an existing record
    if (editingVideo) {
      const isLocalRecord = editingVideo.id.startsWith('local-');

      if (!isLocalRecord && trimmedUrl.startsWith('blob:')) {
        setVideoError(
          'Registros na nuvem não aceitam arquivo temporário do computador. Informe um link https:// ou http:// válido.'
        );
        return;
      }
      if (!isLocalRecord && trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
        setVideoError('Informe um link válido começando com https:// ou http://.');
        return;
      }
      if (trimmedUrl.length > 1000) {
        setVideoError('O link do vídeo deve ter no máximo 1000 caracteres.');
        return;
      }

      const updatedItem: MediaItem = {
        ...editingVideo,
        title: trimmedTitle,
        subtitle: cleanSubtitle,
        category,
        year: safeYear,
        durationLabel: cleanDurationLabel,
        ageRating: cleanAgeRating,
        directorOrMinister: cleanMinister,
        scriptureRef: cleanScriptureRef,
        scriptureText: cleanScriptureText,
        synopsis: cleanSynopsis,
        imageUrl: trimmedImageUrl || undefined,
        videoUrl: trimmedUrl || undefined,
      };

      if (isLocalRecord) {
        onUpdateLocalVideo(updatedItem);
        resetVideoForm();
        setVideoSuccess('Alterações salvas no registro local.');
        return;
      }

      setVideoSubmitting(true);
      try {
        const updatePayload: Record<string, unknown> = {
          title: trimmedTitle,
          subtitle: cleanSubtitle,
          category,
          year: safeYear,
          durationLabel: cleanDurationLabel,
          durationSeconds: editingVideo.durationSeconds || 180,
          ageRating: cleanAgeRating,
          directorOrMinister: cleanMinister,
          scriptureRef: cleanScriptureRef,
          scriptureText: cleanScriptureText,
          synopsis: cleanSynopsis,
          posterMotif: editingVideo.posterMotif || 'sanctuary-arch',
          accentHex: editingVideo.accentHex || '#E5A93B',
          imageUrl: trimmedImageUrl ? trimmedImageUrl : deleteField(),
          videoUrl: trimmedUrl ? trimmedUrl : deleteField(),
          updatedAt: serverTimestamp(),
        };

        await updateDoc(doc(db, 'videos', editingVideo.id), updatePayload);
        onVideoUpdated(updatedItem);
        resetVideoForm();
        setVideoSuccess(`Alterações em "${trimmedTitle}" salvas com sucesso.`);
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, `videos/${editingVideo.id}`);
        } catch {
          setVideoError(
            'Não foi possível salvar as alterações na nuvem. Verifique sua permissão de administrador.'
          );
        }
      } finally {
        setVideoSubmitting(false);
      }
      return;
    }

    // Creating a new local session file record
    if (trimmedUrl.startsWith('blob:')) {
      const nowMs = Date.now();
      const localItem: MediaItem = {
        id: `local-${nowMs}`,
        title: trimmedTitle,
        subtitle: cleanSubtitle,
        category,
        year: safeYear,
        durationLabel: 'Local',
        durationSeconds: 180,
        ageRating: cleanAgeRating,
        directorOrMinister: minister.trim() ? cleanMinister : 'Biblioteca Pessoal',
        scriptureRef: cleanScriptureRef,
        scriptureText: cleanScriptureText,
        synopsis: cleanSynopsis,
        posterMotif: 'sanctuary-arch',
        accentHex: '#E5A93B',
        imageUrl: trimmedImageUrl || undefined,
        videoUrl: trimmedUrl,
        isCustom: true,
        createdAtMs: nowMs,
        chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
        subtitles: [],
      };
      onAddLocalVideo(localItem);
      resetVideoForm();
      handleClose();
      return;
    }

    if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      setVideoError('Informe um link válido começando com https:// ou http://.');
      return;
    }

    if (trimmedUrl.length > 1000) {
      setVideoError('O link do vídeo deve ter no máximo 1000 caracteres.');
      return;
    }

    const videoId = `video-${Date.now()}`;
    const payload: Record<string, unknown> = {
      title: trimmedTitle,
      subtitle: cleanSubtitle,
      category,
      year: safeYear,
      durationLabel: cleanDurationLabel,
      durationSeconds: 180,
      ageRating: cleanAgeRating,
      directorOrMinister: cleanMinister,
      scriptureRef: cleanScriptureRef,
      scriptureText: cleanScriptureText,
      synopsis: cleanSynopsis,
      posterMotif: 'sanctuary-arch',
      accentHex: '#E5A93B',
      isCustom: true,
      ownerUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (trimmedImageUrl) {
      payload.imageUrl = trimmedImageUrl;
    }
    if (trimmedUrl) {
      payload.videoUrl = trimmedUrl;
    }

    setVideoSubmitting(true);
    try {
      await setDoc(doc(db, 'videos', videoId), payload);
      const createdItem: MediaItem = {
        id: videoId,
        title: trimmedTitle,
        subtitle: cleanSubtitle,
        category,
        year: safeYear,
        durationLabel: cleanDurationLabel,
        durationSeconds: 180,
        ageRating: cleanAgeRating,
        directorOrMinister: cleanMinister,
        scriptureRef: cleanScriptureRef,
        scriptureText: cleanScriptureText,
        synopsis: cleanSynopsis,
        posterMotif: 'sanctuary-arch',
        accentHex: '#E5A93B',
        imageUrl: trimmedImageUrl || undefined,
        videoUrl: trimmedUrl || undefined,
        isCustom: true,
        createdAtMs: Number(videoId.replace('video-', '')) || Date.now(),
        chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
        subtitles: [],
      };
      resetVideoForm();
      handleClose();
      onPlayVideo(createdItem);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `videos/${videoId}`);
      } catch {
        setVideoError('Não foi possível salvar na nuvem. Verifique sua permissão de administrador.');
      }
    } finally {
      setVideoSubmitting(false);
    }
  };

  const handleDeleteVideo = async (item: MediaItem) => {
    setVideoError('');
    setVideoSuccess('');

    if (item.id.startsWith('local-')) {
      if (editingVideo?.id === item.id) {
        resetVideoForm();
      }
      setConfirmDeleteId(null);
      onVideoDeleted(item.id);
      setVideoSuccess(`"${item.title}" removido com sucesso.`);
      return;
    }

    setDeletingId(item.id);
    try {
      await deleteDoc(doc(db, 'videos', item.id));
      if (editingVideo?.id === item.id) {
        resetVideoForm();
      }
      setConfirmDeleteId(null);
      onVideoDeleted(item.id);
      setVideoSuccess(`"${item.title}" excluído do catálogo.`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `videos/${item.id}`);
      } catch {
        setVideoError('Não foi possível excluir o vídeo.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleResetAllViews = async () => {
    setVideoError('');
    setVideoSuccess('');
    setResettingViews(true);
    try {
      const cloudToReset = cloudVideos.filter((v) => (v.viewsCount ?? 0) > 0);
      const chunkSize = 400;
      for (let i = 0; i < cloudToReset.length; i += chunkSize) {
        const batch = writeBatch(db);
        const chunk = cloudToReset.slice(i, i + chunkSize);
        for (const item of chunk) {
          batch.update(doc(db, 'videos', item.id), {
            viewsCount: 0,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      onViewsReset?.();
      setConfirmResetViews(false);
      setVideoSuccess(
        cloudToReset.length > 0 || totalViewsCount > 0
          ? 'Contagem de visualizações zerada com sucesso. A contagem começou de novo.'
          : 'Todas as visualizações já estão zeradas.'
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, 'videos');
      } catch {
        setVideoError('Não foi possível zerar as visualizações. Verifique sua permissão de administrador.');
      }
    } finally {
      setResettingViews(false);
    }
  };

  const connectedLabel =
    registeredUsername ||
    (user?.email?.endsWith('@atosprime.app')
      ? user.email.replace('@atosprime.app', '')
      : user?.email) ||
    'Administrador';

  const showUnlockedPanel = Boolean(user && isAuthorizedAdmin);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="maintenance-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        ref={modalBodyRef}
        className={`w-full ${
          showUnlockedPanel ? 'max-w-2xl' : 'max-w-lg'
        } max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111115] border border-white/10 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#111115] px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/logo-atos-prime-icon.png"
              alt="Logo Atos Prime"
              className="w-10 h-10 object-contain shrink-0"
            />
            {showUnlockedPanel ? (
              <ShieldCheck className="w-4 h-4 text-[#E5A93B] shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4 text-[#E5A93B] shrink-0" aria-hidden="true" />
            )}
            <h2
              id="maintenance-modal-title"
              className="font-editorial text-xl font-semibold text-[#F5F3EF] truncate"
            >
              {showUnlockedPanel
                ? editingVideo
                  ? 'Manutenção — Editar Registro'
                  : 'Manutenção — Adicionar Vídeo Gospel'
                : 'Manutenção'}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar manutenção"
            className="w-10 h-10 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {!authReady || configLoading ? (
          <div className="p-8 text-center text-sm text-[#A19E97]">
            Verificando acesso de manutenção...
          </div>
        ) : !user ? (
          <div className="p-6 space-y-5">
            {!maintenanceClaimed && (
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#18181D] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-[#E5A93B] text-[#08080A]'
                      : 'text-[#A19E97] hover:text-[#F5F3EF]'
                  }`}
                >
                  Primeiro Cadastro
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-[#E5A93B] text-[#08080A]'
                      : 'text-[#A19E97] hover:text-[#F5F3EF]'
                  }`}
                >
                  Já tenho cadastro
                </button>
              </div>
            )}

            {authMode === 'register' && !maintenanceClaimed ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="p-4 rounded-xl bg-[#18181D] border border-white/[0.06] space-y-1">
                  <p className="text-sm font-medium text-[#F5F3EF]">
                    Cadastre seu usuário e senha exclusivos
                  </p>
                  <p className="text-xs text-[#A19E97] leading-relaxed">
                    Após este primeiro cadastro, novos registros serão bloqueados automaticamente e somente você poderá entrar.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-reg-user" className="block text-xs font-medium text-[#D2CEC5]">
                    Usuário (ou e-mail)
                  </label>
                  <input
                    id="admin-reg-user"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ex.: aldair"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-reg-pass" className="block text-xs font-medium text-[#D2CEC5]">
                    Senha
                  </label>
                  <input
                    id="admin-reg-pass"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo de 6 caracteres"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-reg-confirm" className="block text-xs font-medium text-[#D2CEC5]">
                    Confirmar senha
                  </label>
                  <input
                    id="admin-reg-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>

                {authError && (
                  <p className="text-xs text-red-400 leading-relaxed" role="alert">
                    {authError}
                  </p>
                )}

                {showConsoleHelp && (
                  <div className="p-3.5 rounded-xl bg-[#18181D] border border-[#E5A93B]/30 space-y-2 text-xs text-[#D2CEC5]">
                    <p className="font-semibold text-[#E5A93B]">
                      Como ativar Usuário e Senha no Firebase:
                    </p>
                    <p>
                      1. Abra o painel do Firebase, clique em <strong>E-mail/senha</strong> e ative a chave <strong>Ativar</strong>.
                    </p>
                    <a
                      href={FIREBASE_AUTH_PROVIDERS_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-[#E5A93B] underline font-medium"
                    >
                      Abrir configurações do Firebase Authentication
                    </a>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
                >
                  {authSubmitting ? 'Cadastrando...' : 'Cadastrar e Entrar'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <p className="text-sm text-[#A19E97]">
                  Informe seu usuário e senha para acessar a aba de manutenção e gerenciar os vídeos.
                </p>

                <div className="space-y-1.5">
                  <label htmlFor="admin-login-user" className="block text-xs font-medium text-[#D2CEC5]">
                    Usuário (ou e-mail)
                  </label>
                  <input
                    id="admin-login-user"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={registeredUsername || 'Seu usuário'}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-login-pass" className="block text-xs font-medium text-[#D2CEC5]">
                    Senha
                  </label>
                  <input
                    id="admin-login-pass"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Sua senha"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>

                {authError && (
                  <p className="text-xs text-red-400 leading-relaxed" role="alert">
                    {authError}
                  </p>
                )}

                {showConsoleHelp && (
                  <div className="p-3.5 rounded-xl bg-[#18181D] border border-[#E5A93B]/30 space-y-2 text-xs text-[#D2CEC5]">
                    <p className="font-semibold text-[#E5A93B]">
                      Como ativar Usuário e Senha no Firebase:
                    </p>
                    <p>
                      1. Abra o painel do Firebase, clique em <strong>E-mail/senha</strong> e ative a chave <strong>Ativar</strong>.
                    </p>
                    <a
                      href={FIREBASE_AUTH_PROVIDERS_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-[#E5A93B] underline font-medium"
                    >
                      Abrir configurações do Firebase Authentication
                    </a>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
                >
                  {authSubmitting ? 'Entrando...' : 'Entrar'}
                </button>
              </form>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-white/[0.08]" />
              <span className="px-3 text-xs text-[#A19E97]">ou</span>
              <div className="flex-grow border-t border-white/[0.08]" />
            </div>

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={authSubmitting}
              className="w-full py-2.5 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-sm font-medium text-[#F5F3EF] transition-colors cursor-pointer"
            >
              Entrar com Google ({ADMIN_EMAIL})
            </button>
          </div>
        ) : !isAuthorizedAdmin ? (
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#D2CEC5]">
              A conta <strong className="text-[#F5F3EF]">{user.email}</strong> não possui permissão de manutenção. Somente o administrador cadastrado pode acessar esta área.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-5 py-2.5 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-sm font-medium text-[#F5F3EF] cursor-pointer"
              >
                Sair e trocar conta
              </button>
            </div>
          </div>
        ) : (
          <div>
            {/* Admin bar */}
            <div className="px-6 py-2.5 bg-[#16161B] border-b border-white/[0.06] flex items-center justify-between gap-4 text-xs">
              <span className="text-[#A19E97] truncate">
                Conectado como <strong className="text-[#F5F3EF]">{connectedLabel}</strong>
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 text-[#A19E97] hover:text-[#E5A93B] transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>

            {/* Videos per category summary box */}
            <div className="mx-6 mt-5 p-4 rounded-xl bg-[#18181D] border border-white/[0.06] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-xs font-semibold text-[#F5F3EF] tracking-wide uppercase">
                    Vídeos por categoria
                  </h3>
                  <span className="text-xs font-medium text-[#E5A93B] tabular-nums">
                    Total: {managedVideos.length}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {confirmResetViews ? (
                    <>
                      <button
                        type="button"
                        disabled={resettingViews}
                        onClick={() => void handleResetAllViews()}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-[11px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {resettingViews ? 'Zerando...' : 'Confirmar zerar'}
                      </button>
                      <button
                        type="button"
                        disabled={resettingViews}
                        onClick={() => setConfirmResetViews(false)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#23232A] hover:bg-[#2C2C35] text-[11px] font-medium text-[#D2CEC5] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={totalViewsCount === 0}
                      onClick={() => setConfirmResetViews(true)}
                      title="Zerar contagem de visualizações de todos os vídeos"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111115] hover:bg-[#23232A] disabled:opacity-50 disabled:cursor-not-allowed border border-white/10 text-[11px] font-medium text-[#D2CEC5] hover:text-[#E5A93B] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-[#E5A93B]" aria-hidden="true" />
                      <span className="tabular-nums">Zerar visualizações ({totalViewsCount})</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CATEGORIES.map((cat) => {
                  const count = categoryCounts[cat];
                  const label = formatCategoryLabel(cat);
                  const isActiveFilter =
                    catalogFilter.trim().toLowerCase() === label.toLowerCase() ||
                    catalogFilter.trim().toLowerCase() === cat.toLowerCase();
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setCatalogFilter((prev) => {
                          const p = prev.trim().toLowerCase();
                          return p === label.toLowerCase() || p === cat.toLowerCase()
                            ? ''
                            : label;
                        })
                      }
                      aria-pressed={isActiveFilter}
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isActiveFilter
                          ? 'bg-[#E5A93B]/15 border-[#E5A93B]/60 text-[#F5F3EF]'
                          : 'bg-[#111115] border-white/[0.06] hover:border-white/15 text-[#D2CEC5]'
                      }`}
                    >
                      <span className="text-xs truncate">{label}</span>
                      <span
                        className={`text-sm font-semibold tabular-nums shrink-0 ${
                          isActiveFilter ? 'text-[#E5A93B]' : 'text-[#F5F3EF]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active editing banner */}
            {editingVideo && (
              <div className="mx-6 mt-5 px-4 py-3 rounded-xl bg-[#18181D] border border-[#E5A93B]/40 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#E5A93B]">
                    Modo de edição ativo
                  </p>
                  <p className="text-xs text-[#D2CEC5] truncate">
                    Alterando dados de: <strong className="text-[#F5F3EF]">{editingVideo.title}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetVideoForm();
                    setVideoSuccess('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#23232A] hover:bg-[#2B2B34] text-xs font-medium text-[#F5F3EF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                  <span>Novo cadastro</span>
                </button>
              </div>
            )}

            {/* Add / Edit Form */}
            <form onSubmit={handleVideoSubmit} className="p-6 space-y-4">
              {videoSuccess && (
                <div
                  role="status"
                  className="px-3.5 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300"
                >
                  {videoSuccess}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="video-title" className="block text-xs font-medium text-[#D2CEC5]">
                  Título do filme, louvor ou pregação
                </label>
                <input
                  id="video-title"
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Culto de Domingo — A Esperança Viva"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="video-category" className="block text-xs font-medium text-[#D2CEC5]">
                    Categoria
                  </label>
                  <select
                    id="video-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MediaCategory)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] focus:outline-none focus:border-[#E5A93B]"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {formatCategoryLabel(cat)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="video-minister" className="block text-xs font-medium text-[#D2CEC5]">
                    Pastor, Ministério ou Diretor
                  </label>
                  <input
                    id="video-minister"
                    type="text"
                    maxLength={80}
                    value={minister}
                    onChange={(e) => setMinister(e.target.value)}
                    placeholder="Ex.: Igreja Batista Central"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="video-url" className="block text-xs font-medium text-[#D2CEC5]">
                    Link do vídeo (YouTube ou MP4/WebM) ou envie um arquivo
                  </label>
                  {videoUrl && (
                    <button
                      type="button"
                      onClick={() => setVideoUrl('')}
                      className="text-[11px] text-[#A19E97] hover:text-[#E5A93B] cursor-pointer whitespace-nowrap"
                    >
                      Limpar link
                    </button>
                  )}
                </div>
                <input
                  id="video-url"
                  type="text"
                  maxLength={1000}
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                />
                {(!editingVideo || editingVideo.id.startsWith('local-')) && (
                  <label className="mt-2 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-medium text-[#D2CEC5] cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                    <span>Escolher arquivo de vídeo do computador</span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                )}
                {videoUrl.startsWith('blob:') && (
                  <p className="text-[11px] text-[#A19E97]">
                    Arquivos do computador tocam nesta sessão. Para sincronizar na Vercel e em outros dispositivos, use um link YouTube ou MP4.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="video-cover" className="block text-xs font-medium text-[#D2CEC5]">
                    Imagem (capa) do vídeo (opcional)
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setCoverPreviewError(false);
                      }}
                      className="text-[11px] text-[#A19E97] hover:text-[#E5A93B] cursor-pointer whitespace-nowrap"
                    >
                      Limpar capa
                    </button>
                  )}
                </div>
                <input
                  id="video-cover"
                  type="text"
                  maxLength={250000}
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setCoverPreviewError(false);
                  }}
                  placeholder="https://... (cole o link da imagem ou escolha um arquivo abaixo)"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                />
                <div className="pt-1 flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-xs font-medium text-[#D2CEC5] cursor-pointer transition-colors">
                    <ImageIcon className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                    <span>Escolher imagem do computador</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleCoverFileChange(e)}
                      className="sr-only"
                    />
                  </label>
                  {imageUrl && !coverPreviewError && (
                    <div className="w-24 h-14 rounded-lg overflow-hidden border border-white/10 bg-[#18181D] shrink-0">
                      <img
                        src={imageUrl}
                        alt="Pré-visualização da capa"
                        referrerPolicy="no-referrer"
                        onError={() => setCoverPreviewError(true)}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  {coverPreviewError && (
                    <span className="text-[11px] text-amber-300">
                      Não foi possível carregar a prévia deste link.
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="video-year" className="block text-xs font-medium text-[#D2CEC5]">
                    Ano
                  </label>
                  <input
                    id="video-year"
                    type="number"
                    min={1900}
                    max={2100}
                    value={yearInput}
                    onChange={(e) => setYearInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] tabular-nums focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="video-age" className="block text-xs font-medium text-[#D2CEC5]">
                    Classificação
                  </label>
                  <select
                    id="video-age"
                    value={ageRating}
                    onChange={(e) => setAgeRating(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] focus:outline-none focus:border-[#E5A93B]"
                  >
                    {AGE_RATINGS.map((rating) => (
                      <option key={rating} value={rating}>
                        {rating}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="video-synopsis" className="block text-xs font-medium text-[#D2CEC5]">
                  Descrição curta (opcional)
                </label>
                <textarea
                  id="video-synopsis"
                  rows={2}
                  maxLength={500}
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  placeholder="Resumo da mensagem ou filme..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                />
              </div>

              {videoError && (
                <p className="text-xs text-red-400" role="alert">
                  {videoError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                {editingVideo ? (
                  <button
                    type="button"
                    onClick={() => {
                      resetVideoForm();
                      setVideoSuccess('');
                    }}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer"
                  >
                    Cancelar edição
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  disabled={videoSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  {videoSubmitting
                    ? 'Salvando...'
                    : editingVideo
                    ? 'Salvar alterações'
                    : 'Salvar e Assistir'}
                </button>
              </div>
            </form>

            {/* Registered Catalog List with Edit & Delete */}
            <div className="px-6 pb-6 pt-4 border-t border-white/[0.06] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#F5F3EF]">
                    Filmes e vídeos cadastrados ({managedVideos.length})
                  </h3>
                  <p className="text-xs text-[#A19E97]">
                    Clique em Editar para alterar título, link, categoria ou detalhes, ou em Excluir para remover.
                  </p>
                </div>
              </div>

              {managedVideos.length > 3 && (
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#A19E97] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={catalogFilter}
                    onChange={(e) => setCatalogFilter(e.target.value)}
                    placeholder="Filtrar registros por nome, categoria ou ministério..."
                    aria-label="Filtrar registros cadastrados"
                    className="w-full pl-8 pr-3.5 py-2 rounded-lg bg-[#18181D] border border-white/10 text-xs text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>
              )}

              {managedVideos.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#A19E97] rounded-xl bg-[#18181D] border border-white/[0.06]">
                  Nenhum filme ou vídeo cadastrado ainda. Preencha o formulário acima para publicar o primeiro.
                </p>
              ) : filteredManagedVideos.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#A19E97] rounded-xl bg-[#18181D] border border-white/[0.06]">
                  Nenhum registro encontrado para &ldquo;{catalogFilter}&rdquo;.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-xl bg-[#18181D] border border-white/[0.06]">
                  {filteredManagedVideos.map((v) => {
                    const isEditingRow = editingVideo?.id === v.id;
                    const isConfirmingDelete = confirmDeleteId === v.id;
                    const isLocal = v.id.startsWith('local-');

                    return (
                      <div
                        key={v.id}
                        className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isEditingRow ? 'bg-[#E5A93B]/[0.06]' : ''
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-[#F5F3EF] truncate">
                            {v.title}
                          </p>
                          <p className="text-xs text-[#A19E97] truncate">
                            <span>{formatCategoryLabel(v.category)}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{v.directorOrMinister}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums">{v.year}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{v.videoUrl ? 'Com link' : 'Sem link'}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{v.imageUrl ? 'Com capa' : 'Sem capa'}</span>
                            {isLocal && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>Sessão local</span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span
                            className="inline-flex items-center gap-1.5 text-[11px] text-[#A19E97] tabular-nums whitespace-nowrap mr-1"
                            title="Data e horário de inclusão"
                          >
                            <Clock className="w-3.5 h-3.5 text-[#E5A93B]/80 shrink-0" aria-hidden="true" />
                            <span>{formatInclusionDateTime(v.createdAtMs, v.id)}</span>
                          </span>
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingId === v.id}
                                onClick={() => void handleDeleteVideo(v)}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer min-h-[36px]"
                              >
                                {deletingId === v.id ? 'Excluindo...' : 'Confirmar exclusão'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === v.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-3 py-1.5 rounded-lg bg-[#23232A] hover:bg-[#2C2C35] text-xs font-medium text-[#D2CEC5] transition-colors whitespace-nowrap cursor-pointer min-h-[36px]"
                              >
                                Cancelar
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditingVideo(v)}
                                aria-label={`Editar ${v.title}`}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                                  isEditingRow
                                    ? 'bg-[#E5A93B] border-[#E5A93B] text-[#08080A] font-semibold'
                                    : 'bg-[#111115] hover:bg-[#23232A] border-white/10 text-[#F5F3EF]'
                                }`}
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isEditingRow ? 'Editando' : 'Editar'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(v.id)}
                                aria-label={`Excluir ${v.title}`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111115] hover:bg-red-500/15 border border-white/10 hover:border-red-500/40 text-xs font-medium text-[#D2CEC5] hover:text-red-300 transition-colors whitespace-nowrap cursor-pointer min-h-[36px]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Excluir</span>
                              </button>
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111115] border border-white/[0.08] text-xs font-medium text-[#D2CEC5] tabular-nums whitespace-nowrap min-h-[36px]"
                                title="Quantidade de curtidas"
                                aria-label={`${
                                  isLocal
                                    ? localLikesMap[v.id] ?? v.likesCount ?? 0
                                    : v.likesCount ?? 0
                                } curtidas`}
                              >
                                <ThumbsUp className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                                <span>
                                  {isLocal
                                    ? localLikesMap[v.id] ?? v.likesCount ?? 0
                                    : v.likesCount ?? 0}
                                </span>
                              </span>
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111115] border border-white/[0.08] text-xs font-medium text-[#D2CEC5] tabular-nums whitespace-nowrap min-h-[36px]"
                                title="Quantidade de visualizações"
                                aria-label={`${
                                  isLocal
                                    ? localViewsMap[v.id] ?? v.viewsCount ?? 0
                                    : v.viewsCount ?? 0
                                } visualizações`}
                              >
                                <Eye className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
                                <span>
                                  {isLocal
                                    ? localViewsMap[v.id] ?? v.viewsCount ?? 0
                                    : v.viewsCount ?? 0}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
