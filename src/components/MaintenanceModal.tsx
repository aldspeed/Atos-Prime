import React, { useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { Lock, LogOut, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { MediaCategory, MediaItem } from '../types/media';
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
  onClose: () => void;
  onAddLocalVideo: (item: MediaItem) => void;
  onPlayVideo: (item: MediaItem) => void;
}

const CATEGORIES: MediaCategory[] = [
  'Filmes',
  'Shorts',
  'Louvor',
  'Pregações',
  'Documentários',
  'Infantil',
];

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const MaintenanceModal: React.FC<MaintenanceModalProps> = ({
  isOpen,
  user,
  authReady,
  cloudVideos,
  onClose,
  onAddLocalVideo,
  onPlayVideo,
}) => {
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Add-video form fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MediaCategory>('Pregações');
  const [minister, setMinister] = useState('');
  const [scriptureRef, setScriptureRef] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [videoError, setVideoError] = useState('');
  const [videoSubmitting, setVideoSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAuthError('');
    setVideoError('');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAuthorizedAdmin = Boolean(
    user && user.email === ADMIN_EMAIL && user.emailVerified
  );

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.includes('unauthorized-domain')) {
        setAuthError(
          'Domínio não autorizado no Firebase Authentication. Adicione este domínio em Firebase Console > Authentication > Settings > Authorized domains.'
        );
      } else {
        setAuthError('Não foi possível entrar com a conta Google. Tente novamente.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setAuthError('');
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
  };

  const resetVideoForm = () => {
    setTitle('');
    setMinister('');
    setScriptureRef('');
    setVideoUrl('');
    setSynopsis('');
    setVideoError('');
  };

  const handleVideoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVideoError('');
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
    if (trimmedUrl.startsWith('blob:')) {
      const localItem: MediaItem = {
        id: `local-${Date.now()}`,
        title: trimmedTitle,
        subtitle: (synopsis.trim() || 'Vídeo local reproduzido nesta sessão.').slice(0, 280),
        category,
        year: new Date().getFullYear(),
        durationLabel: 'Local',
        durationSeconds: 180,
        ageRating: 'Livre',
        directorOrMinister: (minister.trim() || 'Biblioteca Pessoal').slice(0, 80),
        scriptureRef: (scriptureRef.trim() || 'Salmos 119:105').slice(0, 60),
        scriptureText: 'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.',
        synopsis: (
          synopsis.trim() ||
          'Arquivo local reproduzido nesta sessão no Atos Prime.'
        ).slice(0, 500),
        posterMotif: 'sanctuary-arch',
        accentHex: '#E5A93B',
        videoUrl: trimmedUrl,
        isCustom: true,
        chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
        subtitles: [],
      };
      onAddLocalVideo(localItem);
      resetVideoForm();
      onClose();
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
    const cleanSubtitle = (
      synopsis.trim() || 'Conteúdo cadastrado na manutenção.'
    ).slice(0, 280);
    const cleanSynopsis = (
      synopsis.trim() || 'Conteúdo cristão cadastrado pela administração do Atos Prime.'
    ).slice(0, 500);
    const cleanMinister = (minister.trim() || 'Ministério Atos Prime').slice(0, 80);
    const cleanScriptureRef = (scriptureRef.trim() || 'Salmos 119:105').slice(0, 60);

    const payload: Record<string, unknown> = {
      title: trimmedTitle,
      subtitle: cleanSubtitle,
      category,
      year: new Date().getFullYear(),
      durationLabel: category === 'Shorts' ? 'Short' : 'Novo',
      durationSeconds: 180,
      ageRating: 'Livre',
      directorOrMinister: cleanMinister,
      scriptureRef: cleanScriptureRef,
      scriptureText: 'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.',
      synopsis: cleanSynopsis,
      posterMotif: 'sanctuary-arch',
      accentHex: '#E5A93B',
      isCustom: true,
      ownerUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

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
        year: new Date().getFullYear(),
        durationLabel: category === 'Shorts' ? 'Short' : 'Novo',
        durationSeconds: 180,
        ageRating: 'Livre',
        directorOrMinister: cleanMinister,
        scriptureRef: cleanScriptureRef,
        scriptureText: 'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.',
        synopsis: cleanSynopsis,
        posterMotif: 'sanctuary-arch',
        accentHex: '#E5A93B',
        videoUrl: trimmedUrl || undefined,
        isCustom: true,
        chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
        subtitles: [],
      };
      resetVideoForm();
      onClose();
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

  const handleDeleteVideo = async (videoId: string) => {
    setDeletingId(videoId);
    try {
      await deleteDoc(doc(db, 'videos', videoId));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `videos/${videoId}`);
      } catch {
        setVideoError('Não foi possível remover o vídeo.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="maintenance-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111115] border border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {isAuthorizedAdmin ? (
              <ShieldCheck className="w-5 h-5 text-[#E5A93B]" aria-hidden="true" />
            ) : (
              <Lock className="w-5 h-5 text-[#E5A93B]" aria-hidden="true" />
            )}
            <h2
              id="maintenance-modal-title"
              className="font-editorial text-xl font-semibold text-[#F5F3EF]"
            >
              {isAuthorizedAdmin
                ? 'Manutenção — Adicionar Vídeo Gospel'
                : 'Manutenção'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar manutenção"
            className="w-9 h-9 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {!authReady ? (
          <div className="p-8 text-center text-sm text-[#A19E97]">
            Verificando sessão na nuvem...
          </div>
        ) : !user ? (
          <div className="p-6 space-y-5">
            <div className="p-4 rounded-xl bg-[#18181D] border border-white/[0.06] space-y-1.5">
              <p className="text-sm font-medium text-[#F5F3EF]">
                Acesso exclusivo do administrador
              </p>
              <p className="text-xs text-[#A19E97] leading-relaxed">
                Entre com a conta Google autorizada ({ADMIN_EMAIL}) para cadastrar e gerenciar vídeos sincronizados na nuvem e disponíveis na Vercel.
              </p>
            </div>

            {authError && (
              <p className="text-xs text-red-400" role="alert">
                {authError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={authSubmitting}
                className="px-5 py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
              >
                {authSubmitting ? 'Conectando...' : 'Entrar com Google'}
              </button>
            </div>
          </div>
        ) : !isAuthorizedAdmin ? (
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#D2CEC5]">
              A conta <strong className="text-[#F5F3EF]">{user.email}</strong> não possui permissão de manutenção. Somente o administrador autorizado ({ADMIN_EMAIL}) pode cadastrar vídeos.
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
            <div className="px-6 py-2.5 bg-[#16161B] border-b border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-[#A19E97] truncate">
                Conectado como <strong className="text-[#F5F3EF]">{user.email}</strong>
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

            <form onSubmit={handleVideoSubmit} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="video-title" className="block text-xs font-medium text-[#D2CEC5]">
                  Título do filme, louvor ou pregação
                </label>
                <input
                  id="video-title"
                  type="text"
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
                        {cat}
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
                    value={minister}
                    onChange={(e) => setMinister(e.target.value)}
                    placeholder="Ex.: Igreja Batista Central"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="video-url" className="block text-xs font-medium text-[#D2CEC5]">
                  Link do vídeo (YouTube ou MP4/WebM) ou envie um arquivo
                </label>
                <input
                  id="video-url"
                  type="text"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                />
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
                {videoUrl.startsWith('blob:') && (
                  <p className="text-[11px] text-[#A19E97]">
                    Arquivos do computador tocam nesta sessão. Para sincronizar na Vercel e em outros dispositivos, use um link YouTube ou MP4.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="video-scripture" className="block text-xs font-medium text-[#D2CEC5]">
                  Referência Bíblica (opcional)
                </label>
                <input
                  id="video-scripture"
                  type="text"
                  value={scriptureRef}
                  onChange={(e) => setScriptureRef(e.target.value)}
                  placeholder="Ex.: João 3:16"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#18181D] border border-white/10 text-sm text-[#F5F3EF] placeholder:text-[#A19E97]/60 focus:outline-none focus:border-[#E5A93B]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="video-synopsis" className="block text-xs font-medium text-[#D2CEC5]">
                  Descrição curta (opcional)
                </label>
                <textarea
                  id="video-synopsis"
                  rows={2}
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
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#A19E97] hover:text-[#F5F3EF] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={videoSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
                >
                  {videoSubmitting ? 'Salvando...' : 'Salvar e Assistir'}
                </button>
              </div>
            </form>

            {cloudVideos.length > 0 && (
              <div className="px-6 pb-6 pt-2 border-t border-white/[0.06] space-y-2.5">
                <p className="text-xs font-semibold text-[#D2CEC5]">
                  Vídeos publicados na nuvem ({cloudVideos.length})
                </p>
                <div className="divide-y divide-white/[0.06] rounded-xl bg-[#18181D] border border-white/[0.06]">
                  {cloudVideos.map((v) => (
                    <div
                      key={v.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#F5F3EF] truncate">
                          {v.title}
                        </p>
                        <p className="text-[11px] text-[#A19E97] truncate">
                          {v.category} · {v.directorOrMinister}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={deletingId === v.id}
                        onClick={() => void handleDeleteVideo(v.id)}
                        aria-label={`Remover ${v.title}`}
                        className="p-2 rounded-lg text-[#A19E97] hover:text-red-400 hover:bg-white/[0.05] disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
