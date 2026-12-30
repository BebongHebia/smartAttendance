import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { buildSeedDatabase } from '../data/seedData';
import {
  AdminUser,
  AttendanceDetail,
  AttendanceSession,
  AttendanceSessionStatus,
  ClassRecord,
  PageId,
  School,
  SchoolYear,
  SchoolYearSection,
  Section,
  SmartAttendanceDatabase,
  Student,
  Subject,
  SubjectTeach,
  Subscription,
  Teacher,
  ToastMessage,
} from '../types/schema';
import { addDaysISO, getNextId, getTodayISO } from '../utils/formatters';

export type DatabaseDriver = 'json' | 'mysql';

export interface MysqlSettingsInput {
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
}

export interface DatabaseStatusInfo {
  activeDriver: DatabaseDriver;
  autoMirrorEnabled: boolean;
  lastJsonMirrorAt: string | null;
  lastMirrorError: string | null;
  totalRecords: number;
  json: {
    filePath: string;
    exists: boolean;
    sizeBytes: number;
    updatedAt: string | null;
  };
  mysql: {
    host: string;
    port: number;
    user: string;
    database: string;
    hasPassword: boolean;
    connected: boolean;
    message: string;
    version?: string;
  };
}

interface MutationResult {
  ok: boolean;
  error?: string;
}

interface BulkDeleteResult {
  deleted: number;
  skipped: number;
}

interface AuthStatusState {
  loading: boolean;
  needsSetup: boolean;
  defaultAdminUsername: string;
  defaultAdminName: string;
  activeDriver: DatabaseDriver;
  databaseName: string;
}

interface AppDataContextValue {
  db: SmartAttendanceDatabase;
  currentUser: AdminUser | null;
  authStatus: AuthStatusState;
  activePage: PageId;
  selectedClassForAttendance: string | null;
  toasts: ToastMessage[];
  setActivePage: (page: PageId) => void;
  openAttendanceForClass: (classCode: string) => void;
  clearSelectedClassForAttendance: () => void;
  dismissToast: (id: string) => void;
  notify: (type: ToastMessage['type'], title: string, description?: string) => void;
  resetDemoData: () => Promise<void>;
  deleteAllData: () => Promise<MutationResult>;

  // Dual Database Controls
  refreshDbStatus: () => Promise<DatabaseStatusInfo | null>;
  testMysqlConnection: (cfg: MysqlSettingsInput) => Promise<{ ok: boolean; message: string; version?: string }>;
  switchDatabaseDriver: (driver: DatabaseDriver, syncCurrent: boolean, mysql?: MysqlSettingsInput) => Promise<MutationResult>;
  syncDatabases: (direction: 'json-to-mysql' | 'mysql-to-json', mysql?: MysqlSettingsInput) => Promise<{ ok: boolean; message?: string; error?: string }>;
  downloadMysqlBackup: (allowFallback?: boolean) => Promise<{ ok: boolean; mysqlUnavailable?: boolean; error?: string; filename?: string; source?: string }>;
  downloadJsonMirror: () => Promise<{ ok: boolean; error?: string; filename?: string; source?: string }>;

  // Auth / Admin users
  setupDefaultAdmin: (data: { username: string; completeName: string; password: string }) => Promise<MutationResult>;
  login: (username: string, password: string) => Promise<MutationResult>;
  logout: () => Promise<void>;
  addUser: (data: Omit<AdminUser, 'id' | 'passwordHash'> & { password: string }) => Promise<MutationResult>;
  updateUser: (id: number, data: Partial<Omit<AdminUser, 'id' | 'passwordHash'>> & { password?: string }) => Promise<MutationResult>;
  deleteUser: (id: number) => Promise<MutationResult>;

  // Schools
  addSchool: (data: Omit<School, 'id'>) => MutationResult;
  updateSchool: (id: number, data: Omit<School, 'id'>) => MutationResult;
  deleteSchool: (id: number) => MutationResult;
  bulkDeleteSchools: (ids: number[]) => BulkDeleteResult;

  // School Years
  addSchoolYear: (data: Omit<SchoolYear, 'id'>) => MutationResult;
  updateSchoolYear: (id: number, data: Omit<SchoolYear, 'id'>) => MutationResult;
  deleteSchoolYear: (id: number) => MutationResult;
  bulkDeleteSchoolYears: (ids: number[]) => BulkDeleteResult;
  setActiveSchoolYear: (id: number) => MutationResult;

  // Sections
  addSection: (data: Omit<Section, 'id'>) => MutationResult;
  updateSection: (id: number, data: Omit<Section, 'id'>) => MutationResult;
  deleteSection: (id: number) => MutationResult;
  bulkDeleteSections: (ids: number[]) => BulkDeleteResult;

  // School Year Sections
  addSchoolYearSection: (data: Omit<SchoolYearSection, 'id'>, detailsCode: string) => MutationResult;
  updateSchoolYearSection: (id: number, data: Omit<SchoolYearSection, 'id'>) => MutationResult;
  deleteSchoolYearSection: (id: number) => MutationResult;
  bulkDeleteSchoolYearSections: (ids: number[]) => BulkDeleteResult;

  // Enrollment Roster
  enrollStudentInSection: (sySectionId: number, sySectionDetailsCode: string, studentCode: string) => MutationResult;
  unenrollStudentFromSection: (detailId: number) => MutationResult;
  bulkUnenrollStudents: (detailIds: number[]) => BulkDeleteResult;
  getDetailsCodeForSySection: (sySectionId: number) => string;

  // Subjects
  addSubject: (data: Omit<Subject, 'id'>) => MutationResult;
  updateSubject: (id: number, data: Omit<Subject, 'id'>) => MutationResult;
  deleteSubject: (id: number) => MutationResult;
  bulkDeleteSubjects: (ids: number[]) => BulkDeleteResult;

  // Teachers
  addTeacher: (data: Omit<Teacher, 'id'>) => MutationResult;
  updateTeacher: (id: number, data: Omit<Teacher, 'id'>) => MutationResult;
  deleteTeacher: (id: number) => MutationResult;
  bulkDeleteTeachers: (ids: number[]) => BulkDeleteResult;

  // Subject Teaches
  addSubjectTeach: (data: Omit<SubjectTeach, 'id'>) => MutationResult;
  updateSubjectTeach: (id: number, data: Omit<SubjectTeach, 'id'>) => MutationResult;
  deleteSubjectTeach: (id: number) => MutationResult;
  bulkDeleteSubjectTeaches: (ids: number[]) => BulkDeleteResult;

  // Subscriptions
  addSubscription: (data: Omit<Subscription, 'id'>) => MutationResult;
  updateSubscription: (id: number, data: Omit<Subscription, 'id'>) => MutationResult;
  deleteSubscription: (id: number) => MutationResult;
  bulkDeleteSubscriptions: (ids: number[]) => BulkDeleteResult;
  renewSubscription: (id: number, days: number) => MutationResult;

  // Students
  addStudent: (data: Omit<Student, 'id'>) => MutationResult;
  updateStudent: (id: number, data: Omit<Student, 'id'>) => MutationResult;
  deleteStudent: (id: number) => MutationResult;
  bulkDeleteStudents: (ids: number[]) => BulkDeleteResult;

  // Classes
  addClass: (data: Omit<ClassRecord, 'id'>) => MutationResult;
  updateClass: (id: number, data: Omit<ClassRecord, 'id'>) => MutationResult;
  deleteClass: (id: number) => MutationResult;
  bulkDeleteClasses: (ids: number[]) => BulkDeleteResult;

