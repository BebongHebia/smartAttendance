import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
import { addDaysISO, getNextId, getTodayISO, simpleHash } from '../utils/formatters';

const STORAGE_KEY = 'smart_attendance_db_v2';
const AUTH_KEY = 'smart_attendance_admin_session_v2';

interface MutationResult {
  ok: boolean;
  error?: string;
}

interface AppDataContextValue {
  db: SmartAttendanceDatabase;
  currentUser: AdminUser | null;
  activePage: PageId;
  selectedClassForAttendance: string | null;
  toasts: ToastMessage[];
  setActivePage: (page: PageId) => void;
  openAttendanceForClass: (classCode: string) => void;
  clearSelectedClassForAttendance: () => void;
  dismissToast: (id: string) => void;
  notify: (type: ToastMessage['type'], title: string, description?: string) => void;
  resetDemoData: () => void;

  // Auth / Admin users
  login: (username: string, password: string) => MutationResult;
  logout: () => void;
  addUser: (data: Omit<AdminUser, 'id' | 'passwordHash'> & { password: string }) => MutationResult;
  updateUser: (id: number, data: Partial<Omit<AdminUser, 'id' | 'passwordHash'>> & { password?: string }) => MutationResult;
  deleteUser: (id: number) => MutationResult;

  // Schools
  addSchool: (data: Omit<School, 'id'>) => MutationResult;
  updateSchool: (id: number, data: Omit<School, 'id'>) => MutationResult;
  deleteSchool: (id: number) => MutationResult;

  // School Years
  addSchoolYear: (data: Omit<SchoolYear, 'id'>) => MutationResult;
  updateSchoolYear: (id: number, data: Omit<SchoolYear, 'id'>) => MutationResult;
  deleteSchoolYear: (id: number) => MutationResult;
  setActiveSchoolYear: (id: number) => MutationResult;

  // Sections
  addSection: (data: Omit<Section, 'id'>) => MutationResult;
  updateSection: (id: number, data: Omit<Section, 'id'>) => MutationResult;
  deleteSection: (id: number) => MutationResult;

  // School Year Sections
  addSchoolYearSection: (data: Omit<SchoolYearSection, 'id'>, detailsCode: string) => MutationResult;
  updateSchoolYearSection: (id: number, data: Omit<SchoolYearSection, 'id'>) => MutationResult;
  deleteSchoolYearSection: (id: number) => MutationResult;

  // Enrollment Roster (school_year_section_details)
  enrollStudentInSection: (sySectionId: number, sySectionDetailsCode: string, studentCode: string) => MutationResult;
  unenrollStudentFromSection: (detailId: number) => MutationResult;
  getDetailsCodeForSySection: (sySectionId: number) => string;

  // Subjects
  addSubject: (data: Omit<Subject, 'id'>) => MutationResult;
  updateSubject: (id: number, data: Omit<Subject, 'id'>) => MutationResult;
  deleteSubject: (id: number) => MutationResult;

  // Teachers
  addTeacher: (data: Omit<Teacher, 'id'>) => MutationResult;
  updateTeacher: (id: number, data: Omit<Teacher, 'id'>) => MutationResult;
  deleteTeacher: (id: number) => MutationResult;

  // Subject Teaches
  addSubjectTeach: (data: Omit<SubjectTeach, 'id'>) => MutationResult;
  updateSubjectTeach: (id: number, data: Omit<SubjectTeach, 'id'>) => MutationResult;
  deleteSubjectTeach: (id: number) => MutationResult;

  // Subscriptions
  addSubscription: (data: Omit<Subscription, 'id'>) => MutationResult;
  updateSubscription: (id: number, data: Omit<Subscription, 'id'>) => MutationResult;
  deleteSubscription: (id: number) => MutationResult;
  renewSubscription: (id: number, days: number) => MutationResult;

  // Students
  addStudent: (data: Omit<Student, 'id'>) => MutationResult;
  updateStudent: (id: number, data: Omit<Student, 'id'>) => MutationResult;
  deleteStudent: (id: number) => MutationResult;

  // Classes
  addClass: (data: Omit<ClassRecord, 'id'>) => MutationResult;
  updateClass: (id: number, data: Omit<ClassRecord, 'id'>) => MutationResult;
  deleteClass: (id: number) => MutationResult;

