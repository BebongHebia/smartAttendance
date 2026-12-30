import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { buildSeedDatabase } from './src/data/seedData';
import type { AdminUser, SmartAttendanceDatabase } from './src/types/schema';
import {
  getJsonFileStats,
  readJsonDatabase,
  writeJsonDatabase,
} from './server/jsonStore';
import {
  generateMysqlBackupSql,
  readMysqlDatabase,
  testMysqlConnection,
  writeMysqlDatabase,
} from './server/mysqlStore';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isValidSqlIdentifier,
  sanitizeDatabase,
  sanitizeUser,
  verifyPassword,
} from './server/security';
import type { DatabaseDriver, MysqlConfig, ServerConfigState } from './server/types';

interface SessionRecord {
  userId: number;
  username: string;
  expiresAt: number;
}

const SESSION_COOKIE_NAME = 'sa_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const SESSIONS_FILE = path.resolve(DATA_DIR, 'sessions.json');
if (!SESSIONS_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Resolved session store path escapes data directory.');
}

const sessions = new Map<string, SessionRecord>();

function pruneExpiredSessions(now = Date.now()): boolean {
  let removed = false;
  for (const [tokenHash, record] of sessions.entries()) {
    if (!record || typeof record.expiresAt !== 'number' || now > record.expiresAt) {
      sessions.delete(tokenHash);
      removed = true;
    }
  }
  return removed;
}

function loadSessionsFromDisk(): void {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, SessionRecord>;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    sessions.clear();
    for (const [tokenHash, record] of Object.entries(parsed)) {
      if (
        /^[a-f0-9]{64}$/.test(tokenHash) &&
        record &&
        typeof record.userId === 'number' &&
        typeof record.username === 'string' &&
        typeof record.expiresAt === 'number' &&
        record.expiresAt > now
      ) {
        sessions.set(tokenHash, record);
      }
    }
  } catch {
    sessions.clear();
  }
}