  // Attendance
  createOrOpenAttendanceSession: (
    classCode: string,
    date: string,
    status?: AttendanceSessionStatus
  ) => { ok: boolean; session?: AttendanceSession; error?: string };
  updateAttendanceSessionStatus: (sessionId: number, status: AttendanceSessionStatus) => MutationResult;
  deleteAttendanceSession: (sessionId: number) => MutationResult;
  bulkDeleteAttendanceSessions: (ids: number[]) => BulkDeleteResult;
  saveAttendanceDetailsBatch: (
    attendanceCode: string,
    details: Omit<AttendanceDetail, 'id' | 'attendanceDetailCode' | 'attendanceCode'>[],
    nextStatus?: AttendanceSessionStatus
  ) => MutationResult;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

function emptyDatabase(): SmartAttendanceDatabase {
  const seed = buildSeedDatabase();
  return {
    ...seed,
    users: [],
  };
}

const ACTIVE_PAGE_STORAGE_KEY = 'sa_active_page';
const ALLOWED_PAGES: ReadonlySet<PageId> = new Set<PageId>([
  'dashboard',
  'schools',
  'school_years',
  'sections',
  'subjects',
  'teachers',
  'students',
  'classes',
  'subscriptions',
  'attendance',
  'reports',
]);

function readInitialActivePage(): PageId {
  try {
    const hashCandidate = window.location.hash.replace(/^#\/?/, '').trim() as PageId;
    if (ALLOWED_PAGES.has(hashCandidate)) return hashCandidate;
    const stored = window.localStorage.getItem(ACTIVE_PAGE_STORAGE_KEY) as PageId | null;
    if (stored && ALLOWED_PAGES.has(stored)) return stored;
  } catch {
    // ignore storage errors
  }
  return 'dashboard';
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<SmartAttendanceDatabase>(() => emptyDatabase());
  const dbRef = useRef<SmartAttendanceDatabase>(db);
  // Bearer session token stays strictly in JS/React memory (never localStorage);
  // reload persistence is handled server-side via an HttpOnly session cookie.
  const tokenRef = useRef<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const currentUserRef = useRef<AdminUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusState>({
    loading: true,
    needsSetup: false,
    defaultAdminUsername: 'admin',
    defaultAdminName: 'System Administrator',
    activeDriver: 'json',
    databaseName: 'smart_attendance.json',
  });
  const [activePage, setActivePageState] = useState<PageId>(() => readInitialActivePage());
  const [selectedClassForAttendance, setSelectedClassForAttendance] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const setActivePage = useCallback((page: PageId) => {
    const safePage: PageId = ALLOWED_PAGES.has(page) ? page : 'dashboard';
    setActivePageState(safePage);
    try {
      window.localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, safePage);
      if (window.location.hash !== `#${safePage}`) {
        window.history.replaceState(null, '', `#${safePage}`);
      }
    } catch {
      // ignore storage/history errors
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const candidate = window.location.hash.replace(/^#\/?/, '').trim() as PageId;
      if (ALLOWED_PAGES.has(candidate)) {
        setActivePageState(candidate);
        try {
          window.localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, candidate);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3800);
    },
    [dismissToast]
  );

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'SmartAttendance',
    };
    if (tokenRef.current) {
      headers.Authorization = `Bearer ${tokenRef.current}`;
    }
    return headers;
  }, []);

