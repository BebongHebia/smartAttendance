import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer, Search } from 'lucide-react';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import {
  calculateAttendanceRate,
  exportToCSV,
  formatDateShort,
} from '../utils/formatters';

type ReportTab = 'summary' | 'students' | 'daily' | 'watchlist';

export function ReportsPage() {
  const { db, notify } = useAppData();
  const [activeTab, setActiveTab] = useState<ReportTab>('summary');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [syFilter, setSyFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const lookups = useMemo(() => {
    const schoolMap = new Map(db.schools.map((s) => [s.schoolCode, s]));
    const subjectMap = new Map(db.subjects.map((s) => [s.subjectCode, s]));
    const classMap = new Map(db.classes.map((c) => [c.classCode, c]));
    const studentMap = new Map(db.students.map((s) => [s.studentCode, s]));
    const sySectionMap = new Map(db.school_year_sections.map((s) => [s.id, s]));
    const sectionMap = new Map(db.sections.map((s) => [s.sectionCode, s]));
    const syMap = new Map(db.school_years.map((s) => [s.syCode, s]));

    const sectionLabelByDetailsCode = new Map<string, string>();
    const syCodeByDetailsCode = new Map<string, string>();
    db.school_year_section_details.forEach((d) => {
      if (sectionLabelByDetailsCode.has(d.sySectionDetailsCode)) return;
      const sys = sySectionMap.get(d.sySectionId);
      const sec = sys ? sectionMap.get(sys.sectionCode) : undefined;
      const sy = sys ? syMap.get(sys.syCode) : undefined;
      if (sys) {
        sectionLabelByDetailsCode.set(
          d.sySectionDetailsCode,
          `${sys.grade_level} - ${sec?.section ?? sys.sectionCode}${sy ? ` (${sy.schoolYear})` : ''}`
        );
        syCodeByDetailsCode.set(d.sySectionDetailsCode, sys.syCode);
      }
    });

    return {
      schoolMap,
      subjectMap,
      classMap,
      studentMap,
      sectionLabelByDetailsCode,
      syCodeByDetailsCode,
    };
  }, [db]);

  const availableSchoolYears = useMemo(() => {
    if (schoolFilter === 'ALL') return db.school_years;
    return db.school_years.filter((sy) => sy.schoolCode === schoolFilter);
  }, [db.school_years, schoolFilter]);

  const availableClasses = useMemo(() => {
    return db.classes.filter((c) => {
      const sub = lookups.subjectMap.get(c.subjectCode);
      if (schoolFilter !== 'ALL' && sub?.schoolCode !== schoolFilter) return false;
      if (syFilter !== 'ALL' && lookups.syCodeByDetailsCode.get(c.sySectionDetailsCode) !== syFilter) return false;
      return true;
    });
  }, [db.classes, schoolFilter, syFilter, lookups.subjectMap, lookups.syCodeByDetailsCode]);

  const filteredDetails = useMemo(() => {
    const sessionMap = new Map(db.attendances.map((a) => [a.attendanceCode, a]));
    const q = search.trim().toLowerCase();

    return db.attendance_details
      .map((detail) => {
        const session = sessionMap.get(detail.attendanceCode);
        const cls = session ? lookups.classMap.get(session.classCode) : undefined;
        const subject = cls ? lookups.subjectMap.get(cls.subjectCode) : undefined;
        const student = lookups.studentMap.get(detail.studentCode);
        const school = subject ? lookups.schoolMap.get(subject.schoolCode) : undefined;
        const sectionLabel = cls
          ? lookups.sectionLabelByDetailsCode.get(cls.sySectionDetailsCode) ?? cls.sySectionDetailsCode
          : '—';
        const syCode = cls ? lookups.syCodeByDetailsCode.get(cls.sySectionDetailsCode) ?? '' : '';

        return {
          detail,
          session,
          cls,
          subject,
          student,
          school,
          sectionLabel,
          syCode,
        };
      })
      .filter((row) => {
        if (!row.session || !row.cls || !row.student) return false;
        if (schoolFilter !== 'ALL' && row.subject?.schoolCode !== schoolFilter) return false;
        if (syFilter !== 'ALL' && row.syCode !== syFilter) return false;
        if (classFilter !== 'ALL' && row.cls.classCode !== classFilter) return false;
        if (dateFrom && row.session.date < dateFrom) return false;
        if (dateTo && row.session.date > dateTo) return false;
        if (q) {
          const hay = [
            row.student.completeName,
            row.student.studentCode,
            row.cls.classCode,
            row.subject?.subjectName ?? '',
            row.sectionLabel,
            row.detail.remark,
            row.detail.note ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [db.attendance_details, db.attendances, lookups, schoolFilter, syFilter, classFilter, dateFrom, dateTo, search]);

  const classSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        classCode: string;
        subjectName: string;
        sectionLabel: string;
        sessions: Set<string>;
        present: number;
        late: number;
        absent: number;
        excused: number;
        total: number;
      }
    >();

    filteredDetails.forEach((row) => {
      const key = row.cls!.classCode;
      const entry = map.get(key) ?? {
        classCode: key,
        subjectName: row.subject?.subjectName ?? key,
        sectionLabel: row.sectionLabel,
        sessions: new Set<string>(),
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        total: 0,
      };
      entry.sessions.add(row.session!.attendanceCode);
      if (row.detail.remark === 'Present') entry.present++;
      else if (row.detail.remark === 'Late') entry.late++;
      else if (row.detail.remark === 'Absent') entry.absent++;
      else if (row.detail.remark === 'Excused') entry.excused++;
      entry.total++;
      map.set(key, entry);
    });

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        sessionCount: entry.sessions.size,
        rate: calculateAttendanceRate(entry.present, entry.late, entry.total),
      }))
      .sort((a, b) => a.classCode.localeCompare(b.classCode));
  }, [filteredDetails]);

  const studentSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        studentCode: string;
        completeName: string;
        schoolName: string;
        parentName: string;
        parentPhone: string;
        present: number;
        late: number;
        absent: number;
        excused: number;
        total: number;
      }
    >();

    filteredDetails.forEach((row) => {
      const key = row.student!.studentCode;
      const entry = map.get(key) ?? {
        studentCode: key,
        completeName: row.student!.completeName,
        schoolName: row.school?.schoolName ?? '—',
        parentName: row.student!.parentName,
        parentPhone: row.student!.parentPhone,
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        total: 0,
      };
      if (row.detail.remark === 'Present') entry.present++;
      else if (row.detail.remark === 'Late') entry.late++;
      else if (row.detail.remark === 'Absent') entry.absent++;
      else if (row.detail.remark === 'Excused') entry.excused++;
      entry.total++;
      map.set(key, entry);
    });

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        rate: calculateAttendanceRate(entry.present, entry.late, entry.total),
      }))
      .sort((a, b) => a.rate - b.rate || a.completeName.localeCompare(b.completeName));
  }, [filteredDetails]);

  const watchlistRows = useMemo(
    () =>
      studentSummary.filter(
        (s) => s.absent >= 1 || s.late >= 2 || (s.total > 0 && s.rate < 90)
      ),
    [studentSummary]
  );

  const sortedDailyLogs = useMemo(
    () =>
      [...filteredDetails].sort(
        (a, b) =>
          b.session!.date.localeCompare(a.session!.date) ||
          a.student!.completeName.localeCompare(b.student!.completeName)
      ),
    [filteredDetails]
  );

  const summaryPagination = usePagination(classSummary, 10);
  const studentsPagination = usePagination(studentSummary, 10);
  const watchlistPagination = usePagination(watchlistRows, 10);
  const dailyPagination = usePagination(sortedDailyLogs, 10);

  const resetAllPages = () => {
    summaryPagination.resetPage();
    studentsPagination.resetPage();
    watchlistPagination.resetPage();
    dailyPagination.resetPage();
  };

  const totals = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    filteredDetails.forEach((r) => {
      if (r.detail.remark === 'Present') present++;
      else if (r.detail.remark === 'Late') late++;
      else if (r.detail.remark === 'Absent') absent++;
      else if (r.detail.remark === 'Excused') excused++;
    });
    const total = filteredDetails.length;
    return {
      present,
      late,
      absent,
      excused,
      total,
      rate: calculateAttendanceRate(present, late, total),
    };
  }, [filteredDetails]);

  const handleExportCSV = () => {
    if (activeTab === 'summary') {
      exportToCSV(
        'attendance-class-summary.csv',
        ['Class Code', 'Subject', 'Section', 'Sessions', 'Present', 'Late', 'Absent', 'Excused', 'Total', 'Attendance Rate %'],
        classSummary.map((r) => [
          r.classCode,
          r.subjectName,
          r.sectionLabel,
          r.sessionCount,
          r.present,
          r.late,
          r.absent,
          r.excused,
          r.total,
          r.rate,
        ])
      );
    } else if (activeTab === 'students' || activeTab === 'watchlist') {
      const source = activeTab === 'students' ? studentSummary : watchlistRows;
      exportToCSV(
        activeTab === 'students' ? 'attendance-student-ledger.csv' : 'attendance-watchlist.csv',
        ['Student Code', 'Student Name', 'School', 'Present', 'Late', 'Absent', 'Excused', 'Total', 'Rate %', 'Parent Name', 'Parent Phone'],
        source.map((r) => [
          r.studentCode,
          r.completeName,
          r.schoolName,
          r.present,
          r.late,
          r.absent,
          r.excused,
          r.total,
          r.rate,
          r.parentName,
          r.parentPhone,
        ])
      );
    } else {
      exportToCSV(
        'attendance-daily-log.csv',
        ['Date', 'Attendance Code', 'Class Code', 'Subject', 'Student Code', 'Student Name', 'Remark', 'Is Late', 'Time Arrival', 'Note'],
        sortedDailyLogs.map((r) => [
          r.session!.date,
          r.session!.attendanceCode,
          r.cls!.classCode,
          r.subject?.subjectName ?? '',
          r.student!.studentCode,
          r.student!.completeName,
          r.detail.remark,
          r.detail.isLate ? 'Yes' : 'No',
          r.detail.timeArrival,
          r.detail.note ?? '',
        ])
      );
    }
    notify('success', 'CSV report downloaded');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Reports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Generate attendance summaries, student ledgers, and exportable records.
          </p>
        </div>

        <div className="no-print flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Cascading Filters Bar: School -> School Year -> Class */}
      <div className="no-print grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetAllPages();
            }}
            placeholder="Search student or class..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <select
          value={schoolFilter}
          onChange={(e) => {
            setSchoolFilter(e.target.value);
            setSyFilter('ALL');
            setClassFilter('ALL');
            resetAllPages();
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
        <select
          value={syFilter}
          onChange={(e) => {
            setSyFilter(e.target.value);
            setClassFilter('ALL');
            resetAllPages();
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">All School Years</option>
          {availableSchoolYears.map((sy) => (
            <option key={sy.id} value={sy.syCode}>
              {sy.schoolYear} ({sy.status})
            </option>
          ))}
        </select>
        <select
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            resetAllPages();
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">All Classes</option>
          {availableClasses.map((c) => (
            <option key={c.id} value={c.classCode}>
              {c.classCode} — {lookups.subjectMap.get(c.subjectCode)?.subjectName ?? c.subjectCode}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              resetAllPages();
            }}
            aria-label="Date from"
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              resetAllPages();
            }}
            aria-label="Date to"
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Filtered Summary Strip */}
      <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-5">
        <div className="px-4 py-3.5">
          <p className="text-xs text-slate-500">Total Entries</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">{totals.total}</p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs text-slate-500">Present</p>
          <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">{totals.present}</p>
        </div>
        <div className="px-4 py-3.5 border-t border-slate-200 sm:border-t-0">
          <p className="text-xs text-slate-500">Late</p>
          <p className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums">{totals.late}</p>
        </div>
        <div className="px-4 py-3.5 border-t border-slate-200 sm:border-t-0">
          <p className="text-xs text-slate-500">Absent / Excused</p>
          <p className="mt-1 font-mono text-lg font-semibold text-red-700 tabular-nums">
            {totals.absent} <span className="text-slate-400 font-normal">/ {totals.excused}</span>
          </p>
        </div>
        <div className="col-span-2 px-4 py-3.5 border-t border-slate-200 sm:col-span-1 sm:border-t-0">
          <p className="text-xs text-slate-500">Overall Rate</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {totals.total > 0 ? `${totals.rate}%` : '—'}
          </p>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="no-print flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {(
          [
            { id: 'summary', label: 'Class Summary' },
            { id: 'students', label: 'Student Ledger' },
            { id: 'daily', label: 'Daily Detail Log' },
            { id: 'watchlist', label: `Watchlist (${watchlistRows.length})` },
          ] as { id: ReportTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {classSummary.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900">
                Attendance Rate by Class (%)
              </h2>
              <div className="mt-4 h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={classSummary} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="classCode"
                      tick={{ fontSize: 12, fill: '#64748b' }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 12, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value) => [`${String(value)}%`, 'Attendance Rate']}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="rate" fill="#1d4ed8" radius={[4, 4, 0, 0]} maxBarSize={56} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Class</th>
                    <th className="px-5 py-3">Section</th>
                    <th className="px-5 py-3 text-right">Sessions</th>
                    <th className="px-5 py-3 text-right">Present</th>
                    <th className="px-5 py-3 text-right">Late</th>
                    <th className="px-5 py-3 text-right">Absent</th>
                    <th className="px-5 py-3 text-right">Excused</th>
                    <th className="px-5 py-3 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classSummary.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-400">
                        No attendance records match the current filters.
                      </td>
                    </tr>
                  ) : (
                    summaryPagination.paginatedItems.map((r) => (
                      <tr key={r.classCode} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{r.subjectName}</p>
                          <p className="font-mono text-xs text-slate-500">{r.classCode}</p>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">{r.sectionLabel}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">{r.sessionCount}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">{r.present}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-amber-700 tabular-nums">{r.late}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-red-700 tabular-nums">{r.absent}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">{r.excused}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {r.rate}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={summaryPagination.page}
              totalItems={summaryPagination.totalItems}
              pageSize={summaryPagination.pageSize}
              onPageChange={summaryPagination.setPage}
              onPageSizeChange={summaryPagination.setPageSize}
            />
          </div>
        </div>
      )}

      {(activeTab === 'students' || activeTab === 'watchlist') && (() => {
        const pager = activeTab === 'students' ? studentsPagination : watchlistPagination;
        return (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Student</th>
                    <th className="px-5 py-3">School</th>
                    <th className="px-5 py-3 text-right">Present</th>
                    <th className="px-5 py-3 text-right">Late</th>
                    <th className="px-5 py-3 text-right">Absent</th>
                    <th className="px-5 py-3 text-right">Excused</th>
                    <th className="px-5 py-3 text-right">Rate</th>
                    <th className="px-5 py-3">Parent Contact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pager.totalItems === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-400">
                        {activeTab === 'watchlist'
                          ? 'No students are currently flagged under the watchlist criteria.'
                          : 'No student records match the current filters.'}
                      </td>
                    </tr>
                  ) : (
                    pager.paginatedItems.map((r) => (
                      <tr key={r.studentCode} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{r.completeName}</p>
                          <p className="font-mono text-xs text-slate-500">{r.studentCode}</p>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">{r.schoolName}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">{r.present}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-amber-700 tabular-nums">{r.late}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-red-700 tabular-nums">{r.absent}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">{r.excused}</td>
                        <td
                          className={`px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                            r.rate < 85 ? 'text-red-700' : r.rate < 95 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {r.rate}%
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          <p>{r.parentName}</p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">{r.parentPhone}</p>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={pager.page}
              totalItems={pager.totalItems}
              pageSize={pager.pageSize}
              onPageChange={pager.setPage}
              onPageSizeChange={pager.setPageSize}
            />
          </div>
        );
      })()}

      {activeTab === 'daily' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Session / Class</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Remark</th>
                  <th className="px-5 py-3">Arrival</th>
                  <th className="px-5 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedDailyLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-400">
                      No daily attendance details match the current filters.
                    </td>
                  </tr>
                ) : (
                  dailyPagination.paginatedItems.map((row) => (
                    <tr key={row.detail.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateShort(row.session!.date)}
                      </td>
                      <td className="px-5 py-3">
                        <p className="text-xs font-medium text-slate-900">
                          {row.subject?.subjectName ?? row.cls!.classCode}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {row.session!.attendanceCode} · {row.cls!.classCode}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <p className="text-xs font-medium text-slate-900">{row.student!.completeName}</p>
                        <p className="font-mono text-[11px] text-slate-500">{row.student!.studentCode}</p>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <StatusText status={row.detail.remark} />
                        {row.detail.isLate && (
                          <span className="ml-1.5 text-[11px] text-amber-700">· Late</span>
                        )}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {row.detail.timeArrival || '—'}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {row.detail.note || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={dailyPagination.page}
            totalItems={dailyPagination.totalItems}
            pageSize={dailyPagination.pageSize}
            onPageChange={dailyPagination.setPage}
            onPageSizeChange={dailyPagination.setPageSize}
          />
        </div>
      )}
    </div>
  );
}
