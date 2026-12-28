import React, { useMemo, useState } from 'react';
import { Building2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import { RecordStatus, School } from '../types/schema';
import { generateCode, getNextId } from '../utils/formatters';

export function SchoolsPage() {
  const { db, addSchool, updateSchool, deleteSchool, bulkDeleteSchools, notify } = useAppData();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RecordStatus>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<School | null>(null);
  const [pendingDelete, setPendingDelete] = useState<School | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [schoolCode, setSchoolCode] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<RecordStatus>('Active');
  const [formError, setFormError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.schools.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.schoolCode.toLowerCase().includes(q) ||
        s.schoolName.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q)
      );
    });
  }, [db.schools, search, statusFilter]);

  const pagination = usePagination(filtered, 10);
  const selection = useBulkSelection(pagination.paginatedItems, filtered);

  const linkedCounts = useMemo(() => {
    const map = new Map<string, { students: number; sections: number; subjects: number }>();
    db.schools.forEach((s) => {
      map.set(s.schoolCode, {
        students: db.students.filter((st) => st.schoolCode === s.schoolCode).length,
        sections: db.sections.filter((sec) => sec.schoolCode === s.schoolCode).length,
        subjects: db.subjects.filter((sub) => sub.schoolCode === s.schoolCode).length,
      });
    });
    return map;
  }, [db.schools, db.students, db.sections, db.subjects]);

  const openCreate = () => {
    setEditing(null);
    setSchoolCode(generateCode('SCH', getNextId(db.schools)));
    setSchoolName('');
    setAddress('');
    setStatus('Active');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (school: School) => {
    setEditing(school);
    setSchoolCode(school.schoolCode);
    setSchoolName(school.schoolName);
    setAddress(school.address);
    setStatus(school.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolCode.trim() || !schoolName.trim() || !address.trim()) {
      setFormError('Please fill in all required fields.');
      return;
    }
    const payload = {
      schoolCode: schoolCode.trim(),
      schoolName: schoolName.trim(),
      address: address.trim(),
      status,
    };
    const res = editing ? updateSchool(editing.id, payload) : addSchool(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not save school.');
      return;
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">School</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage registered campuses and linked academic record counts.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add School
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              pagination.resetPage();
            }}
            placeholder="Search code, name, or address..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
          {(['ALL', 'Active', 'Inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                pagination.resetPage();
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-8 w-8" />}
          title="No schools found"
          description="Try adjusting your search or add a new school campus to organize academic records."
          actionLabel="Add School"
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
            deleteLabel="Delete Schools"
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
                    ariaLabel="Select all schools on this page"
                  />
                </th>
                <th className="px-5 py-3">School Code</th>
                <th className="px-5 py-3">School Name</th>
                <th className="px-5 py-3">Address</th>
                <th className="px-5 py-3 text-right">Students</th>
                <th className="px-5 py-3 text-right">Sections</th>
                <th className="px-5 py-3 text-right">Subjects</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagination.paginatedItems.map((school) => {
                const counts = linkedCounts.get(school.schoolCode) ?? {
                  students: 0,
                  sections: 0,
                  subjects: 0,
                };
                return (
                  <tr
                    key={school.id}
                    className={`hover:bg-slate-50/70 ${selection.isSelected(school.id) ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selection.isSelected(school.id)}
                        onChange={() => selection.toggleOne(school.id)}
                        aria-label={`Select ${school.schoolName}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {school.schoolCode}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {school.schoolName}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 max-w-xs truncate">
                      {school.address}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {counts.students}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {counts.sections}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {counts.subjects}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusText status={school.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(school)}
                        className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        aria-label={`Edit ${school.schoolName}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(school)}
                        className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                        aria-label={`Delete ${school.schoolName}`}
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
        title={editing ? 'Edit School' : 'Add School'}
        description="Record school details as stored in the schools table."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">School Code</label>
              <input
                type="text"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RecordStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">School Name</label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="e.g. Northridge High School"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, City"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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
              {editing ? 'Save Changes' : 'Create School'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete School"
        message={`Delete "${pendingDelete?.schoolName}" (${pendingDelete?.schoolCode})? Schools with linked records cannot be removed.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteSchool(pendingDelete.id);
            if (!res.ok) notify('error', 'Cannot delete school', res.error);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete Selected Schools"
        message={`Delete ${selection.selectedCount} selected school(s)? Schools with linked records will be skipped safely.`}
        confirmLabel={`Delete (${selection.selectedCount})`}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={() => {
          bulkDeleteSchools(selection.getSelectedArray());
          selection.clearSelection();
          setConfirmBulkDelete(false);
        }}
      />
    </div>
  );
}
