import fs from 'fs';
import path from 'path';
import type { SmartAttendanceDatabase } from '../src/types/schema';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const JSON_FILE_PATH = path.resolve(DATA_DIR, 'smart_attendance.json');

function ensureConfinement(targetPath: string): void {
  const normalizedBase = path.resolve(DATA_DIR);
  const normalizedTarget = path.resolve(targetPath);
  if (!normalizedTarget.startsWith(normalizedBase + path.sep)) {
    throw new Error('Invalid JSON database file path.');
  }
}

export function getJsonFilePath(): string {
  return JSON_FILE_PATH;
}

export function jsonFileExists(): boolean {
  ensureConfinement(JSON_FILE_PATH);
  return fs.existsSync(JSON_FILE_PATH);
}

export function getJsonFileStats(): {
  filePath: string;
  exists: boolean;
  sizeBytes: number;
  updatedAt: string | null;
} {
  ensureConfinement(JSON_FILE_PATH);
  const relPath = path.relative(process.cwd(), JSON_FILE_PATH);
  if (!fs.existsSync(JSON_FILE_PATH)) {
    return { filePath: relPath, exists: false, sizeBytes: 0, updatedAt: null };
  }
  const stat = fs.statSync(JSON_FILE_PATH);
  return {
    filePath: relPath,
    exists: true,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
  };
}

export function readJsonDatabase(): SmartAttendanceDatabase | null {
  ensureConfinement(JSON_FILE_PATH);
  if (!fs.existsSync(JSON_FILE_PATH)) return null;
  const raw = fs.readFileSync(JSON_FILE_PATH, 'utf-8');
  const parsed = JSON.parse(raw) as SmartAttendanceDatabase;
  if (!parsed || !Array.isArray(parsed.schools) || !Array.isArray(parsed.users)) {
    return null;
  }
  return {
    users: parsed.users ?? [],
    schools: parsed.schools ?? [],
    school_years: parsed.school_years ?? [],
    sections: parsed.sections ?? [],
    school_year_sections: parsed.school_year_sections ?? [],
    school_year_section_details: parsed.school_year_section_details ?? [],
    subjects: parsed.subjects ?? [],
    teachers: parsed.teachers ?? [],
    subject_teaches: parsed.subject_teaches ?? [],
    subscriptions: parsed.subscriptions ?? [],
    students: parsed.students ?? [],
    classes: parsed.classes ?? [],
    attendances: parsed.attendances ?? [],
    attendance_details: parsed.attendance_details ?? [],
  };
}

export function writeJsonDatabase(db: SmartAttendanceDatabase): void {
  ensureConfinement(JSON_FILE_PATH);
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = path.resolve(DATA_DIR, `smart_attendance.${process.pid}.${Date.now()}.tmp`);
  ensureConfinement(tempPath);
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempPath, JSON_FILE_PATH);
}
