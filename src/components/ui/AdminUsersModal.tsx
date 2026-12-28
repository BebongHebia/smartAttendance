import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { AdminUser } from '../../types/schema';
import { generateCode, getNextId } from '../../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { Pagination, usePagination } from './Pagination';

interface AdminUsersModalProps {
  open: boolean;
  onClose: () => void;
}

export function AdminUsersModal({ open, onClose }: AdminUsersModalProps) {
  const { db, currentUser, addUser, updateUser, deleteUser } = useAppData();
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AdminUser | null>(null);

  const [userCode, setUserCode] = useState('');
  const [completeName, setCompleteName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminUser['role']>('Admin');
  const [error, setError] = useState('');
  const usersPagination = usePagination(db.users, 5);

  const openCreate = () => {
    setEditing(null);
    setUserCode(generateCode('USR', getNextId(db.users)));
    setCompleteName('');
    setUsername('');
    setPassword('');
    setRole('Admin');
    setError('');
    setShowForm(true);
  };

  const openEdit = (user: AdminUser) => {
    setEditing(user);
    setUserCode(user.userCode);
    setCompleteName(user.completeName);
    setUsername(user.username);
    setPassword('');
    setRole(user.role);
    setError('');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeName.trim() || !username.trim() || !userCode.trim()) {
      setError('All required fields must be filled out.');
      return;
    }
    if (!editing && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    const res = editing
      ? await updateUser(editing.id, {
          userCode,
          completeName,
          username,
          role,
          password: password || undefined,
        })
      : await addUser({ userCode, completeName, username, password, role });

    if (!res.ok) {
      setError(res.error ?? 'Could not save user.');
      return;
    }
    setShowForm(false);
    setError('');
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Admin Accounts"
        description="Manage authorized administrators with access to Smart Attendance."
        maxWidthClass="max-w-2xl"
      >
        {!showForm ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500 tabular-nums">
                {db.users.length} registered account{db.users.length === 1 ? '' : 's'}
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Admin
              </button>
            </div>

            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            )}

            <div className="overflow-hidden rounded-lg border border-slate-200">
              <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Complete Name</th>
                    <th className="px-4 py-2.5">Username</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {usersPagination.paginatedItems.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {u.userCode}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {u.completeName}
                        {currentUser?.id === u.id && (
                          <span className="ml-2 text-xs font-normal text-slate-400">· Current</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{u.username}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{u.role}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="inline-flex items-center rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                          aria-label={`Edit ${u.completeName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(u)}
                          disabled={currentUser?.id === u.id}
                          className="ml-1 inline-flex items-center rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          aria-label={`Delete ${u.completeName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <Pagination
                currentPage={usersPagination.page}
                totalItems={usersPagination.totalItems}
                pageSize={usersPagination.pageSize}
                onPageChange={usersPagination.setPage}
                compact
              />
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">User Code</label>
                <input
                  type="text"
                  value={userCode}
                  onChange={(e) => setUserCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as AdminUser['role'])}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="Admin">Admin</option>
                  <option value="Super Admin">Super Admin</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Complete Name</label>
                <input
                  type="text"
                  value={completeName}
                  onChange={(e) => setCompleteName(e.target.value)}
                  placeholder="e.g. Maria Reyes"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {editing ? 'New Password (optional)' : 'Password'}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editing ? 'Leave blank to keep current' : 'Min. 6 characters'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  required={!editing}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setError('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                {editing ? 'Save Changes' : 'Create Admin'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Admin Account"
        message={`Remove administrator "${pendingDelete?.completeName}"? They will no longer be able to sign in.`}
        confirmLabel="Delete Account"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            void deleteUser(pendingDelete.id).then((res) => {
              if (!res.ok) setError(res.error ?? 'Could not delete user.');
            });
          }
          setPendingDelete(null);
        }}
      />
    </>
  );
}
