import crypto from 'crypto';
import type { AdminUser, SmartAttendanceDatabase } from '../src/types/schema';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | undefined): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function sanitizeUser(user: AdminUser): Omit<AdminUser, 'passwordHash'> {
  return {
    id: user.id,
    userCode: user.userCode,
    completeName: user.completeName,
    username: user.username,
    role: user.role,
  };
}

export function sanitizeDatabase(db: SmartAttendanceDatabase): SmartAttendanceDatabase {
  return {
    ...db,
    users: db.users.map((u) => ({
      id: u.id,
      userCode: u.userCode,
      completeName: u.completeName,
      username: u.username,
      role: u.role,
      passwordHash: '',
    })),
  };
}

export function isValidSqlIdentifier(value: string): boolean {
  return /^[a-zA-Z0-9_]+$/.test(value);
}
