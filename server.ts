import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.resolve(DATA_DIR, 'maintenance-auth.json');
const VIDEOS_FILE = path.resolve(DATA_DIR, 'custom-videos.json');

// Verify path confinement inside DATA_DIR
function assertInsideDataDir(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Caminho inválido fora do diretório de dados.');
  }
  return resolved;
}

interface StoredAdmin {
  username: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
}

interface StoredVideo {
  id: string;
  title: string;
  subtitle: string;
  category: 'Filmes' | 'Shorts' | 'Louvor' | 'Pregações' | 'Documentários' | 'Infantil';
  year: number;
  durationLabel: string;
  durationSeconds: number;
  ageRating: string;
  directorOrMinister: string;
  scriptureRef: string;
  scriptureText: string;
  synopsis: string;
  posterMotif: 'sanctuary-arch';
  accentHex: string;
  videoUrl?: string;
  isCustom: true;
  chapters: Array<{ id: string; title: string; startTime: number }>;
  subtitles: never[];
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStoredAdmin(): StoredAdmin | null {
  try {
    const safePath = assertInsideDataDir(AUTH_FILE);
    if (!fs.existsSync(safePath)) return null;
    const raw = fs.readFileSync(safePath, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdmin;
    if (parsed && typeof parsed.username === 'string' && typeof parsed.passwordHash === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredAdmin(admin: StoredAdmin): void {
  ensureDataDir();
  const safePath = assertInsideDataDir(AUTH_FILE);
  fs.writeFileSync(safePath, JSON.stringify(admin, null, 2), 'utf8');
}

function readStoredVideos(): StoredVideo[] {
  try {
    const safePath = assertInsideDataDir(VIDEOS_FILE);
    if (!fs.existsSync(safePath)) return [];
    const raw = fs.readFileSync(safePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredVideo[]) : [];
  } catch {
    return [];
  }
}

function writeStoredVideos(videos: StoredVideo[]): void {
  ensureDataDir();
  const safePath = assertInsideDataDir(VIDEOS_FILE);
  fs.writeFileSync(safePath, JSON.stringify(videos, null, 2), 'utf8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { sub: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!safeEqualHex(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

function isAllowedVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function requireMaintenanceAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }
  (req as Request & { adminUser?: string }).adminUser = verified.sub;
  next();
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Check whether an administrator has already been registered or configured via env
  app.get('/api/maintenance/status', (req: Request, res: Response) => {
    const envPasscode = process.env.MAINTENANCE_PASSCODE?.trim();
    const envUser = process.env.MAINTENANCE_USER?.trim();
    const stored = readStoredAdmin();
    const isConfigured = Boolean(envPasscode || stored);

    let authenticatedUser: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const verified = verifySessionToken(authHeader.slice('Bearer '.length).trim());
      if (verified) authenticatedUser = verified.sub;
    }

    res.json({
      isConfigured,
      requiresUsername: Boolean(!envPasscode || envUser),
      authenticatedUser,
    });
  });

  // One-time administrator registration (locks permanently once claimed)
  app.post('/api/maintenance/register', (req: Request, res: Response) => {
    const envPasscode = process.env.MAINTENANCE_PASSCODE?.trim();
    if (envPasscode || readStoredAdmin()) {
      res.status(409).json({
        error: 'O administrador já está cadastrado. Faça login com seu usuário e senha.',
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (username.length < 3 || username.length > 40) {
      res.status(400).json({ error: 'O usuário deve ter entre 3 e 40 caracteres.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);

    writeStoredAdmin({
      username,
      salt,
      passwordHash,
      createdAt: Date.now(),
    });

    const token = signSessionToken(username);
    res.status(201).json({ token, username });
  });

  // Login for registered administrator
  app.post('/api/maintenance/login', (req: Request, res: Response) => {
    const body = req.body as { username?: unknown; password?: unknown };
    const usernameInput = typeof body.username === 'string' ? body.username.trim() : '';
    const passwordInput = typeof body.password === 'string' ? body.password : '';

    if (!usernameInput || !passwordInput) {
      res.status(400).json({ error: 'Informe usuário e senha.' });
      return;
    }

    const envPasscode = process.env.MAINTENANCE_PASSCODE?.trim();
    const envUser = process.env.MAINTENANCE_USER?.trim();

    if (envPasscode) {
      const expectedUser = envUser || usernameInput;
      const userMatches = safeEqualHex(usernameInput.toLowerCase(), expectedUser.toLowerCase());
      const passMatches = safeEqualHex(passwordInput, envPasscode);
      if (!userMatches || !passMatches) {
        res.status(401).json({ error: 'Usuário ou senha incorretos.' });
        return;
      }
      const token = signSessionToken(expectedUser);
      res.json({ token, username: expectedUser });
      return;
    }

    const stored = readStoredAdmin();
    if (!stored) {
      res.status(404).json({ error: 'Nenhum administrador cadastrado ainda.' });
      return;
    }

    const userMatches = safeEqualHex(
      usernameInput.toLowerCase(),
      stored.username.toLowerCase()
    );
    const candidateHash = hashPassword(passwordInput, stored.salt);
    const passMatches = safeEqualHex(candidateHash, stored.passwordHash);

    if (!userMatches || !passMatches) {
      res.status(401).json({ error: 'Usuário ou senha incorretos.' });
      return;
    }

    const token = signSessionToken(stored.username);
    res.json({ token, username: stored.username });
  });

  // Public read of custom catalog videos
  app.get('/api/videos', (_req: Request, res: Response) => {
    res.json({ videos: readStoredVideos() });
  });

  // Protected write for adding a video inside Maintenance
  app.post('/api/videos', requireMaintenanceAuth, (req: Request, res: Response) => {
    const body = req.body as Partial<StoredVideo>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const allowedCategories = ['Filmes', 'Shorts', 'Louvor', 'Pregações', 'Documentários', 'Infantil'];
    const category =
      typeof body.category === 'string' && allowedCategories.includes(body.category)
        ? (body.category as StoredVideo['category'])
        : 'Pregações';

    if (!title || title.length > 120) {
      res.status(400).json({ error: 'Informe um título válido.' });
      return;
    }

    let cleanUrl: string | undefined;
    if (typeof body.videoUrl === 'string' && body.videoUrl.trim()) {
      const candidate = body.videoUrl.trim();
      if (!isAllowedVideoUrl(candidate)) {
        res.status(400).json({ error: 'Informe um link HTTP ou HTTPS válido.' });
        return;
      }
      cleanUrl = candidate;
    }

    const newVideo: StoredVideo = {
      id: `custom-${Date.now()}`,
      title,
      subtitle:
        typeof body.synopsis === 'string' && body.synopsis.trim()
          ? body.synopsis.trim().slice(0, 280)
          : 'Vídeo adicionado na manutenção.',
      category,
      year: new Date().getFullYear(),
      durationLabel: 'Pessoal',
      durationSeconds: 180,
      ageRating: 'Livre',
      directorOrMinister:
        typeof body.directorOrMinister === 'string' && body.directorOrMinister.trim()
          ? body.directorOrMinister.trim().slice(0, 80)
          : 'Biblioteca Pessoal',
      scriptureRef:
        typeof body.scriptureRef === 'string' && body.scriptureRef.trim()
          ? body.scriptureRef.trim().slice(0, 60)
          : 'Salmos 119:105',
      scriptureText: 'Lâmpada para os meus pés é Tua palavra, e luz para o meu caminho.',
      synopsis:
        typeof body.synopsis === 'string' && body.synopsis.trim()
          ? body.synopsis.trim().slice(0, 500)
          : 'Conteúdo cristão cadastrado pela administração do Atos Prime.',
      posterMotif: 'sanctuary-arch',
      accentHex: '#E5A93B',
      videoUrl: cleanUrl,
      isCustom: true,
      chapters: [{ id: 'c1', title: 'Início', startTime: 0 }],
      subtitles: [],
    };

    const existing = readStoredVideos();
    writeStoredVideos([newVideo, ...existing]);
    res.status(201).json({ video: newVideo });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Atos Prime server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
