import React, { useEffect, useState } from 'react';
import { CalendarCheck2, Database, Lock, UserPlus } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';

export function LoginView() {
  const { authStatus, login, setupDefaultAdmin } = useAppData();

  const [username, setUsername] = useState(authStatus.defaultAdminUsername || 'admin');
  const [completeName, setCompleteName] = useState(
    authStatus.defaultAdminName || 'System Administrator'
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setUsername(authStatus.defaultAdminUsername || 'admin');
    setCompleteName(authStatus.defaultAdminName || 'System Administrator');
  }, [authStatus.defaultAdminUsername, authStatus.defaultAdminName]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    const res = await login(username, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Unable to sign in.');
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    const res = await setupDefaultAdmin({ username, completeName, password });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Unable to create default admin user.');
    }
  };

  if (authStatus.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <p className="text-sm text-slate-500">Connecting to Smart Attendance...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
            <CalendarCheck2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Smart Attendance
            </h1>
            <p className="text-xs text-slate-500">
              {authStatus.needsSetup ? 'Initial Default Admin Setup' : 'Administrator Console'}
            </p>
          </div>
        </div>

        {authStatus.needsSetup ? (
          <form onSubmit={handleSetup} className="mt-7 space-y-4">
            <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-800">
              Set a password for the default administrator account to secure this workspace.
            </p>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="setup-name" className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                id="setup-name"
                type="text"
                value={completeName}
                onChange={(e) => setCompleteName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>

            <div>
              <label htmlFor="setup-username" className="block text-xs font-semibold text-slate-700">
                Default Admin Username
              </label>
              <input
                id="setup-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>

            <div>
              <label htmlFor="setup-password" className="block text-xs font-semibold text-slate-700">
                Choose Admin Password
              </label>
              <input
                id="setup-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>

            <div>
              <label htmlFor="setup-confirm" className="block text-xs font-semibold text-slate-700">
                Confirm Password
              </label>
              <input
                id="setup-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Re-enter password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              {submitting ? 'Creating Admin...' : 'Create Default Admin & Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="mt-7 space-y-4">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="block text-xs font-semibold text-slate-700">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              <Lock className="h-4 w-4" />
              {submitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        )}

        <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <Database className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">
            Storage:{' '}
            <strong className="font-medium text-slate-700">
              {authStatus.activeDriver === 'mysql' ? 'MySQL' : 'JSON Datafile'}
            </strong>{' '}
            (<span className="font-mono">{authStatus.databaseName}</span>)
          </span>
        </div>
      </div>
    </div>
  );
}
