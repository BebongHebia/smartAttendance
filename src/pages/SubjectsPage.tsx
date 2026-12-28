import React, { useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { useAppData } from '../context/AppDataContext';
import { Subject } from '../types/schema';
import { generateCode, getNextId } from '../utils/formatters';

export function SubjectsPage() {
  const { db, addSubject, updateSubject, deleteSubject, bulkDeleteSubjects, notify } = useAppData();
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Subject | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [subjectCode, setSubjectCode] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [formError, setFormError] = useState('');

  const schoolMap = useMemo(
    () => new Map(db.schools.map((s) => [s.schoolCode, s.schoolName])),
    [db.schools]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.subjects.filter((sub) => {
      if (schoolFilter !== 'ALL' && sub.schoolCode !== schoolFilter) return false;
      if (!q) return true;
      return (
        sub.subjectCode.toLowerCase().includes(q) ||
        sub.subjectName.toLowerCase().includes(q) ||
        (schoolMap.get(sub.schoolCode) ?? '').toLowerCase().includes(q)
      );
    });
  }, [db.subjects, search, schoolFilter, schoolMap]);

  const pagination = usePagination(filtered, 10);
  const selection = useBulkSelection(pagination.paginatedItems, filtered);

  const openCreate = () => {
    setEditing(null);
    setSubjectCode(generateCode('SUB', getNextId(db.subjects)));
    setSchoolCode(db.schools[0]?.schoolCode ?? '');
    setSubjectName('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (sub: Subject) => {
    setEditing(sub);
    setSubjectCode(sub.subjectCode);
    setSchoolCode(sub.schoolCode);
    setSubjectName(sub.subjectName);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectCode.trim() || !schoolCode || !subjectName.trim()) {
      setFormError('All fields are required.');
      return;
    }
    const payload = {
      subjectCode: subjectCode.trim(),
      schoolCode,
      subjectName: subjectName.trim(),
    };
    const res = editing ? updateSubject(editing.id, payload) : addSubject(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not save subject.');
      return;
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subject</h1>
          <p className="mt-1 text-sm text-slate-500">
            Maintain subject catalogs assigned to schools and scheduled classes.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Subject
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              pagination.resetPage();
            }}
            placeholder="Search subject code or name..."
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
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-8 w-8" />}
          title="No subjects found"
          description="Add subjects before creating classes and schedules."
          actionLabel="Add Subject"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={selection.selectedCount}
            totalFilteredCount={filtered.length}
            onSelectAllFiltered={() => selection.selectIds(filtered.map((s) => s.id))}
            onClear={selection.clearSelection}
            onDelete={() => setConfirmBulkDelete(true)}
            deleteLabel="Delete Subjects"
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
                    ariaLabel="Select all subjects on this page"
                  />
                </th>
                <th className="px-5 py-3">Subject Code</th>
                <th className="px-5 py-3">Subject Name</th>
                <th className="px-5 py-3">School</th>
                <th className="px-5 py-3 text-right">Assigned Classes</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagination.paginatedItems.map((sub) => {
                const classCount = db.classes.filter((c) => c.subjectCode === sub.subjectCode).length;
                return (
                  <tr
                    key={sub.id}
                    className={`hover:bg-slate-50/70 ${selection.isSelected(sub.id) ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selection.isSelected(sub.id)}
                        onChange={() => selection.toggleOne(sub.id)}
                        aria-label={`Select ${sub.subjectName}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {sub.subjectCode}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {sub.subjectName}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {schoolMap.get(sub.schoolCode) ?? sub.schoolCode}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {classCount}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(sub)}
                        className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        aria-label={`Edit ${sub.subjectName}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(sub)}
                        className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                        aria-label={`Delete ${sub.subjectName}`}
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
            currentPage={pagination.page}
            totalItems={pagination.totalItems}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Subject' : 'Add Subject'}
        description="Manage subjects table records."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          )}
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
                  {s.schoolName} ({s.schoolCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Subject Code</label>
            <input
              type="text"
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
              placeholder="e.g. SUB-MATH10"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Subject Name</label>
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="e.g. Mathematics 10"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            />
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
              {editing ? 'Save Changes' : 'Create Subject'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Subject"
        message={`Delete "${pendingDelete?.subjectName}" (${pendingDelete?.subjectCode})? Subjects linked to classes cannot be deleted.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteSubject(pendingDelete.id);
            if (!res.ok) notify('error', 'Cannot delete subject', res.error);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete Selected Subjects"
        message={`Delete ${selection.selectedCount} selected subject(s)? Subjects linked to classes or teaching assignments will be skipped safely.`}
        confirmLabel={`Delete (${selection.selectedCount})`}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={() => {
          bulkDeleteSubjects(selection.getSelectedArray());
          selection.clearSelection();
          setConfirmBulkDelete(false);
        }}
      />
    </div>
  );
}
