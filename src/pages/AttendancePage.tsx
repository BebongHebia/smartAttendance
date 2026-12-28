import { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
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
import { AttendanceRemark, AttendanceSession } from '../types/schema';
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
  } = useAppData();

  const [tab, setTab] = useState<'rollcall' | 'history'>('rollcall');
  const [schoolFilter, setSchoolFilter] = useState<string>('ALL');
  const [selectedClassCode, setSelectedClassCode] = useState<string>(
    () => selectedClassForAttendance ?? db.classes[0]?.classCode ?? ''
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [activeSessionCode, setActiveSessionCode] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('ALL');
  const [historySchoolFilter, setHistorySchoolFilter] = useState('ALL');
  const [pendingDeleteSession, setPendingDeleteSession] = useState<AttendanceSession | null>(null);
  const [confirmBulkDeleteSessions, setConfirmBulkDeleteSessions] = useState(false);

  const lookups = useMemo(() => {
    const classMap = new Map(db.classes.map((c) => [c.classCode, c]));
    const subjectMap = new Map(db.subjects.map((s) => [s.subjectCode, s]));
    const studentMap = new Map(db.students.map((s) => [s.studentCode, s]));
    const sySectionMap = new Map(db.school_year_sections.map((s) => [s.id, s]));
    const sectionMap = new Map(db.sections.map((s) => [s.sectionCode, s.section]));
    return { classMap, subjectMap, studentMap, sySectionMap, sectionMap };
  }, [db]);

  const availableClasses = useMemo(() => {
    if (schoolFilter === 'ALL') return db.classes;
    return db.classes.filter((cls) => {
      const sub = lookups.subjectMap.get(cls.subjectCode);
      return sub?.schoolCode === schoolFilter;
    });
  }, [db.classes, schoolFilter, lookups.subjectMap]);

  useEffect(() => {
    if (selectedClassForAttendance) {
      const cls = lookups.classMap.get(selectedClassForAttendance);
      const sub = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
      if (sub) setSchoolFilter(sub.schoolCode);
      setSelectedClassCode(selectedClassForAttendance);
      setTab('rollcall');
      const latest = db.attendances
        .filter((a) => a.classCode === selectedClassForAttendance)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (latest) setSelectedDate(latest.date);
      clearSelectedClassForAttendance();
    }
  }, [selectedClassForAttendance, db.attendances, lookups.classMap, lookups.subjectMap, clearSelectedClassForAttendance]);

  const handleSchoolFilterChange = (nextSchool: string) => {
    setSchoolFilter(nextSchool);
    const nextClasses =
      nextSchool === 'ALL'
        ? db.classes
        : db.classes.filter((c) => lookups.subjectMap.get(c.subjectCode)?.schoolCode === nextSchool);
    if (!nextClasses.some((c) => c.classCode === selectedClassCode)) {
      setSelectedClassCode(nextClasses[0]?.classCode ?? '');
    }
  };

  const selectedClass = lookups.classMap.get(selectedClassCode) ?? null;

  const existingSession = useMemo(
    () =>
      db.attendances.find(
        (a) => a.classCode === selectedClassCode && a.date === selectedDate
      ) ?? null,
    [db.attendances, selectedClassCode, selectedDate]
  );

  useEffect(() => {
    if (!selectedClass) {
      setDraftRows([]);
      setActiveSessionCode(null);
      setHasUnsavedChanges(false);
      return;
    }

    const rosterDetails = db.school_year_section_details.filter(
      (d) => d.sySectionDetailsCode === selectedClass.sySectionDetailsCode
    );
    const savedByStudent = new Map(
      existingSession
        ? db.attendance_details
            .filter((d) => d.attendanceCode === existingSession.attendanceCode)
            .map((d) => [d.studentCode, d])
        : []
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
    setActiveSessionCode(existingSession?.attendanceCode ?? null);
    setHasUnsavedChanges(false);
  }, [selectedClass, existingSession, db.school_year_section_details, db.attendance_details, lookups.studentMap]);

  const rollCallPagination = usePagination(draftRows, 10);

  const isLocked = existingSession?.status === 'Locked';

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
    if (!selectedClassCode || !selectedDate) return;
    const res = createOrOpenAttendanceSession(selectedClassCode, selectedDate, nextStatus);
    if (!res.ok || !res.session) return;

    saveAttendanceDetailsBatch(
      res.session.attendanceCode,
      draftRows.map((r) => ({
        studentCode: r.studentCode,
        remark: r.remark,
        isLate: r.isLate,
        timeArrival: r.timeArrival.trim(),
        note: r.note.trim(),
      })),
      nextStatus
    );
    setActiveSessionCode(res.session.attendanceCode);
    setHasUnsavedChanges(false);
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return [...db.attendances]
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .filter((a) => {
        if (historyStatus !== 'ALL' && a.status !== historyStatus) return false;
        const cls = lookups.classMap.get(a.classCode);
        const sub = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
        if (historySchoolFilter !== 'ALL' && sub?.schoolCode !== historySchoolFilter) return false;
        if (!q) return true;
        return [a.attendanceCode, a.classCode, sub?.subjectName ?? '', a.date]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .map((a) => {
        const cls = lookups.classMap.get(a.classCode);
        const sub = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
        const details = db.attendance_details.filter((d) => d.attendanceCode === a.attendanceCode);
        const present = details.filter((d) => d.remark === 'Present').length;
        const late = details.filter((d) => d.remark === 'Late').length;
        const absent = details.filter((d) => d.remark === 'Absent').length;
        return {
          ...a,
          subjectName: sub?.subjectName ?? a.classCode,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Record daily class roll call, track tardiness and arrival times, and manage session history.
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
            Roll Call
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
        <div className="space-y-5">
          {/* Cascading Session Picker Bar: School -> Class + Date */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-12 md:items-end">
            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700">
                School
              </label>
              <select
                value={schoolFilter}
                onChange={(e) => handleSchoolFilterChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">All Schools</option>
                {db.schools.map((s) => (
                  <option key={s.id} value={s.schoolCode}>
                    {s.schoolName}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-slate-700">
                Class
              </label>
              <select
                value={selectedClassCode}
                disabled={availableClasses.length === 0}
                onChange={(e) => {
                  setSelectedClassCode(e.target.value);
                  rollCallPagination.resetPage();
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
              >
                {availableClasses.length === 0 ? (
                  <option value="">No classes for this school</option>
                ) : (
                  availableClasses.map((cls) => {
                    const sub = lookups.subjectMap.get(cls.subjectCode);
                    return (
                      <option key={cls.id} value={cls.classCode}>
                        {cls.classCode} — {sub?.subjectName ?? cls.subjectCode} ({cls.schedule})
                      </option>
                    );
                  })
                )}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Session Date
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3 text-xs">
              <div className="text-left md:text-right">
                <p className="font-mono text-slate-600">
                  {activeSessionCode ?? 'New session'}
                </p>
                <div className="mt-0.5">
                  {existingSession ? (
                    <StatusText status={existingSession.status} />
                  ) : (
                    <span className="text-slate-400">Unsaved</span>
                  )}
                  {hasUnsavedChanges && !isLocked && (
                    <span className="ml-1.5 text-amber-700">· Unsaved changes</span>
                  )}
                </div>
              </div>
              {existingSession && (
                <button
                  type="button"
                  onClick={() =>
                    updateAttendanceSessionStatus(
                      existingSession.id,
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
              )}
            </div>
          </div>

          {!selectedClass || draftRows.length === 0 ? (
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
                      <th className="px-5 py-3">Class / Subject</th>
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
                            <p className="font-mono text-xs text-slate-500">{s.classCode}</p>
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
                              onClick={() => {
                                const cls = lookups.classMap.get(s.classCode);
                                const sub = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
                                if (sub) setSchoolFilter(sub.schoolCode);
                                setSelectedClassCode(s.classCode);
                                setSelectedDate(s.date);
                                setTab('rollcall');
                              }}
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
