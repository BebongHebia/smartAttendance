import React, { useMemo, useState } from 'react';
import { CalendarRange, Check, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import { SchoolYear, SchoolYearStatus } from '../types/schema';

function suggestNextSchoolYearLabel(schoolYears: SchoolYear[], schoolCode: string): string {
  const startYears = schoolYears
    .filter((sy) => sy.schoolCode === schoolCode)
    .map((sy) => {
      const match = sy.schoolYear.match(/(\d{4})/);
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter((yr) => yr >= 2000 && yr <= 2100);

  const nextStart = startYears.length > 0 ? Math.max(...startYears) + 1 : new Date().getFullYear();
  return `${nextStart}-${nextStart + 1}`;
}

function generateNextSchoolYearCode(
  schoolYears: SchoolYear[],
  schoolCode: string,
  schoolYearLabel: string
): string {
  const yearMatch = schoolYearLabel.match(/(\d{4})/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const rawSlug = schoolCode.replace(/^SCH-/i, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const slug = rawSlug.slice(0, 6) || 'SCH';
  const base = `SY-${year}-${slug}`;

  const existingLower = new Set(schoolYears.map((sy) => sy.syCode.trim().toLowerCase()));
  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const suffixRegex = new RegExp(`^${escapedBase}-(\\d+)$`, 'i');

  let maxSeq = 0;
  for (const sy of schoolYears) {
    const match = sy.syCode.trim().match(suffixRegex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  }

  if (!existingLower.has(base.toLowerCase()) && maxSeq === 0) {
    return base;
  }

  let seq = maxSeq + 1;
  let candidate = `${base}-${String(seq).padStart(2, '0')}`;
  while (existingLower.has(candidate.toLowerCase())) {
    seq += 1;
    candidate = `${base}-${String(seq).padStart(2, '0')}`;
  }
  return candidate;
}

export function SchoolYearsPage() {
  const {
    db,
    addSchoolYear,
    updateSchoolYear,
    deleteSchoolYear,
    bulkDeleteSchoolYears,
    setActiveSchoolYear,
    notify,
  } = useAppData();

  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolYear | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SchoolYear | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [syCode, setSyCode] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [schoolYear, setSchoolYear] = useState('');
  const [status, setStatus] = useState<SchoolYearStatus>('Active');
  const [syCodeManuallyEdited, setSyCodeManuallyEdited] = useState(false);
  const [schoolYearManuallyEdited, setSchoolYearManuallyEdited] = useState(false);
  const [formError, setFormError] = useState('');

  const schoolMap = useMemo(
    () => new Map(db.schools.map((s) => [s.schoolCode, s.schoolName])),
    [db.schools]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.school_years.filter((sy) => {
      if (schoolFilter !== 'ALL' && sy.schoolCode !== schoolFilter) return false;
      if (!q) return true;
      return (
        sy.syCode.toLowerCase().includes(q) ||
        sy.schoolYear.toLowerCase().includes(q) ||
        (schoolMap.get(sy.schoolCode) ?? '').toLowerCase().includes(q)
      );
    });
  }, [db.school_years, search, schoolFilter, schoolMap]);

  const pagination = usePagination(filtered, 10);
  const selection = useBulkSelection(pagination.paginatedItems, filtered);

  const openCreate = () => {
    const defaultSchool =
      (schoolFilter !== 'ALL' ? schoolFilter : '') || db.schools[0]?.schoolCode || '';
    const nextLabel = suggestNextSchoolYearLabel(db.school_years, defaultSchool);
    const nextCode = generateNextSchoolYearCode(db.school_years, defaultSchool, nextLabel);
    setEditing(null);
    setSchoolCode(defaultSchool);
    setSchoolYear(nextLabel);
    setSyCode(nextCode);
    setSyCodeManuallyEdited(false);
    setSchoolYearManuallyEdited(false);
    setStatus('Active');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (sy: SchoolYear) => {
    setEditing(sy);
    setSyCode(sy.syCode);
    setSchoolCode(sy.schoolCode);
    setSchoolYear(sy.schoolYear);
    setSyCodeManuallyEdited(true);
    setSchoolYearManuallyEdited(true);
    setStatus(sy.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleSchoolChange = (nextSchool: string) => {
    setSchoolCode(nextSchool);
    if (!editing) {
      const nextLabel = schoolYearManuallyEdited
        ? schoolYear
        : suggestNextSchoolYearLabel(db.school_years, nextSchool);
      if (!schoolYearManuallyEdited) setSchoolYear(nextLabel);
      if (!syCodeManuallyEdited) {
        setSyCode(generateNextSchoolYearCode(db.school_years, nextSchool, nextLabel));
      }
    }
  };

  const handleSchoolYearChange = (nextLabel: string) => {
    setSchoolYear(nextLabel);
    if (!editing) {
      setSchoolYearManuallyEdited(true);
      if (!syCodeManuallyEdited) {
        setSyCode(generateNextSchoolYearCode(db.school_years, schoolCode, nextLabel));
      }
    }
  };

  const regenerateSyCode = () => {
    setSyCode(generateNextSchoolYearCode(db.school_years, schoolCode, schoolYear));
    setSyCodeManuallyEdited(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!syCode.trim() || !schoolCode || !schoolYear.trim()) {
      setFormError('All required fields must be filled in.');
      return;
    }
    const payload = {
      syCode: syCode.trim(),
      schoolCode,
      schoolYear: schoolYear.trim(),
      status,
    };
    const res = editing ? updateSchoolYear(editing.id, payload) : addSchoolYear(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not save school year.');
      return;
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            School Year
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure academic terms per school and manage active enrollment years.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add School Year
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
            placeholder="Search SY code or academic year..."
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
          icon={<CalendarRange className="h-8 w-8" />}
          title="No school years found"
          description="Add an academic school year to begin assigning sections and enrolling students."
          actionLabel="Add School Year"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={selection.selectedCount}
            totalFilteredCount={filtered.length}
            onSelectAllFiltered={() => selection.selectIds(filtered.map((sy) => sy.id))}
            onClear={selection.clearSelection}
            onDelete={() => setConfirmBulkDelete(true)}
            deleteLabel="Delete School Years"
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
                    ariaLabel="Select all school years on this page"
                  />
                </th>
                <th className="px-5 py-3">SY Code</th>
                <th className="px-5 py-3">Academic Year</th>
                <th className="px-5 py-3">School</th>
                <th className="px-5 py-3 text-right">Assigned Sections</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagination.paginatedItems.map((sy) => {
                const sectionCount = db.school_year_sections.filter(
                  (sys) => sys.syCode === sy.syCode
                ).length;
                return (
                  <tr
                    key={sy.id}
                    className={`hover:bg-slate-50/70 ${selection.isSelected(sy.id) ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selection.isSelected(sy.id)}
                        onChange={() => selection.toggleOne(sy.id)}
                        aria-label={`Select ${sy.syCode}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {sy.syCode}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900 tabular-nums">
                      {sy.schoolYear}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {schoolMap.get(sy.schoolCode) ?? sy.schoolCode}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {sectionCount}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusText status={sy.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {sy.status !== 'Active' && (
                        <button
                          type="button"
                          onClick={() => setActiveSchoolYear(sy.id)}
                          className="mr-2 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Set Active
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(sy)}
                        className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        aria-label={`Edit ${sy.schoolYear}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(sy)}
                        className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                        aria-label={`Delete ${sy.schoolYear}`}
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
        title={editing ? 'Edit School Year' : 'Add School Year'}
        description="Manage school_years table records."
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
              onChange={(e) => handleSchoolChange(e.target.value)}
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">SY Code</label>
                {!editing && (
                  <button
                    type="button"
                    onClick={regenerateSyCode}
                    className="text-[11px] font-semibold text-blue-700 hover:text-blue-800"
                  >
                    Auto-generate
                  </button>
                )}
              </div>
              <input
                type="text"
                value={syCode}
                onChange={(e) => {
                  setSyCode(e.target.value);
                  setSyCodeManuallyEdited(true);
                }}
                placeholder="SY-2027-NRH"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                required
              />
              {!editing && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Auto-incremented per school and year to prevent duplicates.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">School Year</label>
              <input
                type="text"
                value={schoolYear}
                onChange={(e) => handleSchoolYearChange(e.target.value)}
                placeholder="2027-2028"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as SchoolYearStatus)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Archived">Archived</option>
            </select>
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
              {editing ? 'Save Changes' : 'Create School Year'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete School Year"
        message={`Delete academic term "${pendingDelete?.schoolYear}" (${pendingDelete?.syCode})?`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteSchoolYear(pendingDelete.id);
            if (!res.ok) notify('error', 'Cannot delete school year', res.error);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete Selected School Years"
        message={`Delete ${selection.selectedCount} selected school year(s)? Terms with assigned sections will be skipped safely.`}
        confirmLabel={`Delete (${selection.selectedCount})`}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={() => {
          bulkDeleteSchoolYears(selection.getSelectedArray());
          selection.clearSelection();
          setConfirmBulkDelete(false);
        }}
      />
    </div>
  );
}
