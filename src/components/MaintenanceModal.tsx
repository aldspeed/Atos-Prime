import React, { useEffect, useState } from 'react';
import { Lock, LogOut, ShieldCheck, Upload, X } from 'lucide-react';
import { MediaCategory, MediaItem } from '../types/media';

export interface MaintenanceAuthSession {
  token: string;
  username: string;
}

interface MaintenanceModalProps {
  isOpen: boolean;
  session: MaintenanceAuthSession | null;
  onSessionChange: (session: MaintenanceAuthSession | null) => void;
  onClose: () => void;
  onAddVideo: (item: MediaItem) => void;
}

const CATEGORIES: MediaCategory[] = [
  'Filmes',
  'Shorts',
  'Louvor',
  'Pregações',
  'Documentários',
  'Infantil',
];

export const MaintenanceModal: React.FC<MaintenanceModalProps> = ({
  isOpen,
  session,
  onSessionChange,
  onClose,
  onAddVideo,
}) => {
  // Server registration status
  const [statusLoading, setStatusLoading] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);

  // Auth form fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Add-video form fields (exact same fields & behavior inside Maintenance once logged in)
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MediaCategory>('Pregações');
  const [minister, setMinister] = useState('');
  const [scriptureRef, setScriptureRef] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [videoError, setVideoError] = useState('');
  const [videoSubmitting, setVideoSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAuthError('');
    setVideoError('');
    setStatusLoading(true);
    fetch('/api/maintenance/status', {
      headers: session?.token
        ? { Authorization: `Bearer ${session.token}` }
        : undefined,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Falha ao verificar status');
        const data = (await res.json()) as {
          isConfigured: boolean;
          authenticatedUser: string | null;
        };
        setIsConfigured(data.isConfigured);
        if (session && !data.authenticatedUser) {
          onSessionChange(null);
        }
      })
      .catch(() => {
        setIsConfigured(true);
      })
      .finally(() => {
        setStatusLoading(false);
      });
  }, [isOpen, session, onSessionChange]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (username.trim().length < 3) {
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

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/maintenance/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.username) {
        setAuthError(data.error || 'Não foi possível concluir o cadastro.');
        return;
      }
      setIsConfigured(true);
      setPassword('');
      setConfirmPassword('');
      onSessionChange({ token: data.token, username: data.username });
    } catch {
      setAuthError('Erro de conexão com o servidor.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!username.trim() || !password) {
      setAuthError('Preencha usuário e senha.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/maintenance/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.username) {
        setAuthError(data.error || 'Usuário ou senha incorretos.');
        return;
      }
      setPassword('');
      onSessionChange({ token: data.token, username: data.username });
    } catch {
      setAuthError('Erro de conexão com o servidor.');
    } finally {
      setAuthSubmitting(false);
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

  const handleVideoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVideoError('');
    if (!title.trim()) {
      setVideoError('Informe um título para o vídeo.');
      return;
    }
    if (!session?.token) {
      setVideoError('Sessão expirada. Faça login novamente.');
      return;
    }

    const trimmedUrl = videoUrl.trim();
    const isBlobFile = trimmedUrl.startsWith('blob:');

    if (isBlobFile) {
      const localItem: MediaItem = {
        id: `custom-${Date.now()}`,
        title: title.trim(),
        subtitle: synopsis.trim() || 'Vídeo adicionado à sua biblioteca pessoal.',
        category,
        year: new Date().getFullYear(),
        durationLabel: 'Pessoal',
        durationSeconds: 180,
        ageRating: 'Livre',
        directorOrMinister: minister.trim() || 'Biblioteca Pessoal',
        scriptureRef: scriptureRef.trim() || 'Salmos 119:105',
        scriptureText:
          'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.',
        synopsis:
          synopsis.trim() ||
          'Conteúdo cristão importado pelo usuário para exibição no Atos Prime.',
        posterMotif: 'sanctuary-arch',
        accentHex: '#E5A93B',
        videoUrl: trimmedUrl,
        isCustom: true,
        chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
        subtitles: [],
      };
      onAddVideo(localItem);
      resetVideoForm();
      onClose();
      return;
    }

    setVideoSubmitting(true);
    try {
      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          category,
          directorOrMinister: minister.trim(),
          scriptureRef: scriptureRef.trim(),
          videoUrl: trimmedUrl || undefined,
          synopsis: synopsis.trim(),
        }),
      });

      const data = (await res.json()) as { video?: MediaItem; error?: string };
      if (!res.ok || !data.video) {
        if (res.status === 401) {
          onSessionChange(null);
        }
        setVideoError(data.error || 'Não foi possível salvar o vídeo.');
        return;
      }

      onAddVideo(data.video);
      resetVideoForm();
      onClose();
    } catch {
      setVideoError('Erro ao salvar o vídeo no servidor.');
    } finally {
      setVideoSubmitting(false);
    }
  };

  const resetVideoForm = () => {
    setTitle('');
    setMinister('');
    setScriptureRef('');
    setVideoUrl('');
    setSynopsis('');
    setVideoError('');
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
            {session ? (
              <ShieldCheck className="w-5 h-5 text-[#E5A93B]" aria-hidden="true" />
            ) : (
              <Lock className="w-5 h-5 text-[#E5A93B]" aria-hidden="true" />
            )}
            <h2
              id="maintenance-modal-title"
              className="font-editorial text-xl font-semibold text-[#F5F3EF]"
            >
              {session ? 'Manutenção — Adicionar Vídeo Gospel' : 'Manutenção'}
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
        {statusLoading ? (
          <div className="p-8 text-center text-sm text-[#A19E97]">
            Verificando acesso de manutenção...
          </div>
        ) : !session ? (
          isConfigured === false ? (
            /* One-time Owner Registration */
            <form onSubmit={handleRegister} className="p-6 space-y-4">
              <div className="p-4 rounded-xl bg-[#18181D] border border-white/[0.06] space-y-1">
                <p className="text-sm font-medium text-[#F5F3EF]">
                  Primeiro acesso: cadastre seu usuário e senha
                </p>
                <p className="text-xs text-[#A19E97] leading-relaxed">
                  Este cadastro é único. Depois de concluído, somente o usuário e a senha cadastrados poderão entrar na área de manutenção.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-reg-user" className="block text-xs font-medium text-[#D2CEC5]">
                  Usuário
                </label>
                <input
                  id="admin-reg-user"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Escolha seu nome de usuário"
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
                <p className="text-xs text-red-400" role="alert">
                  {authError}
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
                  disabled={authSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
                >
                  {authSubmitting ? 'Cadastrando...' : 'Cadastrar e Entrar'}
                </button>
              </div>
            </form>
          ) : (
            /* Admin Login */
            <form onSubmit={handleLogin} className="p-6 space-y-4">
              <p className="text-sm text-[#A19E97]">
                Área restrita. Informe seu usuário e senha para acessar a aba de adicionar vídeos.
              </p>

              <div className="space-y-1.5">
                <label htmlFor="admin-login-user" className="block text-xs font-medium text-[#D2CEC5]">
                  Usuário
                </label>
                <input
                  id="admin-login-user"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Seu usuário"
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
                <p className="text-xs text-red-400" role="alert">
                  {authError}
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
                  disabled={authSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-[#E5A93B] hover:bg-[#EDA829] disabled:opacity-60 text-[#08080A] font-semibold text-sm transition-colors cursor-pointer"
                >
                  {authSubmitting ? 'Entrando...' : 'Entrar'}
                </button>
              </div>
            </form>
          )
        ) : (
          /* Authenticated: Exact "Adicionar Vídeo" Tab Inside Maintenance */
          <div>
            <div className="px-6 py-2.5 bg-[#16161B] border-b border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-[#A19E97]">
                Conectado como <strong className="text-[#F5F3EF]">{session.username}</strong>
              </span>
              <button
                type="button"
                onClick={() => onSessionChange(null)}
                className="inline-flex items-center gap-1.5 text-[#A19E97] hover:text-[#E5A93B] transition-colors cursor-pointer"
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
          </div>
        )}
      </div>
    </div>
  );
};
