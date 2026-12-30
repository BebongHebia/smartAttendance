import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCheck,
  ChevronRight,
  ClipboardCheck,
  Lock,
  Save,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import { AttendanceRemark, AttendanceSession, ClassRecord } from '../types/schema';
import {
  calculateAttendanceRate,
  formatDateShort,
  getCurrentTimeFormatted,
  getTodayISO,
} from '../utils/formatters';

interface DraftRow {
  studentCode: string;
  completeName: string;
  remark: AttendanceRemark;
  isLate: boolean;
  timeArrival: string;
  note: string;
}

const REMARKS: AttendanceRemark[] = ['Present', 'Late', 'Absent', 'Excused'];

export function AttendancePage() {
  const {
    db,
    selectedClassForAttendance,
    clearSelectedClassForAttendance,
    createOrOpenAttendanceSession,
    saveAttendanceDetailsBatch,
    updateAttendanceSessionStatus,
    deleteAttendanceSession,
    bulkDeleteAttendanceSessions,
    getDetailsCodeForSySection,
  } = useAppData();

  const [tab, setTab] = useState<'rollcall' | 'history'>('rollcall');

  // Cascading Create Attendance flow: School -> School Year -> Section -> Subject (Class) -> Date
  const [selectedSchoolCode, setSelectedSchoolCode] = useState<string>('');
  const [selectedSyCode, setSelectedSyCode] = useState<string>('');
  const [selectedSySectionId, setSelectedSySectionId] = useState<number | ''>('');
  const [selectedClassCode, setSelectedClassCode] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [setupError, setSetupError] = useState<string>('');

  // Only enters Roll Call workspace once a session has been explicitly created or opened
  const [activeSessionCode, setActiveSessionCode] = useState<string | null>(null);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('ALL');
  const [historySchoolFilter, setHistorySchoolFilter] = useState('ALL');
  const [pendingDeleteSession, setPendingDeleteSession] = useState<AttendanceSession | null>(null);
  const [confirmBulkDeleteSessions, setConfirmBulkDeleteSessions] = useState(false);

  const lookups = useMemo(() => {
    const schoolMap = new Map(db.schools.map((s) => [s.schoolCode, s]));
    const syMap = new Map(db.school_years.map((sy) => [sy.syCode, sy]));
    const classMap = new Map(db.classes.map((c) => [c.classCode, c]));
    const subjectMap = new Map(db.subjects.map((s) => [s.subjectCode, s]));
    const studentMap = new Map(db.students.map((s) => [s.studentCode, s]));
    const sySectionMap = new Map(db.school_year_sections.map((s) => [s.id, s]));
    const sectionMap = new Map(db.sections.map((s) => [s.sectionCode, s.section]));
    const subjectTeachMap = new Map(db.subject_teaches.map((st) => [st.subjectTeachesCode, st]));
    const teacherMap = new Map(db.teachers.map((t) => [t.teacherCode, t]));
    const detailsCodeToSySectionId = new Map<string, number>();
    const rosterCountByDetailsCode = new Map<string, number>();
    const rosterCountBySySectionId = new Map<number, number>();

    db.school_year_section_details.forEach((d) => {
      if (!detailsCodeToSySectionId.has(d.sySectionDetailsCode)) {
        detailsCodeToSySectionId.set(d.sySectionDetailsCode, d.sySectionId);
      }
      rosterCountByDetailsCode.set(
        d.sySectionDetailsCode,
        (rosterCountByDetailsCode.get(d.sySectionDetailsCode) ?? 0) + 1
      );
      rosterCountBySySectionId.set(
        d.sySectionId,
        (rosterCountBySySectionId.get(d.sySectionId) ?? 0) + 1
      );
    });

    const getHierarchyForClass = (cls: ClassRecord | undefined) => {
      if (!cls) return { schoolCode: '', syCode: '', sySectionId: '' as number | '' };
      const mappedSySectionId = detailsCodeToSySectionId.get(cls.sySectionDetailsCode);
      const sySection =
        mappedSySectionId !== undefined
          ? sySectionMap.get(mappedSySectionId)
          : db.school_year_sections.find(
              (sys) => getDetailsCodeForSySection(sys.id) === cls.sySectionDetailsCode
            );
      const sy = sySection ? syMap.get(sySection.syCode) : undefined;
      const subject = subjectMap.get(cls.subjectCode);
      return {
        schoolCode: sy?.schoolCode ?? subject?.schoolCode ?? '',
        syCode: sySection?.syCode ?? '',
        sySectionId: sySection?.id ?? ('' as number | ''),
      };
    };

    const getTeacherNameForClass = (cls: ClassRecord | undefined): string => {
      if (!cls) return 'Unassigned';
      const st = subjectTeachMap.get(cls.subjectTeachesCode);
      if (!st) return 'Unassigned';
      return teacherMap.get(st.teacherCode)?.teacherName ?? st.teacherCode;
    };

    return {
      schoolMap,
      syMap,
      classMap,
      subjectMap,
      studentMap,
      sySectionMap,
      sectionMap,
      detailsCodeToSySectionId,
      rosterCountByDetailsCode,
      rosterCountBySySectionId,
      getHierarchyForClass,
      getTeacherNameForClass,
    };
  }, [db, getDetailsCodeForSySection]);

  // Step 2: School Years belonging to the selected School (Active first)
  const schoolYearsForSchool = useMemo(() => {
    if (!selectedSchoolCode) return [];
    return db.school_years
      .filter((sy) => sy.schoolCode === selectedSchoolCode)
      .sort((a, b) => {
        if (a.status === 'Active' && b.status !== 'Active') return -1;
        if (a.status !== 'Active' && b.status === 'Active') return 1;
        return b.schoolYear.localeCompare(a.schoolYear);
      });
  }, [db.school_years, selectedSchoolCode]);

  // Step 3: Sections assigned to the selected School Year
  const sectionsForSy = useMemo(() => {
    if (!selectedSyCode) return [];
    return db.school_year_sections
      .filter((sys) => sys.syCode === selectedSyCode)
      .sort((a, b) => {
        const gCmp = a.grade_level.localeCompare(b.grade_level, undefined, { numeric: true });
        if (gCmp !== 0) return gCmp;
        const nameA = lookups.sectionMap.get(a.sectionCode) ?? a.sectionCode;
        const nameB = lookups.sectionMap.get(b.sectionCode) ?? b.sectionCode;
        return nameA.localeCompare(nameB);
      });
  }, [db.school_year_sections, selectedSyCode, lookups.sectionMap]);

  // Step 4: Subjects (scheduled Classes) belonging to the selected School Year Section
  const classesForSection = useMemo(() => {
    if (selectedSySectionId === '') return [];
    const matchingCodes = new Set<string>();
    db.school_year_section_details.forEach((d) => {
      if (d.sySectionId === selectedSySectionId) {
        matchingCodes.add(d.sySectionDetailsCode);
      }
    });
    matchingCodes.add(getDetailsCodeForSySection(selectedSySectionId));

    return db.classes
      .filter((cls) => matchingCodes.has(cls.sySectionDetailsCode))
      .sort((a, b) => {
        const subA = lookups.subjectMap.get(a.subjectCode)?.subjectName ?? a.subjectCode;
        const subB = lookups.subjectMap.get(b.subjectCode)?.subjectName ?? b.subjectCode;
        return subA.localeCompare(subB) || a.schedule.localeCompare(b.schedule);
      });
  }, [db.classes, db.school_year_section_details, selectedSySectionId, getDetailsCodeForSySection, lookups.subjectMap]);

  // Handle jump from Classes page -> pre-fill cascading selectors
  useEffect(() => {
    if (!selectedClassForAttendance) return;
    const cls = lookups.classMap.get(selectedClassForAttendance);
    if (cls) {
      const hierarchy = lookups.getHierarchyForClass(cls);
      setSelectedSchoolCode(hierarchy.schoolCode);
      setSelectedSyCode(hierarchy.syCode);
      setSelectedSySectionId(hierarchy.sySectionId);
      setSelectedClassCode(cls.classCode);

      const latest = db.attendances
        .filter((a) => a.classCode === cls.classCode)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (latest) {
        setSelectedDate(latest.date);
        setActiveSessionCode(latest.attendanceCode);
      } else {
        setSelectedDate(getTodayISO());
        setActiveSessionCode(null);
      }
      setSetupError('');
      setTab('rollcall');
    }
    clearSelectedClassForAttendance();
  }, [selectedClassForAttendance, db.attendances, lookups, clearSelectedClassForAttendance]);

  const activeSession = useMemo(
    () =>
      activeSessionCode
        ? db.attendances.find((a) => a.attendanceCode === activeSessionCode) ?? null
        : null,
    [db.attendances, activeSessionCode]
  );

  // If the active session was deleted externally (e.g., from History), exit Roll Call cleanly
  useEffect(() => {
    if (activeSessionCode && !activeSession) {
      setActiveSessionCode(null);
      setDraftRows([]);
      setHasUnsavedChanges(false);
    }
  }, [activeSessionCode, activeSession]);

  const previewClass = lookups.classMap.get(selectedClassCode) ?? null;
  const previewExistingSession = useMemo(
    () =>
      selectedClassCode && selectedDate
        ? db.attendances.find((a) => a.classCode === selectedClassCode && a.date === selectedDate) ?? null
        : null,
    [db.attendances, selectedClassCode, selectedDate]
  );
  const previewEnrolledCount = previewClass
    ? lookups.rosterCountByDetailsCode.get(previewClass.sySectionDetailsCode) ?? 0
    : 0;

  const activeClass = activeSession ? lookups.classMap.get(activeSession.classCode) ?? null : null;
  const activeHierarchy = lookups.getHierarchyForClass(activeClass ?? undefined);
  const activeSchoolName = lookups.schoolMap.get(activeHierarchy.schoolCode)?.schoolName ?? '';
  const activeSyLabel = lookups.syMap.get(activeHierarchy.syCode)?.schoolYear ?? '';
  const activeSySection =
    activeHierarchy.sySectionId !== ''
      ? lookups.sySectionMap.get(activeHierarchy.sySectionId)
      : undefined;
  const activeSectionLabel = activeSySection
    ? `${activeSySection.grade_level} — ${lookups.sectionMap.get(activeSySection.sectionCode) ?? activeSySection.sectionCode}`
    : '';
  const activeSubjectName = activeClass
    ? lookups.subjectMap.get(activeClass.subjectCode)?.subjectName ?? activeClass.subjectCode
    : '';

  // Populate draft roll call rows when a session is opened/created
  useEffect(() => {
    if (!activeSession || !activeClass) {
      setDraftRows([]);
      setHasUnsavedChanges(false);
      return;
    }

    const rosterDetails = db.school_year_section_details.filter(
      (d) => d.sySectionDetailsCode === activeClass.sySectionDetailsCode
    );
    const savedByStudent = new Map(
      db.attendance_details
        .filter((d) => d.attendanceCode === activeSession.attendanceCode)
        .map((d) => [d.studentCode, d])
    );

    const rows: DraftRow[] = rosterDetails
      .map((rd) => {
        const st = lookups.studentMap.get(rd.studentCode);
        if (!st) return null;
        const saved = savedByStudent.get(st.studentCode);
        return {
          studentCode: st.studentCode,
          completeName: st.completeName,
          remark: saved?.remark ?? 'Present',
          isLate: saved?.isLate ?? false,
          timeArrival: saved?.timeArrival ?? (saved ? '' : getCurrentTimeFormatted()),
          note: saved?.note ?? '',
        };
      })
      .filter((r): r is DraftRow => r !== null)
      .sort((a, b) => a.completeName.localeCompare(b.completeName));

    setDraftRows(rows);
    setHasUnsavedChanges(false);
  }, [activeSession, activeClass, db.school_year_section_details, db.attendance_details, lookups.studentMap]);

  const rollCallPagination = usePagination(draftRows, 10);
  const isLocked = activeSession?.status === 'Locked';

  // Cascading change handlers reset all downstream selections
  const handleSchoolSelect = (nextSchool: string) => {
    setSelectedSchoolCode(nextSchool);
    setSelectedSyCode('');
    setSelectedSySectionId('');
    setSelectedClassCode('');
    setSetupError('');
  };

  const handleSySelect = (nextSy: string) => {
    setSelectedSyCode(nextSy);
    setSelectedSySectionId('');
    setSelectedClassCode('');
    setSetupError('');
  };

  const handleSectionSelect = (nextVal: string) => {
    setSelectedSySectionId(nextVal ? Number(nextVal) : '');
    setSelectedClassCode('');
    setSetupError('');
  };

  const handleSubjectClassSelect = (nextClassCode: string) => {
    setSelectedClassCode(nextClassCode);
    setSetupError('');
  };

  const handleCreateOrOpenAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolCode) {
      setSetupError('Please select a school first.');
      return;
    }
    if (!selectedSyCode) {
      setSetupError('Please select a school year.');
      return;
    }
    if (selectedSySectionId === '') {
      setSetupError('Please select a section.');
      return;
    }
    if (!selectedClassCode) {
      setSetupError('Please select a subject.');
      return;
    }
    if (!selectedDate) {
      setSetupError('Please select an attendance date.');
      return;
    }

    const res = createOrOpenAttendanceSession(selectedClassCode, selectedDate, 'Open');
    if (!res.ok || !res.session) {
      setSetupError(res.error ?? 'Could not create attendance session.');
      return;
    }
    setSetupError('');
    setActiveSessionCode(res.session.attendanceCode);
    rollCallPagination.resetPage();
  };

  const summary = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    draftRows.forEach((r) => {
      if (r.remark === 'Present') present++;
      else if (r.remark === 'Late') late++;
      else if (r.remark === 'Absent') absent++;
      else if (r.remark === 'Excused') excused++;
    });
    const total = draftRows.length;
    return {
      present,
      late,
      absent,
      excused,
      total,
      rate: calculateAttendanceRate(present, late, total),
    };
  }, [draftRows]);

  const updateRowRemark = (studentCode: string, remark: AttendanceRemark) => {
    if (isLocked) return;
    setDraftRows((prev) =>
      prev.map((row) => {
        if (row.studentCode !== studentCode) return row;
        if (remark === 'Present') {
          return {
            ...row,
            remark,
            isLate: false,
            timeArrival: row.timeArrival || getCurrentTimeFormatted(),
          };
        }
        if (remark === 'Late') {
          return {
            ...row,
            remark,
            isLate: true,
            timeArrival: row.timeArrival || getCurrentTimeFormatted(),
          };
        }
        return {
          ...row,
          remark,
          isLate: false,
          timeArrival: '',
        };
      })
    );
    setHasUnsavedChanges(true);
  };

  const updateRowField = <K extends keyof DraftRow>(
    studentCode: string,
    field: K,
    value: DraftRow[K]
  ) => {
    if (isLocked) return;
    setDraftRows((prev) =>
      prev.map((row) =>
        row.studentCode === studentCode ? { ...row, [field]: value } : row
      )
    );
    setHasUnsavedChanges(true);
  };

  const markAllPresent = () => {
    if (isLocked) return;
    const now = getCurrentTimeFormatted();
    setDraftRows((prev) =>
      prev.map((r) => ({
        ...r,
        remark: 'Present',
        isLate: false,
        timeArrival: r.timeArrival || now,
      }))
    );
    setHasUnsavedChanges(true);
  };

  const handleSave = (nextStatus: 'Open' | 'Submitted' | 'Locked') => {
    if (!activeSession) return;
    saveAttendanceDetailsBatch(
      activeSession.attendanceCode,
      draftRows.map((r) => ({
        studentCode: r.studentCode,
        remark: r.remark,
        isLate: r.isLate,
        timeArrival: r.timeArrival.trim(),
        note: r.note.trim(),
      })),
      nextStatus
    );
    setHasUnsavedChanges(false);
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return [...db.attendances]
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .filter((a) => {
        if (historyStatus !== 'ALL' && a.status !== historyStatus) return false;
        const cls = lookups.classMap.get(a.classCode);
        const hierarchy = lookups.getHierarchyForClass(cls);
        const sub = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
        if (historySchoolFilter !== 'ALL' && hierarchy.schoolCode !== historySchoolFilter) return false;
        if (!q) return true;
        return [a.attendanceCode, a.classCode, sub?.subjectName ?? '', a.date]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .map((a) => {
        const cls = lookups.classMap.get(a.classCode);
        const sub = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
        const hierarchy = lookups.getHierarchyForClass(cls);
        const sySection =
          hierarchy.sySectionId !== ''
            ? lookups.sySectionMap.get(hierarchy.sySectionId)
            : undefined;
        const sectionName = sySection
          ? `${sySection.grade_level} - ${lookups.sectionMap.get(sySection.sectionCode) ?? sySection.sectionCode}`
          : '';
        const details = db.attendance_details.filter((d) => d.attendanceCode === a.attendanceCode);
        const present = details.filter((d) => d.remark === 'Present').length;
        const late = details.filter((d) => d.remark === 'Late').length;
        const absent = details.filter((d) => d.remark === 'Absent').length;
        return {
          ...a,
          subjectName: sub?.subjectName ?? a.classCode,
          sectionName,
          total: details.length,
          present,
          late,
          absent,
          rate: calculateAttendanceRate(present, late, details.length),
        };
      });
  }, [db.attendances, db.attendance_details, historySearch, historyStatus, historySchoolFilter, lookups]);

  const historyPagination = usePagination(filteredHistory, 10);
  const historySelection = useBulkSelection(historyPagination.paginatedItems, filteredHistory);

  const remarkButtonClass = (active: boolean, remark: AttendanceRemark) => {
    if (!active) {
      return 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50';
    }
    if (remark === 'Present') return 'border-emerald-700 bg-emerald-700 text-white';
    if (remark === 'Late') return 'border-amber-600 bg-amber-600 text-white';
    if (remark === 'Absent') return 'border-red-700 bg-red-700 text-white';
    return 'border-slate-700 bg-slate-700 text-white';
  };

  const openSessionFromHistory = (session: AttendanceSession) => {
    const cls = lookups.classMap.get(session.classCode);
    const hierarchy = lookups.getHierarchyForClass(cls);
    setSelectedSchoolCode(hierarchy.schoolCode);
    setSelectedSyCode(hierarchy.syCode);
    setSelectedSySectionId(hierarchy.sySectionId);
    setSelectedClassCode(session.classCode);
    setSelectedDate(session.date);
    setActiveSessionCode(session.attendanceCode);
    setSetupError('');
    setTab('rollcall');
    rollCallPagination.resetPage();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create an attendance session by selecting school, school year, section, and subject before taking roll call.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('rollcall')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'rollcall' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {activeSession ? 'Roll Call' : 'Create Attendance'}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Session History ({db.attendances.length})
          </button>
        </div>
      </div>

      {tab === 'rollcall' ? (
        !activeSession ? (
          /* Step 1: Dedicated Create Attendance Cascading Workflow */
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2">
                <CalendarPlus className="h-5 w-5 text-blue-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Create Attendance Session
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Complete steps 1 through 4 in order to create or open the session before starting roll call.
              </p>

              {/* Stepper Progress Line */}
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                {[
                  { num: '1', label: 'School', done: Boolean(selectedSchoolCode) },
                  { num: '2', label: 'School Year', done: Boolean(selectedSyCode) },
                  { num: '3', label: 'Section', done: selectedSySectionId !== '' },
                  { num: '4', label: 'Subject', done: Boolean(selectedClassCode) },
                  { num: '5', label: 'Roll Call', done: false },
                ].map((step, idx, arr) => (
                  <div key={step.num} className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        step.done ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-semibold tabular-nums ${
                          step.done
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                      >
                        {step.num}
                      </span>
                      {step.label}
                    </span>
                    {idx < arr.length - 1 && (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={handleCreateOrOpenAttendance} className="p-6 space-y-5">
              {setupError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {setupError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* 1. School */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    1. School
                  </label>
                  <select
                    value={selectedSchoolCode}
                    onChange={(e) => handleSchoolSelect(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">Select a school...</option>
                    {db.schools.map((s) => (
                      <option key={s.id} value={s.schoolCode}>
                        {s.schoolName} ({s.schoolCode})
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. School Year */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    2. School Year
                  </label>
                  <select
                    value={selectedSyCode}
                    disabled={!selectedSchoolCode || schoolYearsForSchool.length === 0}
                    onChange={(e) => handleSySelect(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">
                      {!selectedSchoolCode
                        ? 'Select a school first'
                        : schoolYearsForSchool.length === 0
                        ? 'No school years available for this school'
                        : 'Select a school year...'}
                    </option>
                    {schoolYearsForSchool.map((sy) => (
                      <option key={sy.id} value={sy.syCode}>
                        {sy.schoolYear} ({sy.status}) — {sy.syCode}
                      </option>
                    ))}
                  </select>
                  {selectedSchoolCode && schoolYearsForSchool.length === 0 && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Add a school year for this school on the School Year page first.
                    </p>
                  )}
                </div>

                {/* 3. Section */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    3. Section
                  </label>
                  <select
                    value={selectedSySectionId}
                    disabled={!selectedSyCode || sectionsForSy.length === 0}
                    onChange={(e) => handleSectionSelect(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">
                      {!selectedSyCode
                        ? 'Select a school year first'
                        : sectionsForSy.length === 0
                        ? 'No sections assigned to this school year'
                        : 'Select a section...'}
                    </option>
                    {sectionsForSy.map((sys) => {
                      const secName = lookups.sectionMap.get(sys.sectionCode) ?? sys.sectionCode;
                      const count = lookups.rosterCountBySySectionId.get(sys.id) ?? 0;
                      return (
                        <option key={sys.id} value={sys.id}>
                          {sys.grade_level} — {secName} ({count} student{count === 1 ? '' : 's'})
                        </option>
                      );
                    })}
                  </select>
                  {selectedSyCode && sectionsForSy.length === 0 && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Assign a section to this school year on the Section page first.
                    </p>
                  )}
                </div>

                {/* 4. Subject */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    4. Subject
                  </label>
                  <select
                    value={selectedClassCode}
                    disabled={selectedSySectionId === '' || classesForSection.length === 0}
                    onChange={(e) => handleSubjectClassSelect(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">
                      {selectedSySectionId === ''
                        ? 'Select a section first'
                        : classesForSection.length === 0
                        ? 'No scheduled subjects for this section'
                        : 'Select a subject...'}
                    </option>
                    {classesForSection.map((cls) => {
                      const sub = lookups.subjectMap.get(cls.subjectCode);
                      const teacherName = lookups.getTeacherNameForClass(cls);
                      return (
                        <option key={cls.id} value={cls.classCode}>
                          {sub?.subjectName ?? cls.subjectCode} — {cls.schedule} ({teacherName})
                        </option>
                      );
                    })}
                  </select>
                  {selectedSySectionId !== '' && classesForSection.length === 0 && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Schedule a subject class for this section on the Class page first.
                    </p>
                  )}
                </div>
              </div>

              {/* Attendance Date + Summary Preview */}
              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 md:grid-cols-12 md:items-end">
                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    Attendance Date
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div className="md:col-span-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                  {previewClass ? (
                    <div className="text-xs text-slate-600 space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        {lookups.subjectMap.get(previewClass.subjectCode)?.subjectName ?? previewClass.subjectCode}{' '}
                        <span className="font-mono font-normal text-slate-500">({previewClass.classCode})</span>
                      </p>
                      <p>
                        Teacher: <span className="text-slate-800">{lookups.getTeacherNameForClass(previewClass)}</span>
                        {' · '}
                        Schedule: <span className="text-slate-800">{previewClass.schedule}</span>
                        {' · '}
                        Enrolled: <span className="font-mono text-slate-800 tabular-nums">{previewEnrolledCount}</span>
                      </p>
                      {previewExistingSession ? (
                        <p className="text-blue-700 font-medium">
                          Existing session {previewExistingSession.attendanceCode} found ({previewExistingSession.status}).
                        </p>
                      ) : (
                        <p className="text-emerald-700 font-medium">
                          Ready to create a new attendance session for {formatDateShort(selectedDate)}.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Select a school, school year, section, and subject to preview class details and create the attendance session.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!selectedClassCode || !selectedDate}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    {previewExistingSession
                      ? 'Open Session & Roll Call'
                      : 'Create Attendance & Roll Call'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        ) : (
          /* Step 2: Active Roll Call Workspace */
          <div className="space-y-5">
            <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{activeSchoolName}</span>
                  <span>·</span>
                  <span>SY {activeSyLabel}</span>
                  <span>·</span>
                  <span>{activeSectionLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeSubjectName}
                  </h2>
                  <span className="font-mono text-xs text-slate-500">
                    {activeSession.classCode}
                  </span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                    {formatDateShort(activeSession.date)}
                  </span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="font-mono text-xs text-slate-600">
                    {activeSession.attendanceCode}
                  </span>
                  <StatusText status={activeSession.status} />
                  {hasUnsavedChanges && !isLocked && (
                    <span className="text-xs font-medium text-amber-700">
                      · Unsaved changes
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateAttendanceSessionStatus(
                      activeSession.id,
                      isLocked ? 'Open' : 'Locked'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {isLocked ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      Reopen
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Lock
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSessionCode(null);
                    setHasUnsavedChanges(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  New / Change Session
                </button>
              </div>
            </div>

            {draftRows.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="h-8 w-8" />}
                title="No enrolled students for this class"
                description="Enroll students into this class's section roster from the Section page before taking attendance."
              />
            ) : (
              <>
                {/* Live Roll Call KPI Bar + Bulk Actions */}
                <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm tabular-nums">
                    <span>
                      <span className="text-slate-500">Present:</span>{' '}
                      <strong className="font-mono text-emerald-700">{summary.present}</strong>
                    </span>
                    <span>
                      <span className="text-slate-500">Late:</span>{' '}
                      <strong className="font-mono text-amber-700">{summary.late}</strong>
                    </span>
                    <span>
                      <span className="text-slate-500">Absent:</span>{' '}
                      <strong className="font-mono text-red-700">{summary.absent}</strong>
                    </span>
                    <span>
                      <span className="text-slate-500">Excused:</span>{' '}
                      <strong className="font-mono text-slate-700">{summary.excused}</strong>
                    </span>
                    <span className="text-slate-500">
                      Rate:{' '}
                      <strong className="font-mono text-slate-900">{summary.rate}%</strong>
                    </span>
                  </div>

                  {!isLocked && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={markAllPresent}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark All Present
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSave('Open')}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        Save Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSave('Submitted')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save &amp; Submit
                      </button>
                    </div>
                  )}
                </div>

                {/* Roll Call Table */}
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="px-5 py-3">Student</th>
                          <th className="px-5 py-3">Attendance Remark</th>
                          <th className="px-4 py-3 text-center">Late</th>
                          <th className="px-4 py-3">Time Arrival</th>
                          <th className="px-5 py-3">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {rollCallPagination.paginatedItems.map((row) => (
                          <tr key={row.studentCode} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3 whitespace-nowrap">
                              <p className="font-medium text-slate-900">{row.completeName}</p>
                              <p className="font-mono text-xs text-slate-500">{row.studentCode}</p>
                            </td>
                            <td className="px-5 py-3 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {REMARKS.map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => updateRowRemark(row.studentCode, r)}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${remarkButtonClass(
                                      row.remark === r,
                                      r
                                    )}`}
                                  >
                                    {r}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={row.isLate}
                                disabled={isLocked || row.remark === 'Absent' || row.remark === 'Excused'}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateRowField(row.studentCode, 'isLate', checked);
                                  if (checked && row.remark === 'Present') {
                                    updateRowField(row.studentCode, 'remark', 'Late');
                                  }
                                }}
                                aria-label={`Mark ${row.completeName} as late`}
                                className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="text"
                                value={row.timeArrival}
                                disabled={isLocked || row.remark === 'Absent' || row.remark === 'Excused'}
                                onChange={(e) =>
                                  updateRowField(row.studentCode, 'timeArrival', e.target.value)
                                }
                                placeholder="08:00 AM"
                                className="w-28 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                              />
                            </td>
                            <td className="px-5 py-3">
                              <input
                                type="text"
                                value={row.note}
                                disabled={isLocked}
                                onChange={(e) =>
                                  updateRowField(row.studentCode, 'note', e.target.value)
                                }
                                placeholder="Optional note..."
                                className="w-full min-w-[160px] rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={rollCallPagination.page}
                    totalItems={rollCallPagination.totalItems}
                    pageSize={rollCallPagination.pageSize}
                    onPageChange={rollCallPagination.setPage}
                    onPageSizeChange={rollCallPagination.setPageSize}
                  />
                </div>
              </>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => {
                  setHistorySearch(e.target.value);
                  historyPagination.resetPage();
                }}
                placeholder="Search session code, class, or subject..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <select
              value={historySchoolFilter}
              onChange={(e) => {
                setHistorySchoolFilter(e.target.value);
                historyPagination.resetPage();
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">All Schools</option>
              {db.schools.map((s) => (
                <option key={s.id} value={s.schoolCode}>
                  {s.schoolName}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
              {['ALL', 'Open', 'Submitted', 'Locked'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setHistoryStatus(st);
                    historyPagination.resetPage();
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    historyStatus === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <BulkActionBar
              selectedCount={historySelection.selectedCount}
              totalFilteredCount={filteredHistory.length}
              onSelectAllFiltered={() => historySelection.selectIds(filteredHistory.map((s) => s.id))}
              onClear={historySelection.clearSelection}
              onDelete={() => setConfirmBulkDeleteSessions(true)}
              deleteLabel="Delete Sessions"
            />
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-10 px-4 py-3">
                        <SelectAllCheckbox
                          checked={historySelection.isAllSelected}
                          indeterminate={historySelection.isSomeSelected}
                          onChange={historySelection.toggleAll}
                          ariaLabel="Select all sessions on this page"
                        />
                      </th>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Attendance Code</th>
                      <th className="px-5 py-3">Subject / Section</th>
                      <th className="px-5 py-3 text-right">Present / Late / Absent</th>
                      <th className="px-5 py-3 text-right">Rate</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-400">
                          No attendance sessions found.
                        </td>
                      </tr>
                    ) : (
                      historyPagination.paginatedItems.map((s) => (
                        <tr
                          key={s.id}
                          className={`hover:bg-slate-50/70 ${historySelection.isSelected(s.id) ? 'bg-blue-50/40' : ''}`}
                        >
                          <td className="w-10 px-4 py-3.5">
                            <input
                              type="checkbox"
                              checked={historySelection.isSelected(s.id)}
                              onChange={() => historySelection.toggleOne(s.id)}
                              aria-label={`Select ${s.attendanceCode}`}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                            />
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                            {formatDateShort(s.date)}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                            {s.attendanceCode}
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900">{s.subjectName}</p>
                            <p className="text-xs text-slate-500">
                              {s.sectionName ? `${s.sectionName} · ` : ''}
                              <span className="font-mono">{s.classCode}</span>
                            </p>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                            <span className="text-emerald-700">{s.present}</span>
                            <span className="mx-1 text-slate-300">/</span>
                            <span className="text-amber-700">{s.late}</span>
                            <span className="mx-1 text-slate-300">/</span>
                            <span className="text-red-700">{s.absent}</span>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {s.total > 0 ? `${s.rate}%` : '—'}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <StatusText status={s.status} />
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openSessionFromHistory(s)}
                              className="mr-2 text-xs font-semibold text-blue-700 hover:text-blue-800"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteSession(s)}
                              className="inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              aria-label={`Delete ${s.attendanceCode}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={historyPagination.page}
                totalItems={historyPagination.totalItems}
                pageSize={historyPagination.pageSize}
                onPageChange={historyPagination.setPage}
                onPageSizeChange={historyPagination.setPageSize}
              />
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteSession)}
        title="Delete Attendance Session"
        message={`Delete session "${pendingDeleteSession?.attendanceCode}" and all associated student attendance details?`}
        confirmLabel="Delete Session"
        onCancel={() => setPendingDeleteSession(null)}
        onConfirm={() => {
          if (pendingDeleteSession) {
            deleteAttendanceSession(pendingDeleteSession.id);
          }
          setPendingDeleteSession(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDeleteSessions}
        title="Delete Selected Attendance Sessions"
        message={`Delete ${historySelection.selectedCount} selected attendance session(s) and all associated student details?`}
        confirmLabel={`Delete (${historySelection.selectedCount})`}
        onCancel={() => setConfirmBulkDeleteSessions(false)}
        onConfirm={() => {
          bulkDeleteAttendanceSessions(historySelection.getSelectedArray());
          historySelection.clearSelection();
          setConfirmBulkDeleteSessions(false);
        }}
      />
    </div>
  );
}
