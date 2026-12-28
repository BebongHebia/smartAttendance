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
import { ArrowRight } from 'lucide-react';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import {
  calculateAttendanceRate,
  formatDateCompact,
  formatDateShort,
} from '../utils/formatters';

export function DashboardPage() {
  const { db, setActivePage, openAttendanceForClass } = useAppData();
  const [schoolFilter, setSchoolFilter] = useState<string>('ALL');

  const scoped = useMemo(() => {
    const schools =
      schoolFilter === 'ALL'
        ? db.schools
        : db.schools.filter((s) => s.schoolCode === schoolFilter);
    const schoolCodes = new Set(schools.map((s) => s.schoolCode));

    const students = db.students.filter((st) => schoolCodes.has(st.schoolCode));
    const subjects = db.subjects.filter((sub) => schoolCodes.has(sub.schoolCode));
    const subjectMap = new Map(db.subjects.map((sub) => [sub.subjectCode, sub]));
    const classes = db.classes.filter((c) => {
      const sub = subjectMap.get(c.subjectCode);
      return sub ? schoolCodes.has(sub.schoolCode) : false;
    });
    const classCodes = new Set(classes.map((c) => c.classCode));
    const sessions = db.attendances.filter((a) => classCodes.has(a.classCode));
    const sessionCodes = new Set(sessions.map((a) => a.attendanceCode));
    const details = db.attendance_details.filter((d) => sessionCodes.has(d.attendanceCode));

    return { schools, students, subjects, classes, sessions, details };
  }, [db, schoolFilter]);

  const counts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    scoped.details.forEach((d) => {
      if (d.remark === 'Present') present++;
      else if (d.remark === 'Late') late++;
      else if (d.remark === 'Absent') absent++;
      else if (d.remark === 'Excused') excused++;
    });
    const total = present + late + absent + excused;
    const rate = calculateAttendanceRate(present, late, total);
    return { present, late, absent, excused, total, rate };
  }, [scoped.details]);

  const trendData = useMemo(() => {
    const sessionDateMap = new Map(
      scoped.sessions.map((s) => [s.attendanceCode, s.date])
    );
    const byDate = new Map<
      string,
      { date: string; label: string; Present: number; Late: number; Absent: number; Excused: number }
    >();

    scoped.details.forEach((d) => {
      const date = sessionDateMap.get(d.attendanceCode);
      if (!date) return;
      const entry = byDate.get(date) ?? {
        date,
        label: formatDateCompact(date),
        Present: 0,
        Late: 0,
        Absent: 0,
        Excused: 0,
      };
      entry[d.remark] += 1;
      byDate.set(date, entry);
    });

    return Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-8);
  }, [scoped.sessions, scoped.details]);

  const recentSessions = useMemo(() => {
    const classMap = new Map(db.classes.map((c) => [c.classCode, c]));
    const subjectMap = new Map(db.subjects.map((s) => [s.subjectCode, s]));
    const detailsByAtt = new Map<string, typeof db.attendance_details>();
    scoped.details.forEach((d) => {
      const arr = detailsByAtt.get(d.attendanceCode) ?? [];
      arr.push(d);
      detailsByAtt.set(d.attendanceCode, arr);
    });

    return [...scoped.sessions]
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .map((s) => {
        const cls = classMap.get(s.classCode);
        const sub = cls ? subjectMap.get(cls.subjectCode) : undefined;
        const rows = detailsByAtt.get(s.attendanceCode) ?? [];
        const presentOrLate = rows.filter(
          (r) => r.remark === 'Present' || r.remark === 'Late'
        ).length;
        return {
          ...s,
          subjectName: sub?.subjectName ?? s.classCode,
          presentOrLate,
          total: rows.length,
        };
      });
  }, [db.classes, db.subjects, scoped.sessions, scoped.details]);

  const recentPagination = usePagination(recentSessions, 5);

  const watchlist = useMemo(() => {
    const studentMap = new Map(db.students.map((st) => [st.studentCode, st]));
    const stats = new Map<
      string,
      { studentCode: string; absent: number; late: number; total: number }
    >();

    scoped.details.forEach((d) => {
      const row = stats.get(d.studentCode) ?? {
        studentCode: d.studentCode,
        absent: 0,
        late: 0,
        total: 0,
      };
      row.total += 1;
      if (d.remark === 'Absent') row.absent += 1;
      if (d.remark === 'Late' || d.isLate) row.late += 1;
      stats.set(d.studentCode, row);
    });

    return Array.from(stats.values())
      .filter((r) => r.absent > 0 || r.late >= 2)
      .sort((a, b) => b.absent * 2 + b.late - (a.absent * 2 + a.late))
      .slice(0, 5)
      .map((r) => ({
        ...r,
        student: studentMap.get(r.studentCode),
      }))
      .filter((r) => Boolean(r.student));
  }, [db.students, scoped.details]);

  const activeSchools = scoped.schools.filter((s) => s.status === 'Active').length;
  const activeStudents = scoped.students.filter((s) => s.status === 'Active').length;
  const openSessionsCount = scoped.sessions.filter((s) => s.status === 'Open').length;

  const breakdownRows = [
    { label: 'Present', count: counts.present, color: 'bg-emerald-600' },
    { label: 'Late', count: counts.late, color: 'bg-amber-500' },
    { label: 'Absent', count: counts.absent, color: 'bg-red-600' },
    { label: 'Excused', count: counts.excused, color: 'bg-slate-400' },
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Scope Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Academic records and attendance overview across{' '}
            {schoolFilter === 'ALL' ? 'all campuses' : 'selected campus'}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="dash-school-filter" className="sr-only">
            Filter by school
          </label>
          <select
            id="dash-school-filter"
            value={schoolFilter}
            onChange={(e) => {
              setSchoolFilter(e.target.value);
              recentPagination.resetPage();
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="ALL">All Schools ({db.schools.length})</option>
            {db.schools.map((s) => (
              <option key={s.id} value={s.schoolCode}>
                {s.schoolName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Active Schools</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {activeSchools}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {scoped.schools.length} total registered
          </p>
        </div>

        <div className="p-5 sm:border-l sm:border-slate-200 lg:border-l-0">
          <p className="text-xs font-medium text-slate-500">Active Students</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {activeStudents}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {scoped.students.length} total profiles
          </p>
        </div>

        <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
          <p className="text-xs font-medium text-slate-500">Scheduled Classes</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {scoped.classes.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {scoped.subjects.length} subjects · {openSessionsCount} open session{openSessionsCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="p-5 sm:border-l sm:border-t sm:border-slate-200 lg:border-l-0 lg:border-t-0">
          <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {counts.total > 0 ? `${counts.rate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {counts.total} recorded check-ins
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Daily Attendance Trend
              </h2>
              <p className="text-xs text-slate-500">
                Student check-in remarks across recent class sessions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
                Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
                Late
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-600" aria-hidden="true" />
                Absent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" aria-hidden="true" />
                Excused
              </span>
            </div>
          </div>

          <div className="mt-5 h-[280px] w-full">
            {trendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No attendance sessions recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Present" stackId="a" fill="#16a34a" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Late" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="Excused" stackId="a" fill="#94a3b8" />
                  <Bar dataKey="Absent" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
          <h2 className="text-base font-semibold text-slate-900">
            Remark Breakdown
          </h2>
          <p className="text-xs text-slate-500">
            Share of total recorded attendance entries.
          </p>

          <div className="mt-6 flex-1 space-y-5">
            {breakdownRows.map((row) => {
              const pct =
                counts.total > 0 ? Math.round((row.count / counts.total) * 1000) / 10 : 0;
              return (
                <div key={row.label}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">
                      {row.count} · {pct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${Math.min(pct, 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500 tabular-nums">
              {scoped.sessions.length} session{scoped.sessions.length === 1 ? '' : 's'} logged
            </span>
            <button
              type="button"
              onClick={() => setActivePage('reports')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              View Reports
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Tables Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Attendance Sessions
              </h2>
              <p className="text-xs text-slate-500">
                Latest recorded class sessions across selected campuses.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('attendance')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              Open Module
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-5 py-2.5">Class / Subject</th>
                  <th className="px-5 py-2.5 text-right">Attended</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recentSessions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">
                      No sessions found.
                    </td>
                  </tr>
                ) : (
                  recentPagination.paginatedItems.map((session) => (
                    <tr key={session.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateShort(session.date)}
                      </td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{session.subjectName}</p>
                        <p className="font-mono text-xs text-slate-500">{session.classCode}</p>
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {session.presentOrLate}/{session.total}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <StatusText status={session.status} />
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openAttendanceForClass(session.classCode)}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-800"
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={recentPagination.page}
            totalItems={recentPagination.totalItems}
            pageSize={recentPagination.pageSize}
            onPageChange={recentPagination.setPage}
            compact
          />
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Attendance Watchlist
              </h2>
              <p className="text-xs text-slate-500">
                Students with absences or repeated tardiness.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('students')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              All Students
            </button>
          </div>

          <div className="divide-y divide-slate-200">
            {watchlist.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-400">
                No students flagged for absences or tardiness.
              </p>
            ) : (
              watchlist.map(({ student, absent, late, total }) => (
                <div
                  key={student!.studentCode}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {student!.completeName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      Parent: {student!.parentName} · {student!.parentPhone}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-xs font-semibold text-red-700">
                      {absent} absent · {late} late
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {total} sessions
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
