import React, { useMemo, useState } from 'react';
import { Download, KeyRound, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import { Subscription, SubscriptionComputedStatus } from '../types/schema';
import {
  addDaysISO,
  exportToCSV,
  formatDateShort,
  generateCode,
  getNextId,
  getSubscriptionStatus,
  getTodayISO,
} from '../utils/formatters';

type StatusFilter = 'ALL' | SubscriptionComputedStatus;

export function SubscriptionsPage() {
  const {
    db,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    bulkDeleteSubscriptions,
    renewSubscription,
    notify,
  } = useAppData();

  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Subscription | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Modal form fields (cascading School -> Teacher)
  const [subsCode, setSubsCode] = useState('');
  const [formSchoolCode, setFormSchoolCode] = useState('');
  const [teacherCode, setTeacherCode] = useState('');
  const [dateAcquired, setDateAcquired] = useState(getTodayISO());
  const [dateExpired, setDateExpired] = useState(addDaysISO(getTodayISO(), 365));
  const [formError, setFormError] = useState('');

  const lookups = useMemo(() => {
    const teacherMap = new Map(db.teachers.map((t) => [t.teacherCode, t]));
    const schoolMap = new Map(db.schools.map((s) => [s.schoolCode, s.schoolName]));
    return { teacherMap, schoolMap };
  }, [db.teachers, db.schools]);

  const enriched = useMemo(() => {
    return db.subscriptions.map((sub) => {
      const teacher = lookups.teacherMap.get(sub.teacherCode);
      const schoolCode = teacher?.schoolCode ?? '';
      const schoolName = schoolCode ? lookups.schoolMap.get(schoolCode) ?? schoolCode : '—';
      const { status, daysRemaining } = getSubscriptionStatus(sub.dateAcquired, sub.dateExpired);
      return {
        ...sub,
        teacherName: teacher?.teacherName ?? sub.teacherCode,
        schoolCode,
        schoolName,
        status,
        daysRemaining,
      };
    });
  }, [db.subscriptions, lookups]);

  const counts = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let expired = 0;
    let scheduled = 0;
    enriched.forEach((item) => {
      if (item.status === 'Active') active += 1;
      else if (item.status === 'Expiring Soon') expiring += 1;
      else if (item.status === 'Expired') expired += 1;
      else if (item.status === 'Scheduled') scheduled += 1;
    });
    return { total: enriched.length, active, expiring, expired, scheduled };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched
      .filter((item) => {
        if (schoolFilter !== 'ALL' && item.schoolCode !== schoolFilter) return false;
        if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
        if (!q) return true;
        return [item.subsCode, item.teacherCode, item.teacherName, item.schoolName]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [enriched, search, schoolFilter, statusFilter]);

  const pagination = usePagination(filtered, 10);
  const selection = useBulkSelection(pagination.paginatedItems, filtered);

  const modalTeachers = useMemo(() => {
    if (!formSchoolCode) return [];
    return db.teachers
      .filter((t) => t.schoolCode === formSchoolCode)
      .sort((a, b) => (a.status === 'Active' ? -1 : b.status === 'Active' ? 1 : a.teacherName.localeCompare(b.teacherName)));
  }, [db.teachers, formSchoolCode]);

  const handleSchoolChange = (nextSchool: string) => {
    setFormSchoolCode(nextSchool);
    const firstTeacher =
      db.teachers.find((t) => t.schoolCode === nextSchool && t.status === 'Active') ??
      db.teachers.find((t) => t.schoolCode === nextSchool);
    setTeacherCode(firstTeacher?.teacherCode ?? '');
    setFormError('');
  };

  const applyDurationPreset = (days: number) => {
    const base = dateAcquired || getTodayISO();
    setDateAcquired(base);
    setDateExpired(addDaysISO(base, days));
    setFormError('');
  };

  const openCreate = () => {
    const today = getTodayISO();
    setEditing(null);
    setSubsCode(generateCode('SUBS', getNextId(db.subscriptions)));
    setFormSchoolCode('');
    setTeacherCode('');
    setDateAcquired(today);
    setDateExpired(addDaysISO(today, 365));
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (sub: Subscription) => {
    const teacher = lookups.teacherMap.get(sub.teacherCode);
    setEditing(sub);
    setSubsCode(sub.subsCode);
    setFormSchoolCode(teacher?.schoolCode ?? '');
    setTeacherCode(sub.teacherCode);
    setDateAcquired(sub.dateAcquired);
    setDateExpired(sub.dateExpired);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subsCode.trim() || !formSchoolCode || !teacherCode || !dateAcquired || !dateExpired) {
      setFormError('All subscription fields are required.');
      return;
    }
    if (dateExpired < dateAcquired) {
      setFormError('Expiration date must be on or after the date acquired.');
      return;
    }
    const payload = {
      subsCode: subsCode.trim(),
      teacherCode,
      dateAcquired,
      dateExpired,
    };
    const res = editing ? updateSubscription(editing.id, payload) : addSubscription(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not save subscription.');
      return;
    }
    setModalOpen(false);
  };

  const handleExport = () => {
    exportToCSV(
      `teacher-subscriptions-${getTodayISO()}.csv`,
      ['Subscription Code', 'Teacher Code', 'Teacher Name', 'School', 'Date Acquired', 'Date Expired', 'Days Remaining', 'Status'],
      filtered.map((item) => [
        item.subsCode,
        item.teacherCode,
        item.teacherName,
        item.schoolName,
        item.dateAcquired,
        item.dateExpired,
        item.daysRemaining,
        item.status,
      ])
    );
    notify('success', 'CSV exported', `${filtered.length} subscription record(s) downloaded.`);
  };

  const STATUS_TABS: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'ALL', label: 'All', count: counts.total },
    { key: 'Active', label: 'Active', count: counts.active },
    { key: 'Expiring Soon', label: 'Expiring Soon', count: counts.expiring },
    { key: 'Expired', label: 'Expired', count: counts.expired },
    { key: 'Scheduled', label: 'Scheduled', count: counts.scheduled },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subscription</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage teacher mobile application subscriptions, validity periods, and renewals.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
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
            Add Subscription
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Subscriptions</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Active (Mobile App)</p>
          <p className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {counts.active}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Expiring Soon</p>
          <p className="mt-2 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {counts.expiring}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Within 14 days</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Expired</p>
          <p className="mt-2 font-display text-2xl font-bold text-red-700 tabular-nums">
            {counts.expired}
          </p>
        </div>
      </div>

      {/* Filters & Status Tabs */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center flex-1">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                pagination.resetPage();
              }}
              placeholder="Search subscription code, teacher, or school..."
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

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 w-fit max-w-full">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusFilter(tab.key);
                pagination.resetPage();
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="h-8 w-8" />}
          title="No subscriptions found"
          description="Create a subscription record to manage teacher access for the mobile application."
          actionLabel="Add Subscription"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={selection.selectedCount}
            totalFilteredCount={filtered.length}
            onSelectAllFiltered={() => selection.selectIds(filtered.map((item) => item.id))}
            onClear={selection.clearSelection}
            onDelete={() => setConfirmBulkDelete(true)}
            deleteLabel="Delete Subscriptions"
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
                      ariaLabel="Select all subscriptions on this page"
                    />
                  </th>
                  <th className="px-5 py-3">Subscription Code</th>
                  <th className="px-5 py-3">Teacher</th>
                  <th className="px-5 py-3">Date Acquired</th>
                  <th className="px-5 py-3">Date Expired</th>
                  <th className="px-5 py-3 text-right">Days Left</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pagination.paginatedItems.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50/70 ${selection.isSelected(item.id) ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selection.isSelected(item.id)}
                        onChange={() => selection.toggleOne(item.id)}
                        aria-label={`Select ${item.subsCode}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {item.subsCode}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{item.teacherName}</p>
                      <p className="text-xs text-slate-500">
                        {item.schoolName} · <span className="font-mono">{item.teacherCode}</span>
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {formatDateShort(item.dateAcquired)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {formatDateShort(item.dateExpired)}
                    </td>
                    <td
                      className={`px-5 py-3.5 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                        item.daysRemaining < 0
                          ? 'text-red-700'
                          : item.daysRemaining <= 14
                            ? 'text-amber-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {item.daysRemaining < 0
                        ? `${Math.abs(item.daysRemaining)}d ago`
                        : `${item.daysRemaining}d`}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusText status={item.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => renewSubscription(item.id, 365)}
                        className="mr-2 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                        title="Extend subscription by 1 year"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Renew +1 Yr
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        aria-label={`Edit ${item.subsCode}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(item)}
                        className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                        aria-label={`Delete ${item.subsCode}`}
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

      {/* Add/Edit Subscription Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Subscription' : 'Add Subscription'}
        description="Assign teacher access dates. Select a school first to filter teachers."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">Subscription Code</label>
            <input
              type="text"
              value={subsCode}
              onChange={(e) => setSubsCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">1. School</label>
              <select
                value={formSchoolCode}
                onChange={(e) => handleSchoolChange(e.target.value)}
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
                value={teacherCode}
                disabled={!formSchoolCode || modalTeachers.length === 0}
                onChange={(e) => setTeacherCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                required
              >
                <option value="">
                  {!formSchoolCode
                    ? 'Select a school first...'
                    : modalTeachers.length === 0
                      ? 'No teachers in this school'
                      : 'Select a teacher...'}
                </option>
                {modalTeachers.map((t) => (
                  <option key={t.id} value={t.teacherCode}>
                    {t.teacherName} ({t.teacherCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Date Acquired</label>
              <input
                type="date"
                value={dateAcquired}
                onChange={(e) => setDateAcquired(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Date Expired</label>
              <input
                type="date"
                value={dateExpired}
                onChange={(e) => setDateExpired(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-600">Quick Duration Presets</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[
                { label: '+30 Days', days: 30 },
                { label: '+6 Months', days: 180 },
                { label: '+1 Year', days: 365 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyDurationPreset(preset.days)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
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
              disabled={!formSchoolCode || !teacherCode}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              {editing ? 'Save Changes' : 'Create Subscription'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Subscription"
        message={`Delete subscription "${pendingDelete?.subsCode}"? This will immediately revoke the access window recorded under this entry.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteSubscription(pendingDelete.id);
            if (!res.ok) notify('error', 'Cannot delete subscription', res.error);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete Selected Subscriptions"
        message={`Delete ${selection.selectedCount} selected subscription(s)? This action cannot be undone.`}
        confirmLabel={`Delete (${selection.selectedCount})`}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={() => {
          bulkDeleteSubscriptions(selection.getSelectedArray());
          selection.clearSelection();
          setConfirmBulkDelete(false);
        }}
      />
    </div>
  );
}