  const persistSnapshot = useCallback(
    async (snapshot: SmartAttendanceDatabase) => {
      if (!currentUserRef.current && !tokenRef.current) return;
      try {
        const res = await fetch('/api/db', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify({ data: snapshot }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          notify('error', 'Failed to save changes', body?.error ?? 'Database write error.');
        }
      } catch {
        notify('error', 'Server unreachable', 'Could not persist changes to the database.');
      }
    },
    [authHeaders, notify]
  );

  const commitDb = useCallback(
    (updater: (prev: SmartAttendanceDatabase) => SmartAttendanceDatabase) => {
      const next = updater(dbRef.current);
      dbRef.current = next;
      setDb(next);
      void persistSnapshot(next);
    },
    [persistSnapshot]
  );

  const fetchDatabaseFromServer = useCallback(async () => {
    const res = await fetch('/api/db', {
      credentials: 'same-origin',
      headers: authHeaders(),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body?.ok) {
      throw new Error(body?.error ?? 'Unable to load database.');
    }
    const loaded = body.data as SmartAttendanceDatabase;
    dbRef.current = loaded;
    setDb(loaded);
    setAuthStatus((prev) => ({
      ...prev,
      activeDriver: body.driver === 'mysql' ? 'mysql' : 'json',
    }));
  }, [authHeaders]);

  const fetchAuthStatus = useCallback(async (attemptSessionRestore = false) => {
    try {
      const [statusRes, meRes] = await Promise.all([
        fetch('/api/auth/status', { credentials: 'same-origin' }),
        attemptSessionRestore
          ? fetch('/api/auth/me', { credentials: 'same-origin', headers: authHeaders() })
          : Promise.resolve(null),
      ]);

      const statusBody = await statusRes.json().catch(() => ({}));

      if (attemptSessionRestore && meRes && meRes.ok) {
        const meBody = await meRes.json().catch(() => ({}));
        if (meBody?.ok && meBody.user) {
          currentUserRef.current = meBody.user;
          setCurrentUser(meBody.user);
          await fetchDatabaseFromServer().catch(() => {
            // keep session state even if db refresh hits a transient issue
          });
        }
      }

      if (statusRes.ok && statusBody?.ok) {
        setAuthStatus({
          loading: false,
          needsSetup: Boolean(statusBody.needsSetup),
          defaultAdminUsername: String(statusBody.defaultAdminUsername || 'admin'),
          defaultAdminName: String(statusBody.defaultAdminName || 'System Administrator'),
          activeDriver: statusBody.activeDriver === 'mysql' ? 'mysql' : 'json',
          databaseName: String(statusBody.databaseName || 'smart_attendance.json'),
        });
        return;
      }
    } catch {
      // keep safe defaults
    }
    setAuthStatus((prev) => ({ ...prev, loading: false }));
  }, [authHeaders, fetchDatabaseFromServer]);

  useEffect(() => {
    void fetchAuthStatus(true);
  }, [fetchAuthStatus]);

  const openAttendanceForClass = useCallback((classCode: string) => {
    setSelectedClassForAttendance(classCode);
    setActivePage('attendance');
  }, [setActivePage]);

  const clearSelectedClassForAttendance = useCallback(() => {
    setSelectedClassForAttendance(null);
  }, []);

  const resetDemoData = useCallback(async () => {
    try {
      const res = await fetch('/api/db/reset', {
        method: 'POST',
        credentials: 'same-origin',
        headers: authHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        notify('error', 'Reset failed', body?.error ?? 'Unable to reset sample data.');
        return;
      }
      dbRef.current = body.data;
      setDb(body.data);
      setActivePage('dashboard');
      notify('info', 'Sample records restored', 'All tables have been reset to the initial school dataset.');
    } catch {
      notify('error', 'Reset failed', 'Server could not be reached.');
    }
  }, [authHeaders, notify, setActivePage]);

  const deleteAllData = useCallback(async (): Promise<MutationResult> => {
    try {
      const res = await fetch('/api/db/clear', {
        method: 'POST',
        credentials: 'same-origin',
        headers: authHeaders(),
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        notify('error', 'Delete failed', body?.error ?? 'Unable to delete all records.');
        return { ok: false, error: body?.error ?? 'Unable to delete all records.' };
      }
      dbRef.current = body.data;
      setDb(body.data);
      setActivePage('dashboard');
      notify(
        'info',
        'All records deleted',
        body.driver === 'mysql'
          ? 'MySQL tables were cleared and mirrored to the JSON file. Admin accounts were kept.'
          : 'All academic records were cleared. Admin accounts were kept.'
      );
      return { ok: true };
    } catch {
      notify('error', 'Delete failed', 'Server could not be reached.');
      return { ok: false, error: 'Server could not be reached.' };
    }
  }, [authHeaders, notify, setActivePage]);

  // Dual Database Controls
  const refreshDbStatus = useCallback(async (): Promise<DatabaseStatusInfo | null> => {
    try {
      const res = await fetch('/api/db/status', {
        credentials: 'same-origin',
        headers: authHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) return null;
      return {
        activeDriver: body.activeDriver === 'mysql' ? 'mysql' : 'json',
        autoMirrorEnabled: Boolean(body.autoMirrorEnabled),
        lastJsonMirrorAt: body.lastJsonMirrorAt ?? null,
        lastMirrorError: body.lastMirrorError ?? null,
        totalRecords: Number(body.totalRecords ?? 0),
        json: body.json,
        mysql: body.mysql,
      };
    } catch {
      return null;
    }
  }, [authHeaders]);

  const testMysqlConnection = useCallback(
    async (cfg: MysqlSettingsInput) => {
      try {
        const res = await fetch('/api/db/test-mysql', {
          method: 'POST',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify(cfg),
        });
        const body = await res.json().catch(() => ({}));
        return {
          ok: Boolean(body?.ok),
          message: String(body?.message ?? (body?.ok ? 'Connection successful.' : 'Connection failed.')),
          version: body?.version,
        };
      } catch {
        return { ok: false, message: 'Server unreachable while testing MySQL connection.' };
      }
    },
    [authHeaders]
  );

  const switchDatabaseDriver = useCallback(
    async (
      driver: DatabaseDriver,
      syncCurrent: boolean,
      mysql?: MysqlSettingsInput
    ): Promise<MutationResult> => {
      try {
        const res = await fetch('/api/db/switch', {
          method: 'POST',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify({ driver, syncCurrent, mysql }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Could not switch database driver.' };
        }
        const nextDriver: DatabaseDriver = body.activeDriver === 'mysql' ? 'mysql' : 'json';
        if (body.data) {
          dbRef.current = body.data;
          setDb(body.data);
        }
        setAuthStatus((prev) => ({
          ...prev,
          activeDriver: nextDriver,
          databaseName:
            nextDriver === 'mysql'
              ? mysql?.database || prev.databaseName
              : 'smart_attendance.json',
        }));
        notify(
          'success',
          `Switched to ${nextDriver === 'mysql' ? 'MySQL' : 'JSON datafile'}`,
          syncCurrent ? 'Current records were copied to the target database.' : undefined
        );
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable while switching database.' };
      }
    },
    [authHeaders, notify]
  );

  const syncDatabases = useCallback(
    async (direction: 'json-to-mysql' | 'mysql-to-json', mysql?: MysqlSettingsInput) => {
      try {
        const res = await fetch('/api/db/sync', {
          method: 'POST',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify({ direction, mysql }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Could not sync databases.' };
        }
        if (direction === 'mysql-to-json' && authStatus.activeDriver === 'json') {
          await fetchDatabaseFromServer();
        }
        notify('success', 'Databases synchronized', body?.message);
        return { ok: true, message: body?.message };
      } catch {
        return { ok: false, error: 'Server unreachable while syncing databases.' };
      }
    },
    [authHeaders, authStatus.activeDriver, fetchDatabaseFromServer, notify]
  );

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const extractFilename = (disposition: string | null, fallback: string) => {
    if (!disposition) return fallback;
    const match = disposition.match(/filename="([^"]+)"/i);
    return match?.[1] ?? fallback;
  };

  const downloadMysqlBackup = useCallback(
    async (allowFallback = false) => {
      try {
        const qs = allowFallback ? '?fallback=active' : '';
        const res = await fetch(`/api/db/backup/mysql${qs}`, {
          credentials: 'same-origin',
          headers: authHeaders(),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          return {
            ok: false,
            mysqlUnavailable: Boolean(body?.mysqlUnavailable),
            error: body?.error ?? 'Could not generate MySQL SQL backup.',
          };
        }
        const blob = await res.blob();
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = extractFilename(
          res.headers.get('Content-Disposition'),
          `smar_attendance_db_backup_${stamp}.sql`
        );
        const source = res.headers.get('X-Backup-Source') ?? 'mysql';
        triggerBlobDownload(blob, filename);
        notify(
          'success',
          'SQL backup downloaded',
          source === 'mysql'
            ? `Saved ${filename} directly from MySQL and updated JSON mirror.`
            : `Saved ${filename} from the active JSON mirror.`
        );
        return { ok: true, filename, source };
      } catch {
        return { ok: false, error: 'Server unreachable while downloading MySQL backup.' };
      }
    },
    [authHeaders, notify]
  );

  const downloadJsonMirror = useCallback(async () => {
    try {
      const res = await fetch('/api/db/backup/json', {
        credentials: 'same-origin',
        headers: authHeaders(),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { ok: false, error: body?.error ?? 'Could not download JSON mirror file.' };
      }
      const blob = await res.blob();
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = extractFilename(
        res.headers.get('Content-Disposition'),
        `smart_attendance_mirror_${stamp}.json`
      );
      const source = res.headers.get('X-Backup-Source') ?? 'json';
      triggerBlobDownload(blob, filename);
      notify(
        'success',
        'JSON file downloaded',
        source === 'mysql-mirror'
          ? `Saved ${filename} refreshed directly from MySQL.`
          : `Saved ${filename} from the local JSON datafile.`
      );
      return { ok: true, filename, source };
    } catch {
      return { ok: false, error: 'Server unreachable while downloading JSON file.' };
    }
  }, [authHeaders, notify]);

  // Auth / Admin Users
  const setupDefaultAdmin = useCallback(
    async (data: { username: string; completeName: string; password: string }): Promise<MutationResult> => {
      try {
        const res = await fetch('/api/auth/setup', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SmartAttendance',
          },
          body: JSON.stringify(data),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Could not set up default admin user.' };
        }
        tokenRef.current = body.token;
        currentUserRef.current = body.user;
        setCurrentUser(body.user);
        setAuthStatus((prev) => ({ ...prev, needsSetup: false }));
        await fetchDatabaseFromServer();
        setActivePage('dashboard');
        notify('success', 'Default admin account created', `Signed in as ${body.user.completeName}`);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable. Make sure the app server is running.' };
      }
    },
    [fetchDatabaseFromServer, notify, setActivePage]
  );

  const login = useCallback(
    async (username: string, password: string): Promise<MutationResult> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SmartAttendance',
          },
          body: JSON.stringify({ username, password }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Invalid username or password.' };
        }
        tokenRef.current = body.token;
        currentUserRef.current = body.user;
        setCurrentUser(body.user);
        await fetchDatabaseFromServer();
        setActivePage('dashboard');
        notify('success', `Welcome back, ${body.user.completeName}`);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable. Please try again.' };
      }
    },
    [fetchDatabaseFromServer, notify, setActivePage]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: authHeaders(),
      });
    } catch {
      // ignore logout network errors
    }
    tokenRef.current = null;
    currentUserRef.current = null;
    setCurrentUser(null);
    await fetchAuthStatus(false);
  }, [authHeaders, fetchAuthStatus]);

  const addUser = useCallback(
    async (data: Omit<AdminUser, 'id' | 'passwordHash'> & { password: string }): Promise<MutationResult> => {
      try {
        const res = await fetch('/api/db/users', {
          method: 'POST',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify(data),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Could not create admin user.' };
        }
        setDb((prev) => ({ ...prev, users: [...prev.users, body.user] }));
        notify('success', 'Admin account created', `${body.user.completeName} can now sign in.`);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable.' };
      }
    },
    [authHeaders, notify]
  );

  const updateUser = useCallback(
    async (
      id: number,
      data: Partial<Omit<AdminUser, 'id' | 'passwordHash'>> & { password?: string }
    ): Promise<MutationResult> => {
      try {
        const res = await fetch(`/api/db/users/${id}`, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: authHeaders(),
          body: JSON.stringify(data),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Could not update admin user.' };
        }
        setDb((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === id ? body.user : u)),
        }));
        if (currentUser?.id === id) {
          currentUserRef.current = body.user;
          setCurrentUser(body.user);
        }
        notify('success', 'Admin account updated');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable.' };
      }
    },
    [authHeaders, currentUser?.id, notify]
  );