function persistSessionsToDisk(): void {
  try {
    pruneExpiredSessions();
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const obj: Record<string, SessionRecord> = {};
    for (const [tokenHash, record] of sessions.entries()) {
      obj[tokenHash] = record;
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist sessions file:', err instanceof Error ? err.message : err);
  }
}

function createPersistedSession(user: AdminUser): string {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  sessions.set(tokenHash, {
    userId: user.id,
    username: user.username,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  persistSessionsToDisk();
  return token;
}

function deletePersistedSession(token: string | null): void {
  if (!token) return;
  const tokenHash = hashSessionToken(token);
  if (sessions.delete(tokenHash)) {
    persistSessionsToDisk();
  }
}

loadSessionsFromDisk();

const DEFAULT_ADMIN_USERNAME = (process.env.DEFAULT_ADMIN_USERNAME || 'admin').trim() || 'admin';
const DEFAULT_ADMIN_NAME =
  (process.env.DEFAULT_ADMIN_NAME || 'System Administrator').trim() || 'System Administrator';

const runtimeConfig: ServerConfigState = {
  activeDriver: process.env.DB_DRIVER === 'mysql' ? 'mysql' : 'json',
  mysql: {
    host: (process.env.MYSQL_HOST || 'localhost').trim(),
    port: Number(process.env.MYSQL_PORT || 3306) || 3306,
    user: (process.env.MYSQL_USER || 'root').trim(),
    password: process.env.MYSQL_PASSWORD ?? '',
    database: (process.env.MYSQL_DATABASE || 'smar_attendance_db').trim(),
  },
};

let lastJsonMirrorAt: string | null = null;
let lastMirrorError: string | null = null;

function mirrorSnapshotToJson(db: SmartAttendanceDatabase): boolean {
  try {
    writeJsonDatabase(db);
    lastJsonMirrorAt = new Date().toISOString();
    lastMirrorError = null;
    return true;
  } catch (err) {
    lastMirrorError = err instanceof Error ? err.message : 'Unable to write JSON mirror file.';
    console.warn('JSON mirror write failed:', lastMirrorError);
    return false;
  }
}

function countAcademicRecords(db: SmartAttendanceDatabase): number {
  return (
    db.schools.length +
    db.school_years.length +
    db.sections.length +
    db.school_year_sections.length +
    db.school_year_section_details.length +
    db.subjects.length +
    db.teachers.length +
    db.subject_teaches.length +
    db.subscriptions.length +
    db.students.length +
    db.classes.length +
    db.attendances.length +
    db.attendance_details.length
  );
}

function buildEmptyDatabasePreservingUsers(users: AdminUser[]): SmartAttendanceDatabase {
  return {
    users,
    schools: [],
    school_years: [],
    sections: [],
    school_year_sections: [],
    school_year_section_details: [],
    subjects: [],
    teachers: [],
    subject_teaches: [],
    subscriptions: [],
    students: [],
    classes: [],
    attendances: [],
    attendance_details: [],
  };
}

function createSeedWithSafeAdmin(): SmartAttendanceDatabase {
  const seed = buildSeedDatabase();
  const envPass = process.env.DEFAULT_ADMIN_PASSWORD ?? '';
  const defaultAdmin: AdminUser = {
    id: 1,
    userCode: 'USR-001',
    completeName: DEFAULT_ADMIN_NAME,
    username: DEFAULT_ADMIN_USERNAME,
    passwordHash: envPass ? hashPassword(envPass) : '',
    role: 'Super Admin',
  };
  return {
    ...seed,
    users: [defaultAdmin],
  };
}

function applyEnvDefaultAdmin(db: SmartAttendanceDatabase): boolean {
  const envPass = process.env.DEFAULT_ADMIN_PASSWORD ?? '';
  if (!envPass) return false;
  const idx = db.users.findIndex(
    (u) => u.username.toLowerCase() === DEFAULT_ADMIN_USERNAME.toLowerCase()
  );
  if (idx >= 0) {
    db.users[idx] = {
      ...db.users[idx],
      passwordHash: hashPassword(envPass),
      role: 'Super Admin',
    };
  } else {
    const nextId = db.users.length > 0 ? Math.max(...db.users.map((u) => u.id)) + 1 : 1;
    db.users.push({
      id: nextId,
      userCode: `USR-${String(nextId).padStart(3, '0')}`,
      completeName: DEFAULT_ADMIN_NAME,
      username: DEFAULT_ADMIN_USERNAME,
      passwordHash: hashPassword(envPass),
      role: 'Super Admin',
    });
  }
  return true;
}

async function loadActiveDatabase(): Promise<SmartAttendanceDatabase> {
  if (runtimeConfig.activeDriver === 'mysql') {
    const mysqlDb = await readMysqlDatabase(runtimeConfig.mysql);
    if (mysqlDb.schools.length === 0 && mysqlDb.users.length === 0) {
      const jsonDb = readJsonDatabase() ?? createSeedWithSafeAdmin();
      applyEnvDefaultAdmin(jsonDb);
      await writeMysqlDatabase(runtimeConfig.mysql, jsonDb);
      mirrorSnapshotToJson(jsonDb);
      return jsonDb;
    }
    if (applyEnvDefaultAdmin(mysqlDb)) {
      await writeMysqlDatabase(runtimeConfig.mysql, mysqlDb);
    }
    // Keep JSON mirror synchronized with the MySQL source of truth
    mirrorSnapshotToJson(mysqlDb);
    return mysqlDb;
  }

  let jsonDb = readJsonDatabase();
  if (!jsonDb) {
    jsonDb = createSeedWithSafeAdmin();
    writeJsonDatabase(jsonDb);
    return jsonDb;
  }
  // Ensure legacy client-side hashes are cleared unless claimed via scrypt
  let changed = false;
  jsonDb.users = jsonDb.users.map((u) => {
    if (u.passwordHash && !u.passwordHash.startsWith('scrypt$')) {
      changed = true;
      return { ...u, passwordHash: '' };
    }
    return u;
  });
  if (applyEnvDefaultAdmin(jsonDb)) changed = true;
  if (changed) writeJsonDatabase(jsonDb);
  return jsonDb;
}

async function saveActiveDatabase(db: SmartAttendanceDatabase): Promise<void> {
  if (runtimeConfig.activeDriver === 'mysql') {
    await writeMysqlDatabase(runtimeConfig.mysql, db);
    // Dual persistence: JSON file always mirrors the committed MySQL database
    mirrorSnapshotToJson(db);
  } else {
    writeJsonDatabase(db);
    lastJsonMirrorAt = new Date().toISOString();
    lastMirrorError = null;
  }
}

function hasUsableAdminPassword(db: SmartAttendanceDatabase): boolean {
  return db.users.some((u) => Boolean(u.passwordHash && u.passwordHash.startsWith('scrypt$')));
}

function parseCookies(headerValue: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headerValue) return result;
  for (const part of headerValue.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  return req.secure || (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https');
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function extractCookieToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  return token && token.trim() ? token.trim() : null;
}

function isSafeMutationSource(req: Request): boolean {
  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader === 'SmartAttendance') {
    return true;
  }
  const origin = req.headers.origin;
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
  if (typeof origin === 'string' && typeof host === 'string' && host.trim()) {
    try {
      const originHost = new URL(origin).host;
      return originHost.toLowerCase() === host.split(',')[0].trim().toLowerCase();
    } catch {
      return false;
    }
  }
  return false;
}

function getAuthenticatedSession(
  req: Request
): { token: string; tokenHash: string; source: 'bearer' | 'cookie'; session: SessionRecord } | null {
  const bearer = extractBearerToken(req);
  const token = bearer ?? extractCookieToken(req);
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const session = sessions.get(tokenHash);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(tokenHash);
    persistSessionsToDisk();
    return null;
  }
  return { token, tokenHash, source: bearer ? 'bearer' : 'cookie', session };
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = getAuthenticatedSession(req);
  if (!auth) {
    res.status(401).json({ ok: false, error: 'Authentication required. Please sign in.' });
    return;
  }
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (isMutation && auth.source === 'cookie' && !isSafeMutationSource(req)) {
    res.status(403).json({ ok: false, error: 'Request origin could not be verified.' });
    return;
  }
  next();
}

function normalizeMysqlOverride(input: unknown): MysqlConfig {
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const host = typeof body.host === 'string' && body.host.trim() ? body.host.trim() : runtimeConfig.mysql.host;
  const portRaw = Number(body.port ?? runtimeConfig.mysql.port);
  const port = Number.isInteger(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : runtimeConfig.mysql.port;
  const user = typeof body.user === 'string' && body.user.trim() ? body.user.trim() : runtimeConfig.mysql.user;
  const hasNewPassword = typeof body.password === 'string' && body.password.length > 0;
  const password = hasNewPassword ? (body.password as string) : runtimeConfig.mysql.password;
  const database =
    typeof body.database === 'string' && body.database.trim()
      ? body.database.trim()
      : runtimeConfig.mysql.database;

  if (!isValidSqlIdentifier(database)) {
    throw new Error('Database name may contain only letters, numbers, and underscores.');
  }
  return { host, port, user, password, database };
}

function isValidDatabasePayload(input: unknown): input is SmartAttendanceDatabase {
  if (!input || typeof input !== 'object') return false;
  const d = input as Record<string, unknown>;
  const requiredArrays = [
    'schools',
    'school_years',
    'sections',
    'school_year_sections',
    'school_year_section_details',
    'subjects',
    'teachers',
    'subject_teaches',
    'subscriptions',
    'students',
    'classes',
    'attendances',
    'attendance_details',
  ];
  return requiredArrays.every((k) => Array.isArray(d[k]));
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // Ensure initial database exists cleanly (falls back to JSON if MySQL unavailable at boot)
  try {
    await loadActiveDatabase();
  } catch (err) {
    console.warn(
      'Active MySQL driver unreachable at startup; falling back to JSON datafile:',
      err instanceof Error ? err.message : err
    );
    runtimeConfig.activeDriver = 'json';
    await loadActiveDatabase();
  }

  // Auth Status (public, no sensitive data)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const db = await loadActiveDatabase();
      const envPasswordSet = Boolean(process.env.DEFAULT_ADMIN_PASSWORD);
      res.json({
        ok: true,
        needsSetup: !envPasswordSet && !hasUsableAdminPassword(db),
        defaultAdminUsername: DEFAULT_ADMIN_USERNAME,
        defaultAdminName: DEFAULT_ADMIN_NAME,
        activeDriver: runtimeConfig.activeDriver,
        databaseName:
          runtimeConfig.activeDriver === 'mysql'
            ? runtimeConfig.mysql.database
            : 'smart_attendance.json',
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to check auth status.',
      });
    }
  });

  // One-time Default Admin Claim/Setup (locks itself once claimed or when DEFAULT_ADMIN_PASSWORD is set)
  app.post('/api/auth/setup', async (req, res) => {
    try {
      if (process.env.DEFAULT_ADMIN_PASSWORD) {
        res.status(403).json({ ok: false, error: 'Default admin is managed by server environment configuration.' });
        return;
      }
      const db = await loadActiveDatabase();
      if (hasUsableAdminPassword(db)) {
        res.status(403).json({ ok: false, error: 'Initial admin account has already been configured.' });
        return;
      }
      const username = String(req.body?.username ?? DEFAULT_ADMIN_USERNAME).trim();
      const completeName = String(req.body?.completeName ?? DEFAULT_ADMIN_NAME).trim();
      const password = String(req.body?.password ?? '');

      if (!username || !completeName || password.length < 6) {
        res.status(400).json({
          ok: false,
          error: 'Username, full name, and a password of at least 6 characters are required.',
        });
        return;
      }

      const passwordHash = hashPassword(password);
      const existingIdx = db.users.findIndex(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );
      let adminUser: AdminUser;
      if (existingIdx >= 0) {
        adminUser = {
          ...db.users[existingIdx],
          completeName,
          username,
          passwordHash,
          role: 'Super Admin',
        };
        db.users[existingIdx] = adminUser;
      } else {
        const nextId = db.users.length > 0 ? Math.max(...db.users.map((u) => u.id)) + 1 : 1;
        adminUser = {
          id: nextId,
          userCode: `USR-${String(nextId).padStart(3, '0')}`,
          completeName,
          username,
          passwordHash,
          role: 'Super Admin',
        };
        db.users = [adminUser, ...db.users.filter((u) => Boolean(u.passwordHash))];
      }

      await saveActiveDatabase(db);
      const token = createPersistedSession(adminUser);
      setSessionCookie(req, res, token);

      res.json({ ok: true, token, user: sanitizeUser(adminUser) });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to create default admin user.',
      });
    }
  });

  // Login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const username = String(req.body?.username ?? '').trim();
      const password = String(req.body?.password ?? '');
      if (!username || !password) {
        res.status(400).json({ ok: false, error: 'Username and password are required.' });
        return;
      }
      const db = await loadActiveDatabase();
      const user = db.users.find(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ ok: false, error: 'Invalid username or password.' });
        return;
      }
      const token = createPersistedSession(user);
      setSessionCookie(req, res, token);
      res.json({ ok: true, token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to sign in.',
      });
    }
  });

  // Logout
  app.post('/api/auth/logout', (req, res) => {
    const bearer = extractBearerToken(req);
    const cookie = extractCookieToken(req);
    if (bearer) deletePersistedSession(bearer);
    if (cookie) deletePersistedSession(cookie);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Current user
  app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
      const auth = getAuthenticatedSession(req)!;
      const db = await loadActiveDatabase();
      const user = db.users.find((u) => u.id === auth.session.userId);
      if (!user) {
        deletePersistedSession(auth.token);
        clearSessionCookie(req, res);
        res.status(401).json({ ok: false, error: 'Session user no longer exists.' });
        return;
      }
      res.json({ ok: true, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Auth check failed.' });
    }
  });

  // Fetch full database snapshot (password hashes stripped)
  app.get('/api/db', requireAuth, async (_req, res) => {
    try {
      const db = await loadActiveDatabase();
      res.json({
        ok: true,
        driver: runtimeConfig.activeDriver,
        data: sanitizeDatabase(db),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to read database.',
      });
    }
  });

  // Persist database changes (preserves server-side users & password hashes)
  app.put('/api/db', requireAuth, async (req, res) => {
    try {
      const payload = req.body?.data;
      if (!isValidDatabasePayload(payload)) {
        res.status(400).json({ ok: false, error: 'Invalid database payload structure.' });
        return;
      }
      const existing = await loadActiveDatabase();
      const merged: SmartAttendanceDatabase = {
        ...payload,
        users: existing.users,
      };
      await saveActiveDatabase(merged);
      res.json({ ok: true, driver: runtimeConfig.activeDriver });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save database changes.',
      });
    }
  });

  // Server-side Admin User CRUD (passwords always hashed via scrypt on server)
  app.post('/api/db/users', requireAuth, async (req, res) => {
    try {
      const userCode = String(req.body?.userCode ?? '').trim();
      const completeName = String(req.body?.completeName ?? '').trim();
      const username = String(req.body?.username ?? '').trim();
      const password = String(req.body?.password ?? '');
      const role = req.body?.role === 'Super Admin' ? 'Super Admin' : 'Admin';

      if (!userCode || !completeName || !username || password.length < 6) {
        res.status(400).json({
          ok: false,
          error: 'User code, full name, username, and password (6+ chars) are required.',
        });
        return;
      }

      const db = await loadActiveDatabase();
      const exists = db.users.some(
        (u) =>
          u.username.toLowerCase() === username.toLowerCase() ||
          u.userCode.toLowerCase() === userCode.toLowerCase()
      );
      if (exists) {
        res.status(409).json({ ok: false, error: 'Username or User Code already exists.' });
        return;
      }

      const nextId = db.users.length > 0 ? Math.max(...db.users.map((u) => u.id)) + 1 : 1;
      const newUser: AdminUser = {
        id: nextId,
        userCode,
        completeName,
        username,
        passwordHash: hashPassword(password),
        role,
      };
      db.users.push(newUser);
      await saveActiveDatabase(db);
      res.json({ ok: true, user: sanitizeUser(newUser) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Could not create user.' });
    }
  });

  app.put('/api/db/users/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const db = await loadActiveDatabase();
      const target = db.users.find((u) => u.id === id);
      if (!target) {
        res.status(404).json({ ok: false, error: 'Admin user not found.' });
        return;
      }
      const nextUsername = req.body?.username !== undefined ? String(req.body.username).trim() : target.username;
      const nextUserCode = req.body?.userCode !== undefined ? String(req.body.userCode).trim() : target.userCode;
      const conflict = db.users.some(
        (u) =>
          u.id !== id &&
          (u.username.toLowerCase() === nextUsername.toLowerCase() ||
            u.userCode.toLowerCase() === nextUserCode.toLowerCase())
      );
      if (conflict) {
        res.status(409).json({ ok: false, error: 'Username or User Code already exists.' });
        return;
      }
      const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      if (newPassword && newPassword.length < 6) {
        res.status(400).json({ ok: false, error: 'New password must be at least 6 characters.' });
        return;
      }
      const updated: AdminUser = {
        ...target,
        userCode: nextUserCode,
        completeName: req.body?.completeName !== undefined ? String(req.body.completeName).trim() : target.completeName,
        username: nextUsername,
        role: req.body?.role === 'Super Admin' ? 'Super Admin' : req.body?.role === 'Admin' ? 'Admin' : target.role,
        passwordHash: newPassword ? hashPassword(newPassword) : target.passwordHash,
      };
      db.users = db.users.map((u) => (u.id === id ? updated : u));
      await saveActiveDatabase(db);
      res.json({ ok: true, user: sanitizeUser(updated) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Could not update user.' });
    }
  });

  app.delete('/api/db/users/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const auth = getAuthenticatedSession(req)!;
      const db = await loadActiveDatabase();
      if (db.users.length <= 1) {
        res.status(400).json({ ok: false, error: 'At least one admin account must remain active.' });
        return;
      }
      if (auth.session.userId === id) {
        res.status(400).json({ ok: false, error: 'You cannot delete the account currently signed in.' });
        return;
      }
      db.users = db.users.filter((u) => u.id !== id);
      await saveActiveDatabase(db);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Could not delete user.' });
    }
  });

  // Reset academic sample data (preserves current admin users)
  app.post('/api/db/reset', requireAuth, async (_req, res) => {
    try {
      const existing = await loadActiveDatabase();
      const seed = buildSeedDatabase();
      const resetDb: SmartAttendanceDatabase = {
        ...seed,
        users: existing.users,
      };
      await saveActiveDatabase(resetDb);
      res.json({ ok: true, data: sanitizeDatabase(resetDb) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Unable to reset sample data.' });
    }
  });

  // Delete ALL academic/operational records while preserving admin login accounts
  app.post('/api/db/clear', requireAuth, async (req, res) => {
    try {
      if (req.body?.confirm !== 'DELETE') {
        res.status(400).json({
          ok: false,
          error: 'Confirmation text "DELETE" is required to wipe all records.',
        });
        return;
      }
      const existing = await loadActiveDatabase();
      const clearedDb = buildEmptyDatabasePreservingUsers(existing.users);
      await saveActiveDatabase(clearedDb);
      res.json({
        ok: true,
        driver: runtimeConfig.activeDriver,
        mirroredToJson: runtimeConfig.activeDriver === 'mysql' ? !lastMirrorError : true,
        data: sanitizeDatabase(clearedDb),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete all records.',
      });
    }
  });

  // Download MySQL SQL Backup (.sql)
  app.get('/api/db/backup/mysql', requireAuth, async (req, res) => {
    try {
      const allowFallback = req.query.fallback === 'active';
      const mysqlTest = await testMysqlConnection(runtimeConfig.mysql);
      let sourceDb: SmartAttendanceDatabase;
      let sourceLabel: 'mysql' | 'json-mirror';

      if (mysqlTest.ok) {
        sourceDb = await readMysqlDatabase(runtimeConfig.mysql);
        // Keep the local JSON file synchronized whenever backing up from MySQL
        mirrorSnapshotToJson(sourceDb);
        sourceLabel = 'mysql';
      } else if (allowFallback) {
        sourceDb = await loadActiveDatabase();
        sourceLabel = 'json-mirror';
      } else {
        res.status(503).json({
          ok: false,
          mysqlUnavailable: true,
          error: `MySQL is currently unreachable (${mysqlTest.message}).`,
        });
        return;
      }

      const sqlDump = generateMysqlBackupSql(runtimeConfig.mysql.database, sourceDb);
      const stamp = new Date().toISOString().slice(0, 10);
      const safeDb = isValidSqlIdentifier(runtimeConfig.mysql.database)
        ? runtimeConfig.mysql.database
        : 'smar_attendance_db';
      const filename = `${safeDb}_${sourceLabel}_backup_${stamp}.sql`;

      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Backup-Source', sourceLabel);
      res.send(sqlDump);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to generate MySQL backup.',
      });
    }
  });

  // Download JSON Mirror File (.json) — refreshes from MySQL first when reachable
  app.get('/api/db/backup/json', requireAuth, async (_req, res) => {
    try {
      const mysqlTest = await testMysqlConnection(runtimeConfig.mysql);
      let sourceDb: SmartAttendanceDatabase;
      let sourceLabel: 'mysql-mirror' | 'json';

      if (mysqlTest.ok) {
        sourceDb = await readMysqlDatabase(runtimeConfig.mysql);
        mirrorSnapshotToJson(sourceDb);
        sourceLabel = 'mysql-mirror';
      } else {
        sourceDb = await loadActiveDatabase();
        sourceLabel = 'json';
      }

      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `smart_attendance_${sourceLabel}_${stamp}.json`;
      const safeJson = JSON.stringify(sanitizeDatabase(sourceDb), null, 2);

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Backup-Source', sourceLabel);
      res.send(safeJson);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to download JSON mirror.',
      });
    }
  });

  // Dual Database status (never returns MySQL password!)
  app.get('/api/db/status', requireAuth, async (_req, res) => {
    const mysqlTest = await testMysqlConnection(runtimeConfig.mysql);
    const jsonStats = getJsonFileStats();
    let totalRecords = 0;
    try {
      const activeDb = await loadActiveDatabase();
      totalRecords = countAcademicRecords(activeDb);
    } catch {
      totalRecords = 0;
    }

    res.json({
      ok: true,
      activeDriver: runtimeConfig.activeDriver,
      autoMirrorEnabled: true,
      lastJsonMirrorAt: lastJsonMirrorAt ?? jsonStats.updatedAt,
      lastMirrorError,
      totalRecords,
      json: jsonStats,
      mysql: {
        host: runtimeConfig.mysql.host,
        port: runtimeConfig.mysql.port,
        user: runtimeConfig.mysql.user,
        database: runtimeConfig.mysql.database,
        hasPassword: Boolean(runtimeConfig.mysql.password),
        connected: mysqlTest.ok,
        message: mysqlTest.message,
        version: mysqlTest.version,
      },
    });
  });

  app.post('/api/db/test-mysql', requireAuth, async (req, res) => {
    try {
      const candidate = normalizeMysqlOverride(req.body);
      const result = await testMysqlConnection(candidate);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Invalid MySQL settings.',
      });
    }
  });

  app.post('/api/db/switch', requireAuth, async (req, res) => {
    try {
      const targetDriver: DatabaseDriver = req.body?.driver === 'mysql' ? 'mysql' : 'json';
      const syncCurrent = Boolean(req.body?.syncCurrent);
      const currentData = await loadActiveDatabase();

      if (targetDriver === 'mysql') {
        const candidate = normalizeMysqlOverride(req.body?.mysql);
        const test = await testMysqlConnection(candidate);
        if (!test.ok) {
          res.status(400).json({
            ok: false,
            error: `Cannot switch to MySQL: ${test.message}`,
          });
          return;
        }
        runtimeConfig.mysql = candidate;
        if (syncCurrent) {
          await writeMysqlDatabase(candidate, currentData);
        } else {
          const targetDb = await readMysqlDatabase(candidate);
          if (targetDb.users.length === 0) {
            await writeMysqlDatabase(candidate, currentData);
          }
        }
      } else if (syncCurrent) {
        writeJsonDatabase(currentData);
      }

      runtimeConfig.activeDriver = targetDriver;
      const freshDb = await loadActiveDatabase();
      res.json({
        ok: true,
        activeDriver: runtimeConfig.activeDriver,
        data: sanitizeDatabase(freshDb),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to switch database driver.',
      });
    }
  });

  app.post('/api/db/sync', requireAuth, async (req, res) => {
    try {
      const direction = req.body?.direction === 'mysql-to-json' ? 'mysql-to-json' : 'json-to-mysql';
      if (req.body?.mysql) {
        runtimeConfig.mysql = normalizeMysqlOverride(req.body.mysql);
      }

      if (direction === 'json-to-mysql') {
        const jsonDb = readJsonDatabase() ?? (await loadActiveDatabase());
        const test = await testMysqlConnection(runtimeConfig.mysql);
        if (!test.ok) {
          res.status(400).json({ ok: false, error: `MySQL unavailable: ${test.message}` });
          return;
        }
        await writeMysqlDatabase(runtimeConfig.mysql, jsonDb);
        mirrorSnapshotToJson(jsonDb);
        res.json({
          ok: true,
          message: `Imported JSON datafile into MySQL (${runtimeConfig.mysql.database}) and refreshed mirror.`,
        });
      } else {
        const test = await testMysqlConnection(runtimeConfig.mysql);
        if (!test.ok) {
          res.status(400).json({ ok: false, error: `MySQL unavailable: ${test.message}` });
          return;
        }
        const mysqlDb = await readMysqlDatabase(runtimeConfig.mysql);
        const mirrored = mirrorSnapshotToJson(mysqlDb);
        if (!mirrored) {
          res.status(500).json({ ok: false, error: lastMirrorError ?? 'Failed to write JSON mirror.' });
          return;
        }
        res.json({
          ok: true,
          message: `Mirrored MySQL (${runtimeConfig.mysql.database}) → data/smart_attendance.json.`,
        });
      }
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to sync databases.',
      });
    }
  });

  // Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `Smart Attendance server listening on http://localhost:${port} (driver: ${runtimeConfig.activeDriver})`
    );
  });
}

createApp().catch((err) => {
  console.error('Failed to start Smart Attendance server:', err);
  process.exit(1);
});
