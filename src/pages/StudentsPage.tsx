import React, { useMemo, useState } from 'react';
import { Download, Eye, GraduationCap, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import { SexType, Student, StudentStatus } from '../types/schema';
import {
  calculateAttendanceRate,
  exportToCSV,
  formatDateShort,
  generateCode,
  getNextId,
} from '../utils/formatters';

export function StudentsPage() {
  const { db, addStudent, updateStudent, deleteStudent, bulkDeleteStudents, notify } = useAppData();
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentStatus>('ALL');
  const [sexFilter, setSexFilter] = useState<'ALL' | SexType>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [viewing, setViewing] = useState<Student | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Student | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Form fields matching ERD students table
  const [studentCode, setStudentCode] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [completeName, setCompleteName] = useState('');
  const [sex, setSex] = useState<SexType>('Male');
  const [bday, setBday] = useState('2010-01-15');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [status, setStatus] = useState<StudentStatus>('Active');
  const [formError, setFormError] = useState('');

  const schoolMap = useMemo(
    () => new Map(db.schools.map((s) => [s.schoolCode, s.schoolName])),
    [db.schools]
  );

  const studentSectionLabels = useMemo(() => {
    const sysMap = new Map(db.school_year_sections.map((s) => [s.id, s]));
    const secMap = new Map(db.sections.map((s) => [s.sectionCode, s.section]));
    const map = new Map<string, string>();
    db.school_year_section_details.forEach((d) => {
      const sys = sysMap.get(d.sySectionId);
      if (sys) {
        map.set(d.studentCode, `${sys.grade_level} - ${secMap.get(sys.sectionCode) ?? sys.sectionCode}`);
      }
    });
    return map;
  }, [db.school_year_section_details, db.school_year_sections, db.sections]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.students.filter((st) => {
      if (schoolFilter !== 'ALL' && st.schoolCode !== schoolFilter) return false;
      if (statusFilter !== 'ALL' && st.status !== statusFilter) return false;
      if (sexFilter !== 'ALL' && st.sex !== sexFilter) return false;
      if (!q) return true;
      return [
        st.studentCode,
        st.completeName,
        st.parentName,
        st.parentPhone,
        st.address,
        studentSectionLabels.get(st.studentCode) ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [db.students, search, schoolFilter, statusFilter, sexFilter, studentSectionLabels]);

  const pagination = usePagination(filtered, 10);
  const selection = useBulkSelection(pagination.paginatedItems, filtered);

  const openCreate = () => {
    setEditing(null);
    setStudentCode(generateCode('STU-2026', getNextId(db.students), 3));
    setSchoolCode(db.schools[0]?.schoolCode ?? '');
    setCompleteName('');
    setSex('Male');
    setBday('2010-05-15');
    setAddress('');
    setPhone('');
    setParentName('');
    setParentPhone('');
    setStatus('Active');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (st: Student) => {
    setEditing(st);
    setStudentCode(st.studentCode);
    setSchoolCode(st.schoolCode);
    setCompleteName(st.completeName);
    setSex(st.sex);
    setBday(st.bday);
    setAddress(st.address);
    setPhone(st.phone);
    setParentName(st.parentName);
    setParentPhone(st.parentPhone);
    setStatus(st.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentCode.trim() || !schoolCode || !completeName.trim() || !parentName.trim()) {
      setFormError('Please fill in student code, school, complete name, and parent name.');
      return;
    }
    const payload = {
      studentCode: studentCode.trim(),
      schoolCode,
      completeName: completeName.trim(),
      sex,
      bday,
      address: address.trim(),
      phone: phone.trim(),
      parentName: parentName.trim(),
      parentPhone: parentPhone.trim(),
      status,
    };
    const res = editing ? updateStudent(editing.id, payload) : addStudent(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not save student.');
      return;
    }
    setModalOpen(false);
  };

  const handleExport = () => {
    exportToCSV(
      'students-directory.csv',
      ['Student Code', 'Complete Name', 'School', 'Section', 'Sex', 'Birthday', 'Address', 'Phone', 'Parent Name', 'Parent Phone', 'Status'],
      filtered.map((st) => [
        st.studentCode,
        st.completeName,
        schoolMap.get(st.schoolCode) ?? st.schoolCode,
        studentSectionLabels.get(st.studentCode) ?? '',
        st.sex,
        st.bday,
        st.address,
        st.phone,
        st.parentName,
        st.parentPhone,
        st.status,
      ])
    );
    notify('success', 'Student directory exported');
  };

  const viewingAttendance = useMemo(() => {
    if (!viewing) return null;
    const sessionMap = new Map(db.attendances.map((a) => [a.attendanceCode, a]));
    const classMap = new Map(db.classes.map((c) => [c.classCode, c]));
    const subMap = new Map(db.subjects.map((s) => [s.subjectCode, s.subjectName]));

    const logs = db.attendance_details
      .filter((d) => d.studentCode === viewing.studentCode)
      .map((d) => {
        const session = sessionMap.get(d.attendanceCode);
        const cls = session ? classMap.get(session.classCode) : undefined;
        return {
          ...d,
          date: session?.date ?? '',
          classCode: session?.classCode ?? '',
          subjectName: cls ? subMap.get(cls.subjectCode) ?? cls.subjectCode : '',
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const present = logs.filter((l) => l.remark === 'Present').length;
    const late = logs.filter((l) => l.remark === 'Late').length;
    const absent = logs.filter((l) => l.remark === 'Absent').length;
    const excused = logs.filter((l) => l.remark === 'Excused').length;
    const rate = calculateAttendanceRate(present, late, logs.length);

    return { logs, present, late, absent, excused, rate };
  }, [viewing, db.attendances, db.attendance_details, db.classes, db.subjects]);

  const historyPagination = usePagination(viewingAttendance?.logs ?? [], 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Student</h1>
          <p className="mt-1 text-sm text-slate-500">
            Student profiles, guardian contact information, and enrollment overview.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Student
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              pagination.resetPage();
            }}
            placeholder="Search name, code, or parent..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <select
          value={schoolFilter}
          onChange={(e) => {
            setSchoolFilter(e.target.value);
            pagination.resetPage();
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
          value={sexFilter}
          onChange={(e) => {
            setSexFilter(e.target.value as 'ALL' | SexType);
            pagination.resetPage();
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">All Sex</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | StudentStatus);
            pagination.resetPage();
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">All Status</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Transferred">Transferred</option>
          <option value="Graduated">Graduated</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="h-8 w-8" />}
          title="No students found"
          description="Try broadening your search filters or register a new student profile."
          actionLabel="Add Student"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={selection.selectedCount}
            totalFilteredCount={filtered.length}
            onSelectAllFiltered={() => selection.selectIds(filtered.map((st) => st.id))}
            onClear={selection.clearSelection}
            onDelete={() => setConfirmBulkDelete(true)}
            deleteLabel="Delete Students"
          />
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="w-10 px-4 py-3">
                  <SelectAllCheckbox
                    checked={selection.isAllSelected}
                    indeterminate={selection.isSomeSelected}
                    onChange={selection.toggleAll}
                    ariaLabel="Select all students on this page"
                  />
                </th>
                <th className="px-5 py-3">Student</th>
                <th className="px-5 py-3">School / Section</th>
                <th className="px-5 py-3">Sex / Birthdate</th>
                <th className="px-5 py-3">Parent / Guardian</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagination.paginatedItems.map((st) => (
                <tr
                  key={st.id}
                  className={`hover:bg-slate-50/70 ${selection.isSelected(st.id) ? 'bg-blue-50/40' : ''}`}
                >
                  <td className="w-10 px-4 py-3.5">
                    <input
                      type="checkbox"
                      checked={selection.isSelected(st.id)}
                      onChange={() => selection.toggleOne(st.id)}
                      aria-label={`Select ${st.completeName}`}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                    />
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-900">{st.completeName}</p>
                    <p className="font-mono text-xs text-slate-500">{st.studentCode}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="text-xs font-medium text-slate-800">
                      {schoolMap.get(st.schoolCode) ?? st.schoolCode}
                    </p>
                    <p className="text-xs text-slate-500">
                      {studentSectionLabels.get(st.studentCode) ?? 'Not enrolled'}
                    </p>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                    <p>{st.sex}</p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatDateShort(st.bday)}
                    </p>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    <p className="font-medium text-slate-800">{st.parentName}</p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">{st.parentPhone}</p>
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap">
                    <StatusText status={st.status} />
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        historyPagination.resetPage();
                        setViewing(st);
                      }}
                      className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      aria-label={`View profile for ${st.completeName}`}
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(st)}
                      className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      aria-label={`Edit ${st.completeName}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(st)}
                      className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      aria-label={`Delete ${st.completeName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <Pagination
            currentPage={pagination.page}
            totalItems={pagination.totalItems}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
          </div>
        </div>
      )}

      {/* Add/Edit Student Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Student Profile' : 'Add Student'}
        description="Complete student profile matching the students ERD schema."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Student Code</label>
              <input
                type="text"
                value={studentCode}
                onChange={(e) => setStudentCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">School</label>
              <select
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                required
              >
                {db.schools.map((s) => (
                  <option key={s.id} value={s.schoolCode}>
                    {s.schoolName}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Complete Name</label>
              <input
                type="text"
                value={completeName}
                onChange={(e) => setCompleteName(e.target.value)}
                placeholder="First and Last Name"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Sex</label>
              <select
                value={sex}
                onChange={(e) => setSex(e.target.value as SexType)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Birthdate</label>
              <input
                type="date"
                value={bday}
                onChange={(e) => setBday(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Home address"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Student Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xx-xxx-xxxx"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StudentStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Transferred">Transferred</option>
                <option value="Graduated">Graduated</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Parent / Guardian Name</label>
              <input
                type="text"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Parent Phone</label>
              <input
                type="text"
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                placeholder="09xx-xxx-xxxx"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              {editing ? 'Save Changes' : 'Register Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Profile & Attendance History Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.completeName ?? 'Student Profile'}
        description={`${viewing?.studentCode ?? ''} · ${schoolMap.get(viewing?.schoolCode ?? '') ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {viewing && viewingAttendance && (
          <div className="space-y-6">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-b border-slate-200 pb-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Section</dt>
                <dd className="font-medium text-slate-900">
                  {studentSectionLabels.get(viewing.studentCode) ?? 'Not enrolled'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd>
                  <StatusText status={viewing.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Sex / Birthdate</dt>
                <dd className="text-slate-900 tabular-nums">
                  {viewing.sex} · {formatDateShort(viewing.bday)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="font-mono text-xs text-slate-900 tabular-nums">{viewing.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Parent / Guardian</dt>
                <dd className="text-slate-900">
                  {viewing.parentName} · <span className="font-mono text-xs">{viewing.parentPhone || '—'}</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="text-slate-900">{viewing.address || '—'}</dd>
              </div>
            </dl>

            <div className="grid grid-cols-5 divide-x divide-slate-200 rounded-lg border border-slate-200 text-center">
              <div className="py-2.5">
                <p className="text-[11px] text-slate-500">Rate</p>
                <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {viewingAttendance.logs.length > 0 ? `${viewingAttendance.rate}%` : '—'}
                </p>
              </div>
              <div className="py-2.5">
                <p className="text-[11px] text-slate-500">Present</p>
                <p className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                  {viewingAttendance.present}
                </p>
              </div>
              <div className="py-2.5">
                <p className="text-[11px] text-slate-500">Late</p>
                <p className="font-mono text-sm font-semibold text-amber-700 tabular-nums">
                  {viewingAttendance.late}
                </p>
              </div>
              <div className="py-2.5">
                <p className="text-[11px] text-slate-500">Absent</p>
                <p className="font-mono text-sm font-semibold text-red-700 tabular-nums">
                  {viewingAttendance.absent}
                </p>
              </div>
              <div className="py-2.5">
                <p className="text-[11px] text-slate-500">Excused</p>
                <p className="font-mono text-sm font-semibold text-slate-600 tabular-nums">
                  {viewingAttendance.excused}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Recent Attendance History</h3>
              {viewingAttendance.logs.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">No attendance entries recorded yet.</p>
              ) : (
                <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">
                  <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-3.5 py-2">Date</th>
                        <th className="px-3.5 py-2">Class</th>
                        <th className="px-3.5 py-2">Remark</th>
                        <th className="px-3.5 py-2">Arrival</th>
                        <th className="px-3.5 py-2">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {historyPagination.paginatedItems.map((log) => (
                        <tr key={log.id}>
                          <td className="px-3.5 py-2 font-mono text-slate-600 whitespace-nowrap">
                            {formatDateShort(log.date)}
                          </td>
                          <td className="px-3.5 py-2 text-slate-800">{log.subjectName}</td>
                          <td className="px-3.5 py-2">
                            <StatusText status={log.remark} />
                          </td>
                          <td className="px-3.5 py-2 font-mono text-slate-600 whitespace-nowrap">
                            {log.timeArrival || '—'}
                          </td>
                          <td className="px-3.5 py-2 text-slate-500">{log.note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                  <Pagination
                    currentPage={historyPagination.page}
                    totalItems={historyPagination.totalItems}
                    pageSize={historyPagination.pageSize}
                    onPageChange={historyPagination.setPage}
                    compact
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Student"
        message={`Delete "${pendingDelete?.completeName}" (${pendingDelete?.studentCode})? Students with attendance history cannot be permanently deleted.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteStudent(pendingDelete.id);
            if (!res.ok) notify('error', 'Cannot delete student', res.error);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete Selected Students"
        message={`Delete ${selection.selectedCount} selected student(s)? Students with attendance history will be skipped safely.`}
        confirmLabel={`Delete (${selection.selectedCount})`}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={() => {
          bulkDeleteStudents(selection.getSelectedArray());
          selection.clearSelection();
          setConfirmBulkDelete(false);
        }}
      />
    </div>
  );
}