  const deleteUser = useCallback(
    async (id: number): Promise<MutationResult> => {
      try {
        const res = await fetch(`/api/db/users/${id}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: authHeaders(),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          return { ok: false, error: body?.error ?? 'Could not delete admin user.' };
        }
        setDb((prev) => ({ ...prev, users: prev.users.filter((u) => u.id !== id) }));
        notify('success', 'Admin account removed');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable.' };
      }
    },
    [authHeaders, notify]
  );

  // Schools CRUD + Bulk Delete
  const addSchool = useCallback(
    (data: Omit<School, 'id'>): MutationResult => {
      const code = data.schoolCode.trim();
      if (dbRef.current.schools.some((s) => s.schoolCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `School code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        schools: [...prev.schools, { ...data, schoolCode: code, id: getNextId(prev.schools) }],
      }));
      notify('success', 'School added', data.schoolName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSchool = useCallback(
    (id: number, data: Omit<School, 'id'>): MutationResult => {
      const code = data.schoolCode.trim();
      const conflict = dbRef.current.schools.some(
        (s) => s.id !== id && s.schoolCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `School code "${code}" already exists.` };
      const existing = dbRef.current.schools.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'School record not found.' };

      commitDb((prev) => {
        const oldCode = existing.schoolCode;
        const renamed = oldCode !== code;
        return {
          ...prev,
          schools: prev.schools.map((s) => (s.id === id ? { ...data, schoolCode: code, id } : s)),
          school_years: renamed
            ? prev.school_years.map((sy) => (sy.schoolCode === oldCode ? { ...sy, schoolCode: code } : sy))
            : prev.school_years,
          sections: renamed
            ? prev.sections.map((sec) => (sec.schoolCode === oldCode ? { ...sec, schoolCode: code } : sec))
            : prev.sections,
          subjects: renamed
            ? prev.subjects.map((sub) => (sub.schoolCode === oldCode ? { ...sub, schoolCode: code } : sub))
            : prev.subjects,
          students: renamed
            ? prev.students.map((st) => (st.schoolCode === oldCode ? { ...st, schoolCode: code } : st))
            : prev.students,
          teachers: renamed
            ? prev.teachers.map((t) => (t.schoolCode === oldCode ? { ...t, schoolCode: code } : t))
            : prev.teachers,
          subject_teaches: renamed
            ? prev.subject_teaches.map((st) => (st.schoolCode === oldCode ? { ...st, schoolCode: code } : st))
            : prev.subject_teaches,
        };
      });
      notify('success', 'School updated', data.schoolName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSchool = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const school = cur.schools.find((s) => s.id === id);
      if (!school) return { ok: false, error: 'School not found.' };
      const linked =
        cur.school_years.filter((x) => x.schoolCode === school.schoolCode).length +
        cur.sections.filter((x) => x.schoolCode === school.schoolCode).length +
        cur.subjects.filter((x) => x.schoolCode === school.schoolCode).length +
        cur.teachers.filter((x) => x.schoolCode === school.schoolCode).length +
        cur.students.filter((x) => x.schoolCode === school.schoolCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${school.schoolName}" because ${linked} linked record(s) reference it.`,
        };
      }
      commitDb((prev) => ({ ...prev, schools: prev.schools.filter((s) => s.id !== id) }));
      notify('success', 'School deleted', school.schoolName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSchools = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.schools.forEach((s) => {
        if (!idSet.has(s.id)) return;
        const linked =
          cur.school_years.some((x) => x.schoolCode === s.schoolCode) ||
          cur.sections.some((x) => x.schoolCode === s.schoolCode) ||
          cur.subjects.some((x) => x.schoolCode === s.schoolCode) ||
          cur.teachers.some((x) => x.schoolCode === s.schoolCode) ||
          cur.students.some((x) => x.schoolCode === s.schoolCode);
        if (linked) skipped += 1;
        else removableIds.add(s.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          schools: prev.schools.filter((s) => !removableIds.has(s.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} school${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} school(s) with linked records.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No schools deleted', `All ${skipped} selected school(s) have linked records.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // School Years CRUD + Bulk Delete
  const addSchoolYear = useCallback(
    (data: Omit<SchoolYear, 'id'>): MutationResult => {
      const code = data.syCode.trim();
      if (dbRef.current.school_years.some((sy) => sy.syCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `School Year code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        school_years: [...prev.school_years, { ...data, syCode: code, id: getNextId(prev.school_years) }],
      }));
      notify('success', 'School year added', data.schoolYear);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSchoolYear = useCallback(
    (id: number, data: Omit<SchoolYear, 'id'>): MutationResult => {
      const code = data.syCode.trim();
      const conflict = dbRef.current.school_years.some(
        (sy) => sy.id !== id && sy.syCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `School Year code "${code}" already exists.` };
      const existing = dbRef.current.school_years.find((sy) => sy.id === id);
      if (!existing) return { ok: false, error: 'School year not found.' };

      commitDb((prev) => ({
        ...prev,
        school_years: prev.school_years.map((sy) => (sy.id === id ? { ...data, syCode: code, id } : sy)),
        school_year_sections:
          existing.syCode !== code
            ? prev.school_year_sections.map((sys) => (sys.syCode === existing.syCode ? { ...sys, syCode: code } : sys))
            : prev.school_year_sections,
      }));
      notify('success', 'School year updated', data.schoolYear);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const setActiveSchoolYear = useCallback(
    (id: number): MutationResult => {
      const target = dbRef.current.school_years.find((sy) => sy.id === id);
      if (!target) return { ok: false, error: 'School year not found.' };
      commitDb((prev) => ({
        ...prev,
        school_years: prev.school_years.map((sy) => {
          if (sy.schoolCode !== target.schoolCode) return sy;
          return { ...sy, status: sy.id === id ? 'Active' : sy.status === 'Active' ? 'Inactive' : sy.status };
        }),
      }));
      notify('success', 'Active school year updated', `${target.schoolYear} is now active.`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSchoolYear = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const sy = cur.school_years.find((x) => x.id === id);
      if (!sy) return { ok: false, error: 'School year not found.' };
      const linked = cur.school_year_sections.filter((sys) => sys.syCode === sy.syCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${sy.schoolYear}" because ${linked} section assignment(s) depend on it.`,
        };
      }
      commitDb((prev) => ({ ...prev, school_years: prev.school_years.filter((x) => x.id !== id) }));
      notify('success', 'School year deleted', sy.schoolYear);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSchoolYears = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.school_years.forEach((sy) => {
        if (!idSet.has(sy.id)) return;
        const linked = cur.school_year_sections.some((sys) => sys.syCode === sy.syCode);
        if (linked) skipped += 1;
        else removableIds.add(sy.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          school_years: prev.school_years.filter((sy) => !removableIds.has(sy.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} school year${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} term(s) with assigned sections.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No school years deleted', `All ${skipped} selected term(s) have assigned sections.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Sections CRUD + Bulk Delete
  const addSection = useCallback(
    (data: Omit<Section, 'id'>): MutationResult => {
      const code = data.sectionCode.trim();
      if (dbRef.current.sections.some((s) => s.sectionCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Section code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        sections: [...prev.sections, { ...data, sectionCode: code, id: getNextId(prev.sections) }],
      }));
      notify('success', 'Section added', data.section);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSection = useCallback(
    (id: number, data: Omit<Section, 'id'>): MutationResult => {
      const code = data.sectionCode.trim();
      const conflict = dbRef.current.sections.some(
        (s) => s.id !== id && s.sectionCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Section code "${code}" already exists.` };
      const existing = dbRef.current.sections.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Section not found.' };

      commitDb((prev) => ({
        ...prev,
        sections: prev.sections.map((s) => (s.id === id ? { ...data, sectionCode: code, id } : s)),
        school_year_sections:
          existing.sectionCode !== code
            ? prev.school_year_sections.map((sys) =>
                sys.sectionCode === existing.sectionCode ? { ...sys, sectionCode: code } : sys
              )
            : prev.school_year_sections,
      }));
      notify('success', 'Section updated', data.section);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSection = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const sec = cur.sections.find((s) => s.id === id);
      if (!sec) return { ok: false, error: 'Section not found.' };
      const linked = cur.school_year_sections.filter((sys) => sys.sectionCode === sec.sectionCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${sec.section}" because it is assigned to ${linked} school year offering(s).`,
        };
      }
      commitDb((prev) => ({ ...prev, sections: prev.sections.filter((s) => s.id !== id) }));
      notify('success', 'Section deleted', sec.section);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSections = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.sections.forEach((sec) => {
        if (!idSet.has(sec.id)) return;
        const linked = cur.school_year_sections.some((sys) => sys.sectionCode === sec.sectionCode);
        if (linked) skipped += 1;
        else removableIds.add(sec.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          sections: prev.sections.filter((sec) => !removableIds.has(sec.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} section${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} section(s) assigned to a school year.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No sections deleted', `All ${skipped} selected section(s) are assigned to a school year.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // School Year Section Offerings + Bulk Delete
  const getDetailsCodeForSySection = useCallback(
    (sySectionId: number): string => {
      const cur = dbRef.current;
      const found = cur.school_year_section_details.find((d) => d.sySectionId === sySectionId);
      if (found) return found.sySectionDetailsCode;
      const sys = cur.school_year_sections.find((s) => s.id === sySectionId);
      if (!sys) return `SYSD-${sySectionId}`;
      const secSlug = sys.sectionCode.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
      const gradeNum = sys.grade_level.replace(/\D/g, '') || '00';
      return `SYSD-${sys.syCode.replace(/[^0-9]/g, '').slice(-2)}${gradeNum}-${secSlug}`;
    },
    []
  );

  const addSchoolYearSection = useCallback(
    (data: Omit<SchoolYearSection, 'id'>, detailsCode: string): MutationResult => {
      const duplicate = dbRef.current.school_year_sections.some(
        (sys) => sys.syCode === data.syCode && sys.sectionCode === data.sectionCode
      );
      if (duplicate) {
        return { ok: false, error: 'This section is already assigned to the selected school year.' };
      }
      commitDb((prev) => ({
        ...prev,
        school_year_sections: [...prev.school_year_sections, { ...data, id: getNextId(prev.school_year_sections) }],
      }));
      notify('success', 'Section assigned to school year', `${data.grade_level} (${detailsCode || 'ready for enrollment'})`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSchoolYearSection = useCallback(
    (id: number, data: Omit<SchoolYearSection, 'id'>): MutationResult => {
      const duplicate = dbRef.current.school_year_sections.some(
        (sys) => sys.id !== id && sys.syCode === data.syCode && sys.sectionCode === data.sectionCode
      );
      if (duplicate) {
        return { ok: false, error: 'This section is already assigned to the selected school year.' };
      }
      commitDb((prev) => ({
        ...prev,
        school_year_sections: prev.school_year_sections.map((sys) =>
          sys.id === id ? { ...data, id } : sys
        ),
      }));
      notify('success', 'Assignment updated');
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSchoolYearSection = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const details = cur.school_year_section_details.filter((d) => d.sySectionId === id);
      const codes = new Set(details.map((d) => d.sySectionDetailsCode));
      const linkedClasses = cur.classes.filter((c) => codes.has(c.sySectionDetailsCode)).length;
      if (linkedClasses > 0) {
        return {
          ok: false,
          error: `Cannot remove assignment because ${linkedClasses} class(es) reference its roster code.`,
        };
      }
      commitDb((prev) => ({
        ...prev,
        school_year_sections: prev.school_year_sections.filter((sys) => sys.id !== id),
        school_year_section_details: prev.school_year_section_details.filter((d) => d.sySectionId !== id),
      }));
      notify('success', 'Section assignment removed');
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSchoolYearSections = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.school_year_sections.forEach((sys) => {
        if (!idSet.has(sys.id)) return;
        const details = cur.school_year_section_details.filter((d) => d.sySectionId === sys.id);
        const codes = new Set(details.map((d) => d.sySectionDetailsCode));
        const hasClasses = cur.classes.some((c) => codes.has(c.sySectionDetailsCode));
        if (hasClasses) skipped += 1;
        else removableIds.add(sys.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          school_year_sections: prev.school_year_sections.filter((sys) => !removableIds.has(sys.id)),
          school_year_section_details: prev.school_year_section_details.filter((d) => !removableIds.has(d.sySectionId)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Removed ${deleted} assignment${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} assignment(s) referenced by classes.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No assignments removed', `All ${skipped} selected assignment(s) are referenced by classes.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Enrollment Roster + Bulk Unenroll
  const enrollStudentInSection = useCallback(
    (sySectionId: number, sySectionDetailsCode: string, studentCode: string): MutationResult => {
      const exists = dbRef.current.school_year_section_details.some(
        (d) => d.sySectionId === sySectionId && d.studentCode === studentCode
      );
      if (exists) {
        return { ok: false, error: 'Student is already enrolled in this section.' };
      }
      commitDb((prev) => ({
        ...prev,
        school_year_section_details: [
          ...prev.school_year_section_details,
          {
            id: getNextId(prev.school_year_section_details),
            sySectionDetailsCode: sySectionDetailsCode.trim(),
            sySectionId,
            studentCode,
          },
        ],
      }));
      notify('success', 'Student enrolled', `${studentCode} added to ${sySectionDetailsCode}.`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const unenrollStudentFromSection = useCallback(
    (detailId: number): MutationResult => {
      commitDb((prev) => ({
        ...prev,
        school_year_section_details: prev.school_year_section_details.filter((d) => d.id !== detailId),
      }));
      notify('success', 'Student removed from roster');
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkUnenrollStudents = useCallback(
    (detailIds: number[]): BulkDeleteResult => {
      const idSet = new Set(detailIds);
      const count = dbRef.current.school_year_section_details.filter((d) => idSet.has(d.id)).length;
      if (count > 0) {
        commitDb((prev) => ({
          ...prev,
          school_year_section_details: prev.school_year_section_details.filter((d) => !idSet.has(d.id)),
        }));
        notify('success', `Removed ${count} student${count === 1 ? '' : 's'} from roster`);
      }
      return { deleted: count, skipped: 0 };
    },
    [commitDb, notify]
  );

  // Subjects CRUD + Bulk Delete
  const addSubject = useCallback(
    (data: Omit<Subject, 'id'>): MutationResult => {
      const code = data.subjectCode.trim();
      if (dbRef.current.subjects.some((s) => s.subjectCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Subject code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        subjects: [...prev.subjects, { ...data, subjectCode: code, id: getNextId(prev.subjects) }],
      }));
      notify('success', 'Subject added', data.subjectName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSubject = useCallback(
    (id: number, data: Omit<Subject, 'id'>): MutationResult => {
      const code = data.subjectCode.trim();
      const conflict = dbRef.current.subjects.some(
        (s) => s.id !== id && s.subjectCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Subject code "${code}" already exists.` };
      const existing = dbRef.current.subjects.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Subject not found.' };

      commitDb((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === id ? { ...data, subjectCode: code, id } : s)),
        subject_teaches:
          existing.subjectCode !== code
            ? prev.subject_teaches.map((st) => (st.subjectCode === existing.subjectCode ? { ...st, subjectCode: code } : st))
            : prev.subject_teaches,
        classes:
          existing.subjectCode !== code
            ? prev.classes.map((c) => (c.subjectCode === existing.subjectCode ? { ...c, subjectCode: code } : c))
            : prev.classes,
      }));
      notify('success', 'Subject updated', data.subjectName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSubject = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const sub = cur.subjects.find((s) => s.id === id);
      if (!sub) return { ok: false, error: 'Subject not found.' };
      const linked =
        cur.classes.filter((c) => c.subjectCode === sub.subjectCode).length +
        cur.subject_teaches.filter((st) => st.subjectCode === sub.subjectCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${sub.subjectName}" because ${linked} linked record(s) use this subject.`,
        };
      }
      commitDb((prev) => ({ ...prev, subjects: prev.subjects.filter((s) => s.id !== id) }));
      notify('success', 'Subject deleted', sub.subjectName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSubjects = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.subjects.forEach((sub) => {
        if (!idSet.has(sub.id)) return;
        const linked =
          cur.classes.some((c) => c.subjectCode === sub.subjectCode) ||
          cur.subject_teaches.some((st) => st.subjectCode === sub.subjectCode);
        if (linked) skipped += 1;
        else removableIds.add(sub.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          subjects: prev.subjects.filter((sub) => !removableIds.has(sub.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} subject${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} subject(s) in use.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No subjects deleted', `All ${skipped} selected subject(s) are linked to classes or assignments.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Teachers CRUD + Bulk Delete
  const addTeacher = useCallback(
    (data: Omit<Teacher, 'id'>): MutationResult => {
      const code = data.teacherCode.trim();
      if (dbRef.current.teachers.some((t) => t.teacherCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Teacher code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        teachers: [...prev.teachers, { ...data, teacherCode: code, id: getNextId(prev.teachers) }],
      }));
      notify('success', 'Teacher added', data.teacherName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateTeacher = useCallback(
    (id: number, data: Omit<Teacher, 'id'>): MutationResult => {
      const code = data.teacherCode.trim();
      const conflict = dbRef.current.teachers.some(
        (t) => t.id !== id && t.teacherCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Teacher code "${code}" already exists.` };
      const existing = dbRef.current.teachers.find((t) => t.id === id);
      if (!existing) return { ok: false, error: 'Teacher not found.' };

      commitDb((prev) => ({
        ...prev,
        teachers: prev.teachers.map((t) => (t.id === id ? { ...data, teacherCode: code, id } : t)),
        subject_teaches:
          existing.teacherCode !== code
            ? prev.subject_teaches.map((st) => (st.teacherCode === existing.teacherCode ? { ...st, teacherCode: code } : st))
            : prev.subject_teaches,
        subscriptions:
          existing.teacherCode !== code
            ? prev.subscriptions.map((sub) => (sub.teacherCode === existing.teacherCode ? { ...sub, teacherCode: code } : sub))
            : prev.subscriptions,
      }));
      notify('success', 'Teacher updated', data.teacherName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteTeacher = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const teacher = cur.teachers.find((t) => t.id === id);
      if (!teacher) return { ok: false, error: 'Teacher not found.' };
      const linkedTeaches = cur.subject_teaches.filter((st) => st.teacherCode === teacher.teacherCode).length;
      const linkedSubs = cur.subscriptions.filter((sub) => sub.teacherCode === teacher.teacherCode).length;
      if (linkedTeaches > 0 || linkedSubs > 0) {
        return {
          ok: false,
          error: `Cannot delete "${teacher.teacherName}" because ${linkedTeaches} subject assignment(s) and ${linkedSubs} subscription(s) reference them.`,
        };
      }
      commitDb((prev) => ({ ...prev, teachers: prev.teachers.filter((t) => t.id !== id) }));
      notify('success', 'Teacher deleted', teacher.teacherName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteTeachers = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.teachers.forEach((t) => {
        if (!idSet.has(t.id)) return;
        const linked =
          cur.subject_teaches.some((st) => st.teacherCode === t.teacherCode) ||
          cur.subscriptions.some((sub) => sub.teacherCode === t.teacherCode);
        if (linked) skipped += 1;
        else removableIds.add(t.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          teachers: prev.teachers.filter((t) => !removableIds.has(t.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} teacher${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} teacher(s) with linked assignments or subscriptions.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No teachers deleted', `All ${skipped} selected teacher(s) have linked records.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Subject Teaches CRUD + Bulk Delete
  const addSubjectTeach = useCallback(
    (data: Omit<SubjectTeach, 'id'>): MutationResult => {
      const code = data.subjectTeachesCode.trim();
      if (dbRef.current.subject_teaches.some((st) => st.subjectTeachesCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Assignment code "${code}" already exists.` };
      }
      const dupPair = dbRef.current.subject_teaches.some(
        (st) =>
          st.schoolCode === data.schoolCode &&
          st.teacherCode === data.teacherCode &&
          st.subjectCode === data.subjectCode
      );
      if (dupPair) {
        return { ok: false, error: 'This teacher is already assigned to teach that subject at this school.' };
      }
      commitDb((prev) => ({
        ...prev,
        subject_teaches: [...prev.subject_teaches, { ...data, subjectTeachesCode: code, id: getNextId(prev.subject_teaches) }],
      }));
      notify('success', 'Subject assignment added', code);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSubjectTeach = useCallback(
    (id: number, data: Omit<SubjectTeach, 'id'>): MutationResult => {
      const code = data.subjectTeachesCode.trim();
      const conflict = dbRef.current.subject_teaches.some(
        (st) => st.id !== id && st.subjectTeachesCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Assignment code "${code}" already exists.` };
      const dupPair = dbRef.current.subject_teaches.some(
        (st) =>
          st.id !== id &&
          st.schoolCode === data.schoolCode &&
          st.teacherCode === data.teacherCode &&
          st.subjectCode === data.subjectCode
      );
      if (dupPair) {
        return { ok: false, error: 'This teacher is already assigned to teach that subject at this school.' };
      }
      const existing = dbRef.current.subject_teaches.find((st) => st.id === id);
      if (!existing) return { ok: false, error: 'Subject assignment not found.' };

      commitDb((prev) => ({
        ...prev,
        subject_teaches: prev.subject_teaches.map((st) => (st.id === id ? { ...data, subjectTeachesCode: code, id } : st)),
        classes:
          existing.subjectTeachesCode !== code
            ? prev.classes.map((c) => (c.subjectTeachesCode === existing.subjectTeachesCode ? { ...c, subjectTeachesCode: code } : c))
            : prev.classes,
      }));
      notify('success', 'Subject assignment updated', code);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSubjectTeach = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const st = cur.subject_teaches.find((x) => x.id === id);
      if (!st) return { ok: false, error: 'Subject assignment not found.' };
      const linkedClasses = cur.classes.filter((c) => c.subjectTeachesCode === st.subjectTeachesCode).length;
      if (linkedClasses > 0) {
        return {
          ok: false,
          error: `Cannot delete "${st.subjectTeachesCode}" because ${linkedClasses} class(es) reference this assignment.`,
        };
      }
      commitDb((prev) => ({ ...prev, subject_teaches: prev.subject_teaches.filter((x) => x.id !== id) }));
      notify('success', 'Subject assignment removed', st.subjectTeachesCode);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSubjectTeaches = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.subject_teaches.forEach((st) => {
        if (!idSet.has(st.id)) return;
        const linked = cur.classes.some((c) => c.subjectTeachesCode === st.subjectTeachesCode);
        if (linked) skipped += 1;
        else removableIds.add(st.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          subject_teaches: prev.subject_teaches.filter((st) => !removableIds.has(st.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Removed ${deleted} subject assignment${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} assignment(s) linked to classes.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No assignments removed', `All ${skipped} selected assignment(s) are linked to classes.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Subscriptions CRUD + Bulk Delete
  const addSubscription = useCallback(
    (data: Omit<Subscription, 'id'>): MutationResult => {
      const code = data.subsCode.trim();
      if (dbRef.current.subscriptions.some((s) => s.subsCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Subscription code "${code}" already exists.` };
      }
      if (data.dateExpired < data.dateAcquired) {
        return { ok: false, error: 'Expiration date must be on or after the date acquired.' };
      }
      commitDb((prev) => ({
        ...prev,
        subscriptions: [...prev.subscriptions, { ...data, subsCode: code, id: getNextId(prev.subscriptions) }],
      }));
      notify('success', 'Subscription created', `${code} for ${data.teacherCode}`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateSubscription = useCallback(
    (id: number, data: Omit<Subscription, 'id'>): MutationResult => {
      const code = data.subsCode.trim();
      const conflict = dbRef.current.subscriptions.some(
        (s) => s.id !== id && s.subsCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Subscription code "${code}" already exists.` };
      if (data.dateExpired < data.dateAcquired) {
        return { ok: false, error: 'Expiration date must be on or after the date acquired.' };
      }
      commitDb((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) => (s.id === id ? { ...data, subsCode: code, id } : s)),
      }));
      notify('success', 'Subscription updated', code);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteSubscription = useCallback(
    (id: number): MutationResult => {
      const sub = dbRef.current.subscriptions.find((s) => s.id === id);
      if (!sub) return { ok: false, error: 'Subscription not found.' };
      commitDb((prev) => ({ ...prev, subscriptions: prev.subscriptions.filter((s) => s.id !== id) }));
      notify('success', 'Subscription deleted', sub.subsCode);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteSubscriptions = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const count = dbRef.current.subscriptions.filter((s) => idSet.has(s.id)).length;
      if (count > 0) {
        commitDb((prev) => ({
          ...prev,
          subscriptions: prev.subscriptions.filter((s) => !idSet.has(s.id)),
        }));
        notify('success', `Deleted ${count} subscription${count === 1 ? '' : 's'}`);
      }
      return { deleted: count, skipped: 0 };
    },
    [commitDb, notify]
  );

  const renewSubscription = useCallback(
    (id: number, days: number): MutationResult => {
      const sub = dbRef.current.subscriptions.find((s) => s.id === id);
      if (!sub) return { ok: false, error: 'Subscription not found.' };
      const today = getTodayISO();
      const baseDate = sub.dateExpired > today ? sub.dateExpired : today;
      const newExpiry = addDaysISO(baseDate, days);
      commitDb((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.id === id ? { ...s, dateExpired: newExpiry } : s
        ),
      }));
      notify('success', 'Subscription renewed', `${sub.subsCode} extended through ${newExpiry}.`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  // Students CRUD + Bulk Delete
  const addStudent = useCallback(
    (data: Omit<Student, 'id'>): MutationResult => {
      const code = data.studentCode.trim();
      if (dbRef.current.students.some((s) => s.studentCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Student code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        students: [...prev.students, { ...data, studentCode: code, id: getNextId(prev.students) }],
      }));
      notify('success', 'Student registered', data.completeName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateStudent = useCallback(
    (id: number, data: Omit<Student, 'id'>): MutationResult => {
      const code = data.studentCode.trim();
      const conflict = dbRef.current.students.some(
        (s) => s.id !== id && s.studentCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Student code "${code}" already exists.` };
      const existing = dbRef.current.students.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Student not found.' };

      commitDb((prev) => ({
        ...prev,
        students: prev.students.map((s) => (s.id === id ? { ...data, studentCode: code, id } : s)),
        school_year_section_details:
          existing.studentCode !== code
            ? prev.school_year_section_details.map((d) =>
                d.studentCode === existing.studentCode ? { ...d, studentCode: code } : d
              )
            : prev.school_year_section_details,
        attendance_details:
          existing.studentCode !== code
            ? prev.attendance_details.map((d) =>
                d.studentCode === existing.studentCode ? { ...d, studentCode: code } : d
              )
            : prev.attendance_details,
      }));
      notify('success', 'Student profile updated', data.completeName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteStudent = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const student = cur.students.find((s) => s.id === id);
      if (!student) return { ok: false, error: 'Student not found.' };
      const hasAttendance = cur.attendance_details.some((d) => d.studentCode === student.studentCode);
      if (hasAttendance) {
        return {
          ok: false,
          error: `Cannot delete "${student.completeName}" because attendance records exist. Consider marking status as Inactive or Transferred.`,
        };
      }
      commitDb((prev) => ({
        ...prev,
        students: prev.students.filter((s) => s.id !== id),
        school_year_section_details: prev.school_year_section_details.filter(
          (d) => d.studentCode !== student.studentCode
        ),
      }));
      notify('success', 'Student deleted', student.completeName);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteStudents = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      const removableCodes = new Set<string>();
      let skipped = 0;
      cur.students.forEach((st) => {
        if (!idSet.has(st.id)) return;
        const hasAttendance = cur.attendance_details.some((d) => d.studentCode === st.studentCode);
        if (hasAttendance) skipped += 1;
        else {
          removableIds.add(st.id);
          removableCodes.add(st.studentCode);
        }
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          students: prev.students.filter((s) => !removableIds.has(s.id)),
          school_year_section_details: prev.school_year_section_details.filter(
            (d) => !removableCodes.has(d.studentCode)
          ),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} student${deleted === 1 ? '' : 's'}`,
          skipped > 0 ? `Skipped ${skipped} student(s) with attendance history.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No students deleted', `All ${skipped} selected student(s) have attendance history.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Classes CRUD + Bulk Delete
  const addClass = useCallback(
    (data: Omit<ClassRecord, 'id'>): MutationResult => {
      const code = data.classCode.trim();
      if (dbRef.current.classes.some((c) => c.classCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Class code "${code}" already exists.` };
      }
      commitDb((prev) => ({
        ...prev,
        classes: [...prev.classes, { ...data, classCode: code, id: getNextId(prev.classes) }],
      }));
      notify('success', 'Class scheduled', `${code} · ${data.schedule}`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const updateClass = useCallback(
    (id: number, data: Omit<ClassRecord, 'id'>): MutationResult => {
      const code = data.classCode.trim();
      const conflict = dbRef.current.classes.some(
        (c) => c.id !== id && c.classCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Class code "${code}" already exists.` };
      const existing = dbRef.current.classes.find((c) => c.id === id);
      if (!existing) return { ok: false, error: 'Class not found.' };

      commitDb((prev) => ({
        ...prev,
        classes: prev.classes.map((c) => (c.id === id ? { ...data, classCode: code, id } : c)),
        attendances:
          existing.classCode !== code
            ? prev.attendances.map((a) => (a.classCode === existing.classCode ? { ...a, classCode: code } : a))
            : prev.attendances,
      }));
      notify('success', 'Class updated', code);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteClass = useCallback(
    (id: number): MutationResult => {
      const cur = dbRef.current;
      const cls = cur.classes.find((c) => c.id === id);
      if (!cls) return { ok: false, error: 'Class not found.' };
      const linked = cur.attendances.filter((a) => a.classCode === cls.classCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${cls.classCode}" because ${linked} attendance session(s) are linked to it.`,
        };
      }
      commitDb((prev) => ({ ...prev, classes: prev.classes.filter((c) => c.id !== id) }));
      notify('success', 'Class deleted', cls.classCode);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteClasses = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removableIds = new Set<number>();
      let skipped = 0;
      cur.classes.forEach((cls) => {
        if (!idSet.has(cls.id)) return;
        const linked = cur.attendances.some((a) => a.classCode === cls.classCode);
        if (linked) skipped += 1;
        else removableIds.add(cls.id);
      });
      if (removableIds.size > 0) {
        commitDb((prev) => ({
          ...prev,
          classes: prev.classes.filter((c) => !removableIds.has(c.id)),
        }));
      }
      const deleted = removableIds.size;
      if (deleted > 0) {
        notify(
          skipped > 0 ? 'info' : 'success',
          `Deleted ${deleted} class${deleted === 1 ? '' : 'es'}`,
          skipped > 0 ? `Skipped ${skipped} class(es) with attendance sessions.` : undefined
        );
      } else if (skipped > 0) {
        notify('error', 'No classes deleted', `All ${skipped} selected class(es) have attendance sessions.`);
      }
      return { deleted, skipped };
    },
    [commitDb, notify]
  );

  // Attendance + Bulk Delete Sessions
  const createOrOpenAttendanceSession = useCallback(
    (classCode: string, date: string, status: AttendanceSessionStatus = 'Open') => {
      const existing = dbRef.current.attendances.find((a) => a.classCode === classCode && a.date === date);
      if (existing) {
        return { ok: true, session: existing };
      }
      const nextId = getNextId(dbRef.current.attendances);
      const attendanceCode = `ATT-${date.replace(/-/g, '')}-${String(nextId).padStart(2, '0')}`;
      const session: AttendanceSession = {
        id: nextId,
        attendanceCode,
        classCode,
        status,
        date,
      };
      commitDb((prev) => ({
        ...prev,
        attendances: [...prev.attendances, session],
      }));
      notify('success', 'Attendance session started', `${classCode} on ${date}`);
      return { ok: true, session };
    },
    [commitDb, notify]
  );

  const updateAttendanceSessionStatus = useCallback(
    (sessionId: number, status: AttendanceSessionStatus): MutationResult => {
      commitDb((prev) => ({
        ...prev,
        attendances: prev.attendances.map((a) => (a.id === sessionId ? { ...a, status } : a)),
      }));
      notify('success', `Session marked as ${status}`);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const deleteAttendanceSession = useCallback(
    (sessionId: number): MutationResult => {
      const session = dbRef.current.attendances.find((a) => a.id === sessionId);
      if (!session) return { ok: false, error: 'Session not found.' };
      commitDb((prev) => ({
        ...prev,
        attendances: prev.attendances.filter((a) => a.id !== sessionId),
        attendance_details: prev.attendance_details.filter(
          (d) => d.attendanceCode !== session.attendanceCode
        ),
      }));
      notify('success', 'Attendance session deleted', session.attendanceCode);
      return { ok: true };
    },
    [commitDb, notify]
  );

  const bulkDeleteAttendanceSessions = useCallback(
    (ids: number[]): BulkDeleteResult => {
      const idSet = new Set(ids);
      const cur = dbRef.current;
      const removingCodes = new Set(
        cur.attendances.filter((a) => idSet.has(a.id)).map((a) => a.attendanceCode)
      );
      const count = removingCodes.size;
      if (count > 0) {
        commitDb((prev) => ({
          ...prev,
          attendances: prev.attendances.filter((a) => !idSet.has(a.id)),
          attendance_details: prev.attendance_details.filter(
            (d) => !removingCodes.has(d.attendanceCode)
          ),
        }));
        notify('success', `Deleted ${count} attendance session${count === 1 ? '' : 's'}`);
      }
      return { deleted: count, skipped: 0 };
    },
    [commitDb, notify]
  );

  const saveAttendanceDetailsBatch = useCallback(
    (
      attendanceCode: string,
      details: Omit<AttendanceDetail, 'id' | 'attendanceDetailCode' | 'attendanceCode'>[],
      nextStatus?: AttendanceSessionStatus
    ): MutationResult => {
      commitDb((prev) => {
        const remaining = prev.attendance_details.filter((d) => d.attendanceCode !== attendanceCode);
        let nextDetId = getNextId(remaining);
        const inserted: AttendanceDetail[] = details.map((item) => {
          const record: AttendanceDetail = {
            ...item,
            id: nextDetId,
            attendanceDetailCode: `ADET-${String(nextDetId).padStart(4, '0')}`,
            attendanceCode,
          };
          nextDetId++;
          return record;
        });

        return {
          ...prev,
          attendance_details: [...remaining, ...inserted],
          attendances: nextStatus
            ? prev.attendances.map((a) =>
                a.attendanceCode === attendanceCode ? { ...a, status: nextStatus } : a
              )
            : prev.attendances,
        };
      });
      notify(
        'success',
        nextStatus ? `Attendance saved (${nextStatus})` : 'Attendance records saved',
        `${details.length} student record(s) updated.`
      );
      return { ok: true };
    },
    [commitDb, notify]
  );

  return (
    <AppDataContext.Provider
      value={{
        db,
        currentUser,
        authStatus,
        activePage,
        selectedClassForAttendance,
        toasts,
        setActivePage,
        openAttendanceForClass,
        clearSelectedClassForAttendance,
        dismissToast,
        notify,
        resetDemoData,
        deleteAllData,
        refreshDbStatus,
        testMysqlConnection,
        switchDatabaseDriver,
        syncDatabases,
        downloadMysqlBackup,
        downloadJsonMirror,
        setupDefaultAdmin,
        login,
        logout,
        addUser,
        updateUser,
        deleteUser,
        addSchool,
        updateSchool,
        deleteSchool,
        bulkDeleteSchools,
        addSchoolYear,
        updateSchoolYear,
        deleteSchoolYear,
        bulkDeleteSchoolYears,
        setActiveSchoolYear,
        addSection,
        updateSection,
        deleteSection,
        bulkDeleteSections,
        addSchoolYearSection,
        updateSchoolYearSection,
        deleteSchoolYearSection,
        bulkDeleteSchoolYearSections,
        enrollStudentInSection,
        unenrollStudentFromSection,
        bulkUnenrollStudents,
        getDetailsCodeForSySection,
        addSubject,
        updateSubject,
        deleteSubject,
        bulkDeleteSubjects,
        addTeacher,
        updateTeacher,
        deleteTeacher,
        bulkDeleteTeachers,
        addSubjectTeach,
        updateSubjectTeach,
        deleteSubjectTeach,
        bulkDeleteSubjectTeaches,
        addSubscription,
        updateSubscription,
        deleteSubscription,
        bulkDeleteSubscriptions,
        renewSubscription,
        addStudent,
        updateStudent,
        deleteStudent,
        bulkDeleteStudents,
        addClass,
        updateClass,
        deleteClass,
        bulkDeleteClasses,
        createOrOpenAttendanceSession,
        updateAttendanceSessionStatus,
        deleteAttendanceSession,
        bulkDeleteAttendanceSessions,
        saveAttendanceDetailsBatch,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used inside AppDataProvider');
  }
  return ctx;
}