  // Attendance
  createOrOpenAttendanceSession: (
    classCode: string,
    date: string,
    status?: AttendanceSessionStatus
  ) => { ok: boolean; session?: AttendanceSession; error?: string };
  updateAttendanceSessionStatus: (sessionId: number, status: AttendanceSessionStatus) => MutationResult;
  deleteAttendanceSession: (sessionId: number) => MutationResult;
  saveAttendanceDetailsBatch: (
    attendanceCode: string,
    details: Omit<AttendanceDetail, 'id' | 'attendanceDetailCode' | 'attendanceCode'>[],
    nextStatus?: AttendanceSessionStatus
  ) => MutationResult;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

function loadInitialDb(): SmartAttendanceDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SmartAttendanceDatabase;
      if (
        parsed &&
        Array.isArray(parsed.schools) &&
        Array.isArray(parsed.students) &&
        Array.isArray(parsed.teachers) &&
        Array.isArray(parsed.subject_teaches) &&
        Array.isArray(parsed.subscriptions)
      ) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data if storage is unavailable or corrupted
  }
  return buildSeedDatabase();
}

function loadInitialUser(database: SmartAttendanceDatabase): AdminUser | null {
  try {
    const savedId = localStorage.getItem(AUTH_KEY);
    if (!savedId || savedId === 'LOGGED_OUT') return null;
    const matched = database.users.find((u) => String(u.id) === savedId);
    if (matched) return matched;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [initialState] = useState(() => {
    const loadedDb = loadInitialDb();
    return { loadedDb, loadedUser: loadInitialUser(loadedDb) };
  });
  const [db, setDb] = useState<SmartAttendanceDatabase>(initialState.loadedDb);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(initialState.loadedUser);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedClassForAttendance, setSelectedClassForAttendance] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // ignore quota errors
    }
  }, [db]);

  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem(AUTH_KEY, String(currentUser.id));
      } else {
        localStorage.setItem(AUTH_KEY, 'LOGGED_OUT');
      }
    } catch {
      // ignore storage errors
    }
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
      }, 3600);
    },
    [dismissToast]
  );

  const openAttendanceForClass = useCallback((classCode: string) => {
    setSelectedClassForAttendance(classCode);
    setActivePage('attendance');
  }, []);

  const clearSelectedClassForAttendance = useCallback(() => {
    setSelectedClassForAttendance(null);
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = buildSeedDatabase();
    setDb(fresh);
    setCurrentUser(fresh.users[0] ?? null);
    setActivePage('dashboard');
    notify('info', 'Sample records restored', 'All tables have been reset to the initial school dataset.');
  }, [notify]);

  // Auth / Admin Users
  const login = useCallback(
    (username: string, password: string): MutationResult => {
      const user = db.users.find(
        (u) => u.username.toLowerCase() === username.trim().toLowerCase()
      );
      if (!user || user.passwordHash !== simpleHash(password)) {
        return { ok: false, error: 'Invalid username or password.' };
      }
      setCurrentUser(user);
      setActivePage('dashboard');
      notify('success', `Welcome back, ${user.completeName}`);
      return { ok: true };
    },
    [db.users, notify]
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
  }, []);

  const addUser = useCallback(
    (data: Omit<AdminUser, 'id' | 'passwordHash'> & { password: string }): MutationResult => {
      const exists = db.users.some(
        (u) =>
          u.username.toLowerCase() === data.username.trim().toLowerCase() ||
          u.userCode.toLowerCase() === data.userCode.trim().toLowerCase()
      );
      if (exists) return { ok: false, error: 'Username or User Code already exists.' };
      const newUser: AdminUser = {
        id: getNextId(db.users),
        userCode: data.userCode.trim(),
        completeName: data.completeName.trim(),
        username: data.username.trim(),
        passwordHash: simpleHash(data.password),
        role: data.role,
      };
      setDb((prev) => ({ ...prev, users: [...prev.users, newUser] }));
      notify('success', 'Admin account created', `${newUser.completeName} can now sign in.`);
      return { ok: true };
    },
    [db.users, notify]
  );

  const updateUser = useCallback(
    (
      id: number,
      data: Partial<Omit<AdminUser, 'id' | 'passwordHash'>> & { password?: string }
    ): MutationResult => {
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) => {
          if (u.id !== id) return u;
          const updated: AdminUser = {
            ...u,
            userCode: data.userCode !== undefined ? data.userCode.trim() : u.userCode,
            completeName: data.completeName !== undefined ? data.completeName.trim() : u.completeName,
            username: data.username !== undefined ? data.username.trim() : u.username,
            role: data.role ?? u.role,
            passwordHash: data.password ? simpleHash(data.password) : u.passwordHash,
          };
          if (currentUser?.id === id) setCurrentUser(updated);
          return updated;
        }),
      }));
      notify('success', 'Admin account updated');
      return { ok: true };
    },
    [currentUser?.id, notify]
  );

  const deleteUser = useCallback(
    (id: number): MutationResult => {
      if (db.users.length <= 1) {
        return { ok: false, error: 'At least one admin account must remain active.' };
      }
      if (currentUser?.id === id) {
        return { ok: false, error: 'You cannot delete the account currently signed in.' };
      }
      setDb((prev) => ({ ...prev, users: prev.users.filter((u) => u.id !== id) }));
      notify('success', 'Admin account removed');
      return { ok: true };
    },
    [currentUser?.id, db.users.length, notify]
  );

  // Schools CRUD
  const addSchool = useCallback(
    (data: Omit<School, 'id'>): MutationResult => {
      const code = data.schoolCode.trim();
      if (db.schools.some((s) => s.schoolCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `School code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        schools: [...prev.schools, { ...data, schoolCode: code, id: getNextId(prev.schools) }],
      }));
      notify('success', 'School added', data.schoolName);
      return { ok: true };
    },
    [db.schools, notify]
  );

  const updateSchool = useCallback(
    (id: number, data: Omit<School, 'id'>): MutationResult => {
      const code = data.schoolCode.trim();
      const conflict = db.schools.some(
        (s) => s.id !== id && s.schoolCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `School code "${code}" already exists.` };
      const existing = db.schools.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'School record not found.' };

      setDb((prev) => {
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
    [db.schools, notify]
  );

  const deleteSchool = useCallback(
    (id: number): MutationResult => {
      const school = db.schools.find((s) => s.id === id);
      if (!school) return { ok: false, error: 'School not found.' };
      const linked =
        db.school_years.filter((x) => x.schoolCode === school.schoolCode).length +
        db.sections.filter((x) => x.schoolCode === school.schoolCode).length +
        db.subjects.filter((x) => x.schoolCode === school.schoolCode).length +
        db.teachers.filter((x) => x.schoolCode === school.schoolCode).length +
        db.students.filter((x) => x.schoolCode === school.schoolCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${school.schoolName}" because ${linked} linked record(s) reference it.`,
        };
      }
      setDb((prev) => ({ ...prev, schools: prev.schools.filter((s) => s.id !== id) }));
      notify('success', 'School deleted', school.schoolName);
      return { ok: true };
    },
    [db.schools, db.school_years, db.sections, db.subjects, db.teachers, db.students, notify]
  );

  // School Years CRUD
  const addSchoolYear = useCallback(
    (data: Omit<SchoolYear, 'id'>): MutationResult => {
      const code = data.syCode.trim();
      if (db.school_years.some((sy) => sy.syCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `School Year code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        school_years: [...prev.school_years, { ...data, syCode: code, id: getNextId(prev.school_years) }],
      }));
      notify('success', 'School year added', data.schoolYear);
      return { ok: true };
    },
    [db.school_years, notify]
  );

  const updateSchoolYear = useCallback(
    (id: number, data: Omit<SchoolYear, 'id'>): MutationResult => {
      const code = data.syCode.trim();
      const conflict = db.school_years.some(
        (sy) => sy.id !== id && sy.syCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `School Year code "${code}" already exists.` };
      const existing = db.school_years.find((sy) => sy.id === id);
      if (!existing) return { ok: false, error: 'School year not found.' };

      setDb((prev) => ({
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
    [db.school_years, notify]
  );

  const setActiveSchoolYear = useCallback(
    (id: number): MutationResult => {
      const target = db.school_years.find((sy) => sy.id === id);
      if (!target) return { ok: false, error: 'School year not found.' };
      setDb((prev) => ({
        ...prev,
        school_years: prev.school_years.map((sy) => {
          if (sy.schoolCode !== target.schoolCode) return sy;
          return { ...sy, status: sy.id === id ? 'Active' : sy.status === 'Active' ? 'Inactive' : sy.status };
        }),
      }));
      notify('success', 'Active school year updated', `${target.schoolYear} is now active.`);
      return { ok: true };
    },
    [db.school_years, notify]
  );

  const deleteSchoolYear = useCallback(
    (id: number): MutationResult => {
      const sy = db.school_years.find((x) => x.id === id);
      if (!sy) return { ok: false, error: 'School year not found.' };
      const linked = db.school_year_sections.filter((sys) => sys.syCode === sy.syCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${sy.schoolYear}" because ${linked} section assignment(s) depend on it.`,
        };
      }
      setDb((prev) => ({ ...prev, school_years: prev.school_years.filter((x) => x.id !== id) }));
      notify('success', 'School year deleted', sy.schoolYear);
      return { ok: true };
    },
    [db.school_years, db.school_year_sections, notify]
  );

  // Sections CRUD
  const addSection = useCallback(
    (data: Omit<Section, 'id'>): MutationResult => {
      const code = data.sectionCode.trim();
      if (db.sections.some((s) => s.sectionCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Section code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        sections: [...prev.sections, { ...data, sectionCode: code, id: getNextId(prev.sections) }],
      }));
      notify('success', 'Section added', data.section);
      return { ok: true };
    },
    [db.sections, notify]
  );

  const updateSection = useCallback(
    (id: number, data: Omit<Section, 'id'>): MutationResult => {
      const code = data.sectionCode.trim();
      const conflict = db.sections.some(
        (s) => s.id !== id && s.sectionCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Section code "${code}" already exists.` };
      const existing = db.sections.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Section not found.' };

      setDb((prev) => ({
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
    [db.sections, notify]
  );

  const deleteSection = useCallback(
    (id: number): MutationResult => {
      const sec = db.sections.find((s) => s.id === id);
      if (!sec) return { ok: false, error: 'Section not found.' };
      const linked = db.school_year_sections.filter((sys) => sys.sectionCode === sec.sectionCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${sec.section}" because it is assigned to ${linked} school year offering(s).`,
        };
      }
      setDb((prev) => ({ ...prev, sections: prev.sections.filter((s) => s.id !== id) }));
      notify('success', 'Section deleted', sec.section);
      return { ok: true };
    },
    [db.sections, db.school_year_sections, notify]
  );

  // School Year Section Offerings
  const getDetailsCodeForSySection = useCallback(
    (sySectionId: number): string => {
      const found = db.school_year_section_details.find((d) => d.sySectionId === sySectionId);
      if (found) return found.sySectionDetailsCode;
      const sys = db.school_year_sections.find((s) => s.id === sySectionId);
      if (!sys) return `SYSD-${sySectionId}`;
      const secSlug = sys.sectionCode.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
      const gradeNum = sys.grade_level.replace(/\D/g, '') || '00';
      return `SYSD-${sys.syCode.replace(/[^0-9]/g, '').slice(-2)}${gradeNum}-${secSlug}`;
    },
    [db.school_year_section_details, db.school_year_sections]
  );

  const addSchoolYearSection = useCallback(
    (data: Omit<SchoolYearSection, 'id'>, detailsCode: string): MutationResult => {
      const duplicate = db.school_year_sections.some(
        (sys) => sys.syCode === data.syCode && sys.sectionCode === data.sectionCode
      );
      if (duplicate) {
        return { ok: false, error: 'This section is already assigned to the selected school year.' };
      }
      setDb((prev) => {
        const nextId = getNextId(prev.school_year_sections);
        return {
          ...prev,
          school_year_sections: [...prev.school_year_sections, { ...data, id: nextId }],
        };
      });
      notify('success', 'Section assigned to school year', `${data.grade_level} (${detailsCode || 'ready for enrollment'})`);
      return { ok: true };
    },
    [db.school_year_sections, notify]
  );

  const updateSchoolYearSection = useCallback(
    (id: number, data: Omit<SchoolYearSection, 'id'>): MutationResult => {
      const duplicate = db.school_year_sections.some(
        (sys) => sys.id !== id && sys.syCode === data.syCode && sys.sectionCode === data.sectionCode
      );
      if (duplicate) {
        return { ok: false, error: 'This section is already assigned to the selected school year.' };
      }
      setDb((prev) => ({
        ...prev,
        school_year_sections: prev.school_year_sections.map((sys) =>
          sys.id === id ? { ...data, id } : sys
        ),
      }));
      notify('success', 'Assignment updated');
      return { ok: true };
    },
    [db.school_year_sections, notify]
  );

  const deleteSchoolYearSection = useCallback(
    (id: number): MutationResult => {
      const details = db.school_year_section_details.filter((d) => d.sySectionId === id);
      const codes = new Set(details.map((d) => d.sySectionDetailsCode));
      const linkedClasses = db.classes.filter((c) => codes.has(c.sySectionDetailsCode)).length;
      if (linkedClasses > 0) {
        return {
          ok: false,
          error: `Cannot remove assignment because ${linkedClasses} class(es) reference its roster code.`,
        };
      }
      setDb((prev) => ({
        ...prev,
        school_year_sections: prev.school_year_sections.filter((sys) => sys.id !== id),
        school_year_section_details: prev.school_year_section_details.filter((d) => d.sySectionId !== id),
      }));
      notify('success', 'Section assignment removed');
      return { ok: true };
    },
    [db.classes, db.school_year_section_details, notify]
  );

  // Enrollment Roster
  const enrollStudentInSection = useCallback(
    (sySectionId: number, sySectionDetailsCode: string, studentCode: string): MutationResult => {
      const exists = db.school_year_section_details.some(
        (d) => d.sySectionId === sySectionId && d.studentCode === studentCode
      );
      if (exists) {
        return { ok: false, error: 'Student is already enrolled in this section.' };
      }
      setDb((prev) => ({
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
    [db.school_year_section_details, notify]
  );

  const unenrollStudentFromSection = useCallback(
    (detailId: number): MutationResult => {
      setDb((prev) => ({
        ...prev,
        school_year_section_details: prev.school_year_section_details.filter((d) => d.id !== detailId),
      }));
      notify('success', 'Student removed from roster');
      return { ok: true };
    },
    [notify]
  );

  // Subjects CRUD
  const addSubject = useCallback(
    (data: Omit<Subject, 'id'>): MutationResult => {
      const code = data.subjectCode.trim();
      if (db.subjects.some((s) => s.subjectCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Subject code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        subjects: [...prev.subjects, { ...data, subjectCode: code, id: getNextId(prev.subjects) }],
      }));
      notify('success', 'Subject added', data.subjectName);
      return { ok: true };
    },
    [db.subjects, notify]
  );

  const updateSubject = useCallback(
    (id: number, data: Omit<Subject, 'id'>): MutationResult => {
      const code = data.subjectCode.trim();
      const conflict = db.subjects.some(
        (s) => s.id !== id && s.subjectCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Subject code "${code}" already exists.` };
      const existing = db.subjects.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Subject not found.' };

      setDb((prev) => ({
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
    [db.subjects, notify]
  );

  const deleteSubject = useCallback(
    (id: number): MutationResult => {
      const sub = db.subjects.find((s) => s.id === id);
      if (!sub) return { ok: false, error: 'Subject not found.' };
      const linkedClasses = db.classes.filter((c) => c.subjectCode === sub.subjectCode).length;
      const linkedTeaches = db.subject_teaches.filter((st) => st.subjectCode === sub.subjectCode).length;
      if (linkedClasses > 0 || linkedTeaches > 0) {
        return {
          ok: false,
          error: `Cannot delete "${sub.subjectName}" because ${linkedClasses + linkedTeaches} linked record(s) use this subject.`,
        };
      }
      setDb((prev) => ({ ...prev, subjects: prev.subjects.filter((s) => s.id !== id) }));
      notify('success', 'Subject deleted', sub.subjectName);
      return { ok: true };
    },
    [db.classes, db.subject_teaches, db.subjects, notify]
  );

  // Teachers CRUD
  const addTeacher = useCallback(
    (data: Omit<Teacher, 'id'>): MutationResult => {
      const code = data.teacherCode.trim();
      if (db.teachers.some((t) => t.teacherCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Teacher code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        teachers: [...prev.teachers, { ...data, teacherCode: code, id: getNextId(prev.teachers) }],
      }));
      notify('success', 'Teacher added', data.teacherName);
      return { ok: true };
    },
    [db.teachers, notify]
  );

  const updateTeacher = useCallback(
    (id: number, data: Omit<Teacher, 'id'>): MutationResult => {
      const code = data.teacherCode.trim();
      const conflict = db.teachers.some(
        (t) => t.id !== id && t.teacherCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Teacher code "${code}" already exists.` };
      const existing = db.teachers.find((t) => t.id === id);
      if (!existing) return { ok: false, error: 'Teacher not found.' };

      setDb((prev) => ({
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
    [db.teachers, notify]
  );

  const deleteTeacher = useCallback(
    (id: number): MutationResult => {
      const teacher = db.teachers.find((t) => t.id === id);
      if (!teacher) return { ok: false, error: 'Teacher not found.' };
      const linkedTeaches = db.subject_teaches.filter((st) => st.teacherCode === teacher.teacherCode).length;
      const linkedSubs = db.subscriptions.filter((sub) => sub.teacherCode === teacher.teacherCode).length;
      if (linkedTeaches > 0 || linkedSubs > 0) {
        return {
          ok: false,
          error: `Cannot delete "${teacher.teacherName}" because ${linkedTeaches} subject assignment(s) and ${linkedSubs} subscription(s) reference them.`,
        };
      }
      setDb((prev) => ({ ...prev, teachers: prev.teachers.filter((t) => t.id !== id) }));
      notify('success', 'Teacher deleted', teacher.teacherName);
      return { ok: true };
    },
    [db.teachers, db.subject_teaches, db.subscriptions, notify]
  );

  // Subject Teaches CRUD
  const addSubjectTeach = useCallback(
    (data: Omit<SubjectTeach, 'id'>): MutationResult => {
      const code = data.subjectTeachesCode.trim();
      if (db.subject_teaches.some((st) => st.subjectTeachesCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Assignment code "${code}" already exists.` };
      }
      const dupPair = db.subject_teaches.some(
        (st) =>
          st.schoolCode === data.schoolCode &&
          st.teacherCode === data.teacherCode &&
          st.subjectCode === data.subjectCode
      );
      if (dupPair) {
        return { ok: false, error: 'This teacher is already assigned to teach that subject at this school.' };
      }
      setDb((prev) => ({
        ...prev,
        subject_teaches: [...prev.subject_teaches, { ...data, subjectTeachesCode: code, id: getNextId(prev.subject_teaches) }],
      }));
      notify('success', 'Subject assignment added', code);
      return { ok: true };
    },
    [db.subject_teaches, notify]
  );

  const updateSubjectTeach = useCallback(
    (id: number, data: Omit<SubjectTeach, 'id'>): MutationResult => {
      const code = data.subjectTeachesCode.trim();
      const conflict = db.subject_teaches.some(
        (st) => st.id !== id && st.subjectTeachesCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Assignment code "${code}" already exists.` };
      const dupPair = db.subject_teaches.some(
        (st) =>
          st.id !== id &&
          st.schoolCode === data.schoolCode &&
          st.teacherCode === data.teacherCode &&
          st.subjectCode === data.subjectCode
      );
      if (dupPair) {
        return { ok: false, error: 'This teacher is already assigned to teach that subject at this school.' };
      }
      const existing = db.subject_teaches.find((st) => st.id === id);
      if (!existing) return { ok: false, error: 'Subject assignment not found.' };

      setDb((prev) => ({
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
    [db.subject_teaches, notify]
  );

  const deleteSubjectTeach = useCallback(
    (id: number): MutationResult => {
      const st = db.subject_teaches.find((x) => x.id === id);
      if (!st) return { ok: false, error: 'Subject assignment not found.' };
      const linkedClasses = db.classes.filter((c) => c.subjectTeachesCode === st.subjectTeachesCode).length;
      if (linkedClasses > 0) {
        return {
          ok: false,
          error: `Cannot delete "${st.subjectTeachesCode}" because ${linkedClasses} class(es) reference this assignment.`,
        };
      }
      setDb((prev) => ({ ...prev, subject_teaches: prev.subject_teaches.filter((x) => x.id !== id) }));
      notify('success', 'Subject assignment removed', st.subjectTeachesCode);
      return { ok: true };
    },
    [db.classes, db.subject_teaches, notify]
  );

  // Subscriptions CRUD
  const addSubscription = useCallback(
    (data: Omit<Subscription, 'id'>): MutationResult => {
      const code = data.subsCode.trim();
      if (db.subscriptions.some((s) => s.subsCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Subscription code "${code}" already exists.` };
      }
      if (data.dateExpired < data.dateAcquired) {
        return { ok: false, error: 'Expiration date must be on or after the date acquired.' };
      }
      setDb((prev) => ({
        ...prev,
        subscriptions: [...prev.subscriptions, { ...data, subsCode: code, id: getNextId(prev.subscriptions) }],
      }));
      notify('success', 'Subscription created', `${code} for ${data.teacherCode}`);
      return { ok: true };
    },
    [db.subscriptions, notify]
  );

  const updateSubscription = useCallback(
    (id: number, data: Omit<Subscription, 'id'>): MutationResult => {
      const code = data.subsCode.trim();
      const conflict = db.subscriptions.some(
        (s) => s.id !== id && s.subsCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Subscription code "${code}" already exists.` };
      if (data.dateExpired < data.dateAcquired) {
        return { ok: false, error: 'Expiration date must be on or after the date acquired.' };
      }
      setDb((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) => (s.id === id ? { ...data, subsCode: code, id } : s)),
      }));
      notify('success', 'Subscription updated', code);
      return { ok: true };
    },
    [db.subscriptions, notify]
  );

  const deleteSubscription = useCallback(
    (id: number): MutationResult => {
      const sub = db.subscriptions.find((s) => s.id === id);
      if (!sub) return { ok: false, error: 'Subscription not found.' };
      setDb((prev) => ({ ...prev, subscriptions: prev.subscriptions.filter((s) => s.id !== id) }));
      notify('success', 'Subscription deleted', sub.subsCode);
      return { ok: true };
    },
    [db.subscriptions, notify]
  );

  const renewSubscription = useCallback(
    (id: number, days: number): MutationResult => {
      const sub = db.subscriptions.find((s) => s.id === id);
      if (!sub) return { ok: false, error: 'Subscription not found.' };
      const today = getTodayISO();
      const baseDate = sub.dateExpired > today ? sub.dateExpired : today;
      const newExpiry = addDaysISO(baseDate, days);
      setDb((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.id === id ? { ...s, dateExpired: newExpiry } : s
        ),
      }));
      notify('success', 'Subscription renewed', `${sub.subsCode} extended through ${newExpiry}.`);
      return { ok: true };
    },
    [db.subscriptions, notify]
  );

  // Students CRUD
  const addStudent = useCallback(
    (data: Omit<Student, 'id'>): MutationResult => {
      const code = data.studentCode.trim();
      if (db.students.some((s) => s.studentCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Student code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        students: [...prev.students, { ...data, studentCode: code, id: getNextId(prev.students) }],
      }));
      notify('success', 'Student registered', data.completeName);
      return { ok: true };
    },
    [db.students, notify]
  );

  const updateStudent = useCallback(
    (id: number, data: Omit<Student, 'id'>): MutationResult => {
      const code = data.studentCode.trim();
      const conflict = db.students.some(
        (s) => s.id !== id && s.studentCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Student code "${code}" already exists.` };
      const existing = db.students.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Student not found.' };

      setDb((prev) => ({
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
    [db.students, notify]
  );

  const deleteStudent = useCallback(
    (id: number): MutationResult => {
      const student = db.students.find((s) => s.id === id);
      if (!student) return { ok: false, error: 'Student not found.' };
      const hasAttendance = db.attendance_details.some((d) => d.studentCode === student.studentCode);
      if (hasAttendance) {
        return {
          ok: false,
          error: `Cannot delete "${student.completeName}" because attendance records exist. Consider marking status as Inactive or Transferred.`,
        };
      }
      setDb((prev) => ({
        ...prev,
        students: prev.students.filter((s) => s.id !== id),
        school_year_section_details: prev.school_year_section_details.filter(
          (d) => d.studentCode !== student.studentCode
        ),
      }));
      notify('success', 'Student deleted', student.completeName);
      return { ok: true };
    },
    [db.attendance_details, db.students, notify]
  );

  // Classes CRUD
  const addClass = useCallback(
    (data: Omit<ClassRecord, 'id'>): MutationResult => {
      const code = data.classCode.trim();
      if (db.classes.some((c) => c.classCode.toLowerCase() === code.toLowerCase())) {
        return { ok: false, error: `Class code "${code}" already exists.` };
      }
      setDb((prev) => ({
        ...prev,
        classes: [...prev.classes, { ...data, classCode: code, id: getNextId(prev.classes) }],
      }));
      notify('success', 'Class scheduled', `${code} · ${data.schedule}`);
      return { ok: true };
    },
    [db.classes, notify]
  );

  const updateClass = useCallback(
    (id: number, data: Omit<ClassRecord, 'id'>): MutationResult => {
      const code = data.classCode.trim();
      const conflict = db.classes.some(
        (c) => c.id !== id && c.classCode.toLowerCase() === code.toLowerCase()
      );
      if (conflict) return { ok: false, error: `Class code "${code}" already exists.` };
      const existing = db.classes.find((c) => c.id === id);
      if (!existing) return { ok: false, error: 'Class not found.' };

      setDb((prev) => ({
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
    [db.classes, notify]
  );

  const deleteClass = useCallback(
    (id: number): MutationResult => {
      const cls = db.classes.find((c) => c.id === id);
      if (!cls) return { ok: false, error: 'Class not found.' };
      const linked = db.attendances.filter((a) => a.classCode === cls.classCode).length;
      if (linked > 0) {
        return {
          ok: false,
          error: `Cannot delete "${cls.classCode}" because ${linked} attendance session(s) are linked to it.`,
        };
      }
      setDb((prev) => ({ ...prev, classes: prev.classes.filter((c) => c.id !== id) }));
      notify('success', 'Class deleted', cls.classCode);
      return { ok: true };
    },
    [db.attendances, db.classes, notify]
  );

  // Attendance
  const createOrOpenAttendanceSession = useCallback(
    (classCode: string, date: string, status: AttendanceSessionStatus = 'Open') => {
      const existing = db.attendances.find((a) => a.classCode === classCode && a.date === date);
      if (existing) {
        return { ok: true, session: existing };
      }
      const nextId = getNextId(db.attendances);
      const attendanceCode = `ATT-${date.replace(/-/g, '')}-${String(nextId).padStart(2, '0')}`;
      const session: AttendanceSession = {
        id: nextId,
        attendanceCode,
        classCode,
        status,
        date,
      };
      setDb((prev) => ({
        ...prev,
        attendances: [...prev.attendances, session],
      }));
      notify('success', 'Attendance session started', `${classCode} on ${date}`);
      return { ok: true, session };
    },
    [db.attendances, notify]
  );

  const updateAttendanceSessionStatus = useCallback(
    (sessionId: number, status: AttendanceSessionStatus): MutationResult => {
      setDb((prev) => ({
        ...prev,
        attendances: prev.attendances.map((a) => (a.id === sessionId ? { ...a, status } : a)),
      }));
      notify('success', `Session marked as ${status}`);
      return { ok: true };
    },
    [notify]
  );

  const deleteAttendanceSession = useCallback(
    (sessionId: number): MutationResult => {
      const session = db.attendances.find((a) => a.id === sessionId);
      if (!session) return { ok: false, error: 'Session not found.' };
      setDb((prev) => ({
        ...prev,
        attendances: prev.attendances.filter((a) => a.id !== sessionId),
        attendance_details: prev.attendance_details.filter(
          (d) => d.attendanceCode !== session.attendanceCode
        ),
      }));
      notify('success', 'Attendance session deleted', session.attendanceCode);
      return { ok: true };
    },
    [db.attendances, notify]
  );

  const saveAttendanceDetailsBatch = useCallback(
    (
      attendanceCode: string,
      details: Omit<AttendanceDetail, 'id' | 'attendanceDetailCode' | 'attendanceCode'>[],
      nextStatus?: AttendanceSessionStatus
    ): MutationResult => {
      setDb((prev) => {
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
    [notify]
  );

  return (
    <AppDataContext.Provider
      value={{
        db,
        currentUser,
        activePage,
        selectedClassForAttendance,
        toasts,
        setActivePage,
        openAttendanceForClass,
        clearSelectedClassForAttendance,
        dismissToast,
        notify,
        resetDemoData,
        login,
        logout,
        addUser,
        updateUser,
        deleteUser,
        addSchool,
        updateSchool,
        deleteSchool,
        addSchoolYear,
        updateSchoolYear,
        deleteSchoolYear,
        setActiveSchoolYear,
        addSection,
        updateSection,
        deleteSection,
        addSchoolYearSection,
        updateSchoolYearSection,
        deleteSchoolYearSection,
        enrollStudentInSection,
        unenrollStudentFromSection,
        getDetailsCodeForSySection,
        addSubject,
        updateSubject,
        deleteSubject,
        addTeacher,
        updateTeacher,
        deleteTeacher,
        addSubjectTeach,
        updateSubjectTeach,
        deleteSubjectTeach,
        addSubscription,
        updateSubscription,
        deleteSubscription,
        renewSubscription,
        addStudent,
        updateStudent,
        deleteStudent,
        addClass,
        updateClass,
        deleteClass,
        createOrOpenAttendanceSession,
        updateAttendanceSessionStatus,
        deleteAttendanceSession,
        saveAttendanceDetailsBatch,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
