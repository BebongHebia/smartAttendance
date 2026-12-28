import React, { useMemo, useState } from 'react';
import { BookOpenCheck, Pencil, Plus, Search, Trash2, UserCog } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import {
  RecordStatus,
  SubjectTeach,
  Subscription,
  Teacher,
} from '../types/schema';
import {
  formatDateShort,
  generateCode,
  getNextId,
  getSubscriptionStatus,
} from '../utils/formatters';

type ActiveTab = 'teachers' | 'assignments';

function getLatestSubscriptionForTeacher(
  subscriptions: Subscription[],
  teacherCode: string
): Subscription | null {
  const matches = subscriptions.filter((s) => s.teacherCode === teacherCode);
  if (matches.length === 0) return null;
  return matches.reduce((best, curr) =>
    curr.dateExpired > best.dateExpired ? curr : best
  );
}

export function TeachersPage() {
  const {
    db,
    addTeacher,
    updateTeacher,
    deleteTeacher,
    bulkDeleteTeachers,
    addSubjectTeach,
    updateSubjectTeach,
    deleteSubjectTeach,
    bulkDeleteSubjectTeaches,
    notify,
  } = useAppData();

  const [activeTab, setActiveTab] = useState<ActiveTab>('teachers');

  // Shared lookups
  const lookups = useMemo(() => {
    const schoolMap = new Map(db.schools.map((s) => [s.schoolCode, s.schoolName]));
    const teacherMap = new Map(db.teachers.map((t) => [t.teacherCode, t]));
    const subjectMap = new Map(db.subjects.map((s) => [s.subjectCode, s]));
    return { schoolMap, teacherMap, subjectMap };
  }, [db.schools, db.teachers, db.subjects]);

  // Tab 1: Teachers state
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherSchoolFilter, setTeacherSchoolFilter] = useState('ALL');
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<'ALL' | RecordStatus>('ALL');
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [pendingDeleteTeacher, setPendingDeleteTeacher] = useState<Teacher | null>(null);

  const [teacherCode, setTeacherCode] = useState('');
  const [teacherSchoolCode, setTeacherSchoolCode] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherStatus, setTeacherStatus] = useState<RecordStatus>('Active');
  const [teacherError, setTeacherError] = useState('');

  // Tab 2: Subject Assignments (subject_teaches) state
  const [assignSearch, setAssignSearch] = useState('');
  const [assignSchoolFilter, setAssignSchoolFilter] = useState('ALL');
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingAssign, setEditingAssign] = useState<SubjectTeach | null>(null);
  const [pendingDeleteAssign, setPendingDeleteAssign] = useState<SubjectTeach | null>(null);

  const [subjectTeachesCode, setSubjectTeachesCode] = useState('');
  const [assignSchoolCode, setAssignSchoolCode] = useState('');
  const [assignTeacherCode, setAssignTeacherCode] = useState('');
  const [assignSubjectCode, setAssignSubjectCode] = useState('');
  const [assignError, setAssignError] = useState('');

  const [confirmBulkDeleteTeachers, setConfirmBulkDeleteTeachers] = useState(false);
  const [confirmBulkDeleteAssign, setConfirmBulkDeleteAssign] = useState(false);

  // Filtered Teachers
  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return db.teachers.filter((t) => {
      if (teacherSchoolFilter !== 'ALL' && t.schoolCode !== teacherSchoolFilter) return false;
      if (teacherStatusFilter !== 'ALL' && t.status !== teacherStatusFilter) return false;
      if (!q) return true;
      const schoolName = lookups.schoolMap.get(t.schoolCode) ?? '';
      return [t.teacherCode, t.teacherName, schoolName].join(' ').toLowerCase().includes(q);
    });
  }, [db.teachers, teacherSearch, teacherSchoolFilter, teacherStatusFilter, lookups.schoolMap]);

  const teacherPagination = usePagination(filteredTeachers, 10);
  const teacherSelection = useBulkSelection(teacherPagination.paginatedItems, filteredTeachers);

  // Filtered Subject Assignments
  const filteredAssignments = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return db.subject_teaches.filter((st) => {
      if (assignSchoolFilter !== 'ALL' && st.schoolCode !== assignSchoolFilter) return false;
      if (!q) return true;
      const schoolName = lookups.schoolMap.get(st.schoolCode) ?? '';
      const teacherNameVal = lookups.teacherMap.get(st.teacherCode)?.teacherName ?? '';
      const subjectNameVal = lookups.subjectMap.get(st.subjectCode)?.subjectName ?? '';
      return [st.subjectTeachesCode, schoolName, teacherNameVal, subjectNameVal, st.teacherCode, st.subjectCode]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [db.subject_teaches, assignSearch, assignSchoolFilter, lookups]);

  const assignPagination = usePagination(filteredAssignments, 10);
  const assignSelection = useBulkSelection(assignPagination.paginatedItems, filteredAssignments);

  // Cascading dropdown options for Subject Assignment modal (School -> Teacher + Subject)
  const modalTeachers = useMemo(() => {
    if (!assignSchoolCode) return [];
    return db.teachers
      .filter((t) => t.schoolCode === assignSchoolCode)
      .sort((a, b) => (a.status === 'Active' ? -1 : b.status === 'Active' ? 1 : a.teacherName.localeCompare(b.teacherName)));
  }, [db.teachers, assignSchoolCode]);

  const modalSubjects = useMemo(() => {
    if (!assignSchoolCode) return [];
    return db.subjects
      .filter((s) => s.schoolCode === assignSchoolCode)
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
  }, [db.subjects, assignSchoolCode]);

  // Teacher modal handlers
  const openCreateTeacher = () => {
    setEditingTeacher(null);
    setTeacherCode(generateCode('TCH', getNextId(db.teachers)));
    setTeacherSchoolCode(db.schools.find((s) => s.status === 'Active')?.schoolCode ?? db.schools[0]?.schoolCode ?? '');
    setTeacherName('');
    setTeacherStatus('Active');
    setTeacherError('');
    setTeacherModalOpen(true);
  };

  const openEditTeacher = (t: Teacher) => {
    setEditingTeacher(t);
    setTeacherCode(t.teacherCode);
    setTeacherSchoolCode(t.schoolCode);
    setTeacherName(t.teacherName);
    setTeacherStatus(t.status);
    setTeacherError('');
    setTeacherModalOpen(true);
  };

  const handleTeacherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherCode.trim() || !teacherSchoolCode || !teacherName.trim()) {
      setTeacherError('Teacher code, school, and full name are required.');
      return;
    }
    const payload = {
      teacherCode: teacherCode.trim(),
      schoolCode: teacherSchoolCode,
      teacherName: teacherName.trim(),
      status: teacherStatus,
    };
    const res = editingTeacher
      ? updateTeacher(editingTeacher.id, payload)
      : addTeacher(payload);
    if (!res.ok) {
      setTeacherError(res.error ?? 'Could not save teacher.');
      return;
    }
    setTeacherModalOpen(false);
  };

  // Assignment modal handlers
  const handleAssignSchoolChange = (nextSchool: string) => {
    setAssignSchoolCode(nextSchool);
    const firstTeacher =
      db.teachers.find((t) => t.schoolCode === nextSchool && t.status === 'Active') ??
      db.teachers.find((t) => t.schoolCode === nextSchool);
    setAssignTeacherCode(firstTeacher?.teacherCode ?? '');
    const firstSubject = db.subjects.find((s) => s.schoolCode === nextSchool);
    setAssignSubjectCode(firstSubject?.subjectCode ?? '');
    setAssignError('');
  };

  const openCreateAssign = () => {
    setEditingAssign(null);
    setSubjectTeachesCode(generateCode('STCH', getNextId(db.subject_teaches)));
    setAssignSchoolCode('');
    setAssignTeacherCode('');
    setAssignSubjectCode('');
    setAssignError('');
    setAssignModalOpen(true);
  };

  const openEditAssign = (st: SubjectTeach) => {
    setEditingAssign(st);
    setSubjectTeachesCode(st.subjectTeachesCode);
    setAssignSchoolCode(st.schoolCode);
    setAssignTeacherCode(st.teacherCode);
    setAssignSubjectCode(st.subjectCode);
    setAssignError('');
    setAssignModalOpen(true);
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectTeachesCode.trim() || !assignSchoolCode || !assignTeacherCode || !assignSubjectCode) {
      setAssignError('Assignment code, school, teacher, and subject are required.');
      return;
    }
    const payload = {
      subjectTeachesCode: subjectTeachesCode.trim(),
      schoolCode: assignSchoolCode,
      teacherCode: assignTeacherCode,
      subjectCode: assignSubjectCode,
    };
    const res = editingAssign
      ? updateSubjectTeach(editingAssign.id, payload)
      : addSubjectTeach(payload);
    if (!res.ok) {
      setAssignError(res.error ?? 'Could not save subject assignment.');
      return;
    }
    setAssignModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Teacher</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage faculty profiles and subject teaching assignments.
          </p>
        </div>

        <button
          type="button"
          onClick={activeTab === 'teachers' ? openCreateTeacher : openCreateAssign}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {activeTab === 'teachers' ? 'Add Teacher' : 'Assign Subject'}
        </button>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <div className="flex items-center gap-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('teachers')}
            className={`border-b-2 pb-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'teachers'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Teachers
            <span className="ml-2 font-mono text-xs text-slate-400 tabular-nums">
              {db.teachers.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('assignments')}
            className={`border-b-2 pb-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'assignments'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Subject Assignments
            <span className="ml-2 font-mono text-xs text-slate-400 tabular-nums">
              {db.subject_teaches.length}
            </span>
          </button>
        </div>
      </div>

      {activeTab === 'teachers' ? (
        <>
          {/* Teachers Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center flex-1">
              <div className="relative w-full sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={teacherSearch}
                  onChange={(e) => {
                    setTeacherSearch(e.target.value);
                    teacherPagination.resetPage();
                  }}
                  placeholder="Search teacher code, name, or school..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <select
                value={teacherSchoolFilter}
                onChange={(e) => {
                  setTeacherSchoolFilter(e.target.value);
                  teacherPagination.resetPage();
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
                value={teacherStatusFilter}
                onChange={(e) => {
                  setTeacherStatusFilter(e.target.value as 'ALL' | RecordStatus);
                  teacherPagination.resetPage();
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">All Status</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          {filteredTeachers.length === 0 ? (
            <EmptyState
              icon={<UserCog className="h-8 w-8" />}
              title="No teachers found"
              description="Add teachers to assign them to subjects, class schedules, and subscriptions."
              actionLabel="Add Teacher"
              onAction={openCreateTeacher}
            />
          ) : (
            <div className="space-y-3">
              <BulkActionBar
                selectedCount={teacherSelection.selectedCount}
                totalFilteredCount={filteredTeachers.length}
                onSelectAllFiltered={() => teacherSelection.selectIds(filteredTeachers.map((t) => t.id))}
                onClear={teacherSelection.clearSelection}
                onDelete={() => setConfirmBulkDeleteTeachers(true)}
                deleteLabel="Delete Teachers"
              />
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="w-10 px-4 py-3">
                          <SelectAllCheckbox
                            checked={teacherSelection.isAllSelected}
                            indeterminate={teacherSelection.isSomeSelected}
                            onChange={teacherSelection.toggleAll}
                            ariaLabel="Select all teachers on this page"
                          />
                        </th>
                        <th className="px-5 py-3">Teacher Code</th>
                        <th className="px-5 py-3">Teacher Name</th>
                        <th className="px-5 py-3">School</th>
                        <th className="px-5 py-3 text-right">Subjects</th>
                        <th className="px-5 py-3">Mobile App Subscription</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {teacherPagination.paginatedItems.map((t) => {
                        const assignedCount = db.subject_teaches.filter(
                          (st) => st.teacherCode === t.teacherCode
                        ).length;
                        const latestSub = getLatestSubscriptionForTeacher(
                          db.subscriptions,
                          t.teacherCode
                        );
                        const subInfo = latestSub
                          ? getSubscriptionStatus(latestSub.dateAcquired, latestSub.dateExpired)
                          : null;

                        return (
                          <tr
                            key={t.id}
                            className={`hover:bg-slate-50/70 ${teacherSelection.isSelected(t.id) ? 'bg-blue-50/40' : ''}`}
                          >
                            <td className="w-10 px-4 py-3.5">
                              <input
                                type="checkbox"
                                checked={teacherSelection.isSelected(t.id)}
                                onChange={() => teacherSelection.toggleOne(t.id)}
                                aria-label={`Select ${t.teacherName}`}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                              />
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                              {t.teacherCode}
                            </td>
                            <td className="px-5 py-3.5 font-semibold text-slate-900">
                              {t.teacherName}
                            </td>
                            <td className="px-5 py-3.5 text-sm text-slate-600">
                              {lookups.schoolMap.get(t.schoolCode) ?? t.schoolCode}
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                              {assignedCount}
                            </td>
                            <td className="px-5 py-3.5 whitespace-nowrap">
                              {subInfo && latestSub ? (
                                <div>
                                  <StatusText status={subInfo.status} />
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    Until {formatDateShort(latestSub.dateExpired)}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 whitespace-nowrap">
                              <StatusText status={t.status} />
                            </td>
                            <td className="px-5 py-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openEditTeacher(t)}
                                className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                aria-label={`Edit ${t.teacherName}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteTeacher(t)}
                                className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                                aria-label={`Delete ${t.teacherName}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={teacherPagination.page}
                  totalItems={teacherPagination.totalItems}
                  pageSize={teacherPagination.pageSize}
                  onPageChange={teacherPagination.setPage}
                  onPageSizeChange={teacherPagination.setPageSize}
                />
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Assignments Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={assignSearch}
                onChange={(e) => {
                  setAssignSearch(e.target.value);
                  assignPagination.resetPage();
                }}
                placeholder="Search assignment code, teacher, or subject..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <select
              value={assignSchoolFilter}
              onChange={(e) => {
                setAssignSchoolFilter(e.target.value);
                assignPagination.resetPage();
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
          </div>

          {filteredAssignments.length === 0 ? (
            <EmptyState
              icon={<BookOpenCheck className="h-8 w-8" />}
              title="No subject assignments found"
              description="Link a teacher to a subject within a school so they can be scheduled in classes."
              actionLabel="Assign Subject"
              onAction={openCreateAssign}
            />
          ) : (
            <div className="space-y-3">
              <BulkActionBar
                selectedCount={assignSelection.selectedCount}
                totalFilteredCount={filteredAssignments.length}
                onSelectAllFiltered={() => assignSelection.selectIds(filteredAssignments.map((st) => st.id))}
                onClear={assignSelection.clearSelection}
                onDelete={() => setConfirmBulkDeleteAssign(true)}
                deleteLabel="Remove Assignments"
              />
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="w-10 px-4 py-3">
                          <SelectAllCheckbox
                            checked={assignSelection.isAllSelected}
                            indeterminate={assignSelection.isSomeSelected}
                            onChange={assignSelection.toggleAll}
                            ariaLabel="Select all subject assignments on this page"
                          />
                        </th>
                        <th className="px-5 py-3">Assignment Code</th>
                        <th className="px-5 py-3">School</th>
                        <th className="px-5 py-3">Teacher</th>
                        <th className="px-5 py-3">Subject</th>
                        <th className="px-5 py-3 text-right">Classes</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {assignPagination.paginatedItems.map((st) => {
                        const teacher = lookups.teacherMap.get(st.teacherCode);
                        const subject = lookups.subjectMap.get(st.subjectCode);
                        const linkedClasses = db.classes.filter(
                          (c) => c.subjectTeachesCode === st.subjectTeachesCode
                        ).length;

                        return (
                          <tr
                            key={st.id}
                            className={`hover:bg-slate-50/70 ${assignSelection.isSelected(st.id) ? 'bg-blue-50/40' : ''}`}
                          >
                            <td className="w-10 px-4 py-3.5">
                              <input
                                type="checkbox"
                                checked={assignSelection.isSelected(st.id)}
                                onChange={() => assignSelection.toggleOne(st.id)}
                                aria-label={`Select ${st.subjectTeachesCode}`}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                              />
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                              {st.subjectTeachesCode}
                            </td>
                            <td className="px-5 py-3.5 text-sm text-slate-600">
                              {lookups.schoolMap.get(st.schoolCode) ?? st.schoolCode}
                            </td>
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-slate-900">
                                {teacher?.teacherName ?? st.teacherCode}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {st.teacherCode}
                              </p>
                            </td>
                            <td className="px-5 py-3.5">
                              <p className="font-medium text-slate-800">
                                {subject?.subjectName ?? st.subjectCode}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {st.subjectCode}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                              {linkedClasses}
                            </td>
                            <td className="px-5 py-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openEditAssign(st)}
                                className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                aria-label={`Edit ${st.subjectTeachesCode}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteAssign(st)}
                                className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                                aria-label={`Delete ${st.subjectTeachesCode}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={assignPagination.page}
                  totalItems={assignPagination.totalItems}
                  pageSize={assignPagination.pageSize}
                  onPageChange={assignPagination.setPage}
                  onPageSizeChange={assignPagination.setPageSize}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* Add/Edit Teacher Modal */}
      <Modal
        open={teacherModalOpen}
        onClose={() => setTeacherModalOpen(false)}
        title={editingTeacher ? 'Edit Teacher' : 'Add Teacher'}
        description="Register a faculty member assigned to a specific school."
      >
        <form onSubmit={handleTeacherSubmit} className="space-y-4">
          {teacherError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {teacherError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Teacher Code</label>
              <input
                type="text"
                value={teacherCode}
                onChange={(e) => setTeacherCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={teacherStatus}
                onChange={(e) => setTeacherStatus(e.target.value as RecordStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">School</label>
            <select
              value={teacherSchoolCode}
              onChange={(e) => setTeacherSchoolCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">Select a school...</option>
              {db.schools.map((s) => (
                <option key={s.id} value={s.schoolCode}>
                  {s.schoolName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Teacher Full Name</label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="e.g. Elena Mendoza"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setTeacherModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              {editingTeacher ? 'Save Changes' : 'Create Teacher'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add/Edit Subject Assignment Modal (Cascading School -> Teacher + Subject) */}
      <Modal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={editingAssign ? 'Edit Subject Assignment' : 'Assign Subject to Teacher'}
        description="Select a school first to load its teachers and subjects."
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          {assignError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {assignError}
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">Assignment Code</label>
            <input
              type="text"
              value={subjectTeachesCode}
              onChange={(e) => setSubjectTeachesCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">1. School</label>
            <select
              value={assignSchoolCode}
              onChange={(e) => handleAssignSchoolChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">Select a school...</option>
              {db.schools.map((s) => (
                <option key={s.id} value={s.schoolCode}>
                  {s.schoolName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">2. Teacher</label>
            <select
              value={assignTeacherCode}
              disabled={!assignSchoolCode || modalTeachers.length === 0}
              onChange={(e) => setAssignTeacherCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">
                {!assignSchoolCode
                  ? 'Select a school first...'
                  : modalTeachers.length === 0
                    ? 'No teachers in this school'
                    : 'Select a teacher...'}
              </option>
              {modalTeachers.map((t) => (
                <option key={t.id} value={t.teacherCode}>
                  {t.teacherName} ({t.teacherCode}){t.status === 'Inactive' ? ' · Inactive' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">3. Subject</label>
            <select
              value={assignSubjectCode}
              disabled={!assignSchoolCode || modalSubjects.length === 0}
              onChange={(e) => setAssignSubjectCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">
                {!assignSchoolCode
                  ? 'Select a school first...'
                  : modalSubjects.length === 0
                    ? 'No subjects in this school'
                    : 'Select a subject...'}
              </option>
              {modalSubjects.map((s) => (
                <option key={s.id} value={s.subjectCode}>
                  {s.subjectName} ({s.subjectCode})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!assignSchoolCode || !assignTeacherCode || !assignSubjectCode}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              {editingAssign ? 'Save Changes' : 'Save Assignment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDeleteTeacher)}
        title="Delete Teacher"
        message={`Delete teacher "${pendingDeleteTeacher?.teacherName}"? Teachers linked to subject assignments or subscriptions cannot be deleted.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDeleteTeacher(null)}
        onConfirm={() => {
          if (pendingDeleteTeacher) {
            const res = deleteTeacher(pendingDeleteTeacher.id);
            if (!res.ok) notify('error', 'Cannot delete teacher', res.error);
          }
          setPendingDeleteTeacher(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteAssign)}
        title="Remove Subject Assignment"
        message={`Remove assignment "${pendingDeleteAssign?.subjectTeachesCode}"? Assignments linked to scheduled classes cannot be deleted.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDeleteAssign(null)}
        onConfirm={() => {
          if (pendingDeleteAssign) {
            const res = deleteSubjectTeach(pendingDeleteAssign.id);
            if (!res.ok) notify('error', 'Cannot remove assignment', res.error);
          }
          setPendingDeleteAssign(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDeleteTeachers}
        title="Delete Selected Teachers"
        message={`Delete ${teacherSelection.selectedCount} selected teacher(s)? Teachers linked to subject assignments or subscriptions will be skipped safely.`}
        confirmLabel={`Delete (${teacherSelection.selectedCount})`}
        onCancel={() => setConfirmBulkDeleteTeachers(false)}
        onConfirm={() => {
          bulkDeleteTeachers(teacherSelection.getSelectedArray());
          teacherSelection.clearSelection();
          setConfirmBulkDeleteTeachers(false);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDeleteAssign}
        title="Remove Selected Subject Assignments"
        message={`Remove ${assignSelection.selectedCount} selected subject assignment(s)? Assignments linked to classes will be skipped safely.`}
        confirmLabel={`Remove (${assignSelection.selectedCount})`}
        onCancel={() => setConfirmBulkDeleteAssign(false)}
        onConfirm={() => {
          bulkDeleteSubjectTeaches(assignSelection.getSelectedArray());
          assignSelection.clearSelection();
          setConfirmBulkDeleteAssign(false);
        }}
      />
    </div>
  );
}
