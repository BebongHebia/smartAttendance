import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Database,
  FileJson,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import {
  DatabaseDriver,
  DatabaseStatusInfo,
  useAppData,
} from '../../context/AppDataContext';
import { Modal } from './Modal';

interface DatabaseSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function DatabaseSettingsModal({ open, onClose }: DatabaseSettingsModalProps) {
  const {
    authStatus,
    refreshDbStatus,
    testMysqlConnection,
    switchDatabaseDriver,
    syncDatabases,
    notify,
  } = useAppData();

  const [status, setStatus] = useState<DatabaseStatusInfo | null>(null);
  const [loading, setLoading] = useState(false);

  const [host, setHost] = useState('localhost');
  const [port, setPort] = useState('3306');
  const [user, setUser] = useState('root');
  const [password, setPassword] = useState('');
  const [database, setDatabase] = useState('smar_attendance_db');
  const [syncOnSwitch, setSyncOnSwitch] = useState(true);

  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    version?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    const info = await refreshDbStatus();
    setLoading(false);
    if (info) {
      setStatus(info);
      setHost(info.mysql.host);
      setPort(String(info.mysql.port));
      setUser(info.mysql.user);
      setDatabase(info.mysql.database);
      setTestResult({
        ok: info.mysql.connected,
        message: info.mysql.message,
        version: info.mysql.version,
      });
    }
  };

  useEffect(() => {
    if (open) {
      setPassword('');
      void loadStatus();
    }
  }, [open]);

  const currentMysqlInput = () => ({
    host: host.trim() || 'localhost',
    port: Number(port) || 3306,
    user: user.trim() || 'root',
    password: password || undefined,
    database: database.trim() || 'smar_attendance_db',
  });

  const handleTest = async () => {
    setBusy(true);
    const res = await testMysqlConnection(currentMysqlInput());
    setTestResult(res);
    setBusy(false);
  };

  const handleSwitch = async (driver: DatabaseDriver) => {
    setBusy(true);
    const res = await switchDatabaseDriver(
      driver,
      syncOnSwitch,
      driver === 'mysql' ? currentMysqlInput() : undefined
    );
    setBusy(false);
    if (!res.ok) {
      notify('error', 'Switch failed', res.error);
      return;
    }
    await loadStatus();
  };

  const handleSync = async (direction: 'json-to-mysql' | 'mysql-to-json') => {
    setBusy(true);
    const res = await syncDatabases(direction, currentMysqlInput());
    setBusy(false);
    if (!res.ok) {
      notify('error', 'Sync failed', res.error);
      return;
    }
    await loadStatus();
  };

  const activeDriver = status?.activeDriver ?? authStatus.activeDriver;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dual Database Settings"
      description="Switch between the local JSON datafile and your localhost MySQL database."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Driver selector cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div
            className={`rounded-xl border p-4 ${
              activeDriver === 'json'
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <FileJson className="h-5 w-5 text-blue-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">JSON Datafile</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {status?.json.filePath ?? 'data/smart_attendance.json'}
                  </p>
                </div>
              </div>
              {activeDriver === 'json' && (
                <span className="text-[11px] font-semibold text-blue-700">Active</span>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Self-contained file storage. Ideal for preview environments or running without a local MySQL service.
            </p>
            <button
              type="button"
              disabled={busy || activeDriver === 'json'}
              onClick={() => void handleSwitch('json')}
              className="mt-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              {activeDriver === 'json' ? 'Currently Active' : 'Use JSON Datafile'}
            </button>
          </div>

          <div
            className={`rounded-xl border p-4 ${
              activeDriver === 'mysql'
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Server className="h-5 w-5 text-slate-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">MySQL Database</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {host}:{port} / {database}
                  </p>
                </div>
              </div>
              {activeDriver === 'mysql' && (
                <span className="text-[11px] font-semibold text-blue-700">Active</span>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Connects to your localhost MySQL server and automatically creates the 14 ERD tables if missing.
            </p>
            <button
              type="button"
              disabled={busy || activeDriver === 'mysql'}
              onClick={() => void handleSwitch('mysql')}
              className="mt-4 w-full rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              {activeDriver === 'mysql' ? 'Currently Active' : 'Switch to MySQL'}
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={syncOnSwitch}
            onChange={(e) => setSyncOnSwitch(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30"
          />
          Copy current records to the target database when switching
        </label>

        {/* MySQL connection settings */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-600" />
              <h3 className="text-xs font-semibold text-slate-900">MySQL Connection Details</h3>
            </div>
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading || busy}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Host</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Port</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Username</label>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Password {status?.mysql.hasPassword ? '(configured on server)' : ''}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={status?.mysql.hasPassword ? 'Leave blank to keep server password' : 'Enter MySQL password'}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600">Database Name</label>
              <input
                type="text"
                value={database}
                onChange={(e) => setDatabase(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {testResult && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                testResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>
                {testResult.message}
                {testResult.version ? ` (Server ${testResult.version})` : ''}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTest()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Test MySQL Connection
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSync('json-to-mysql')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                JSON → MySQL
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSync('mysql-to-json')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                MySQL → JSON
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            For localhost setup, set <span className="font-mono">MYSQL_HOST</span>,{' '}
            <span className="font-mono">MYSQL_PORT</span>, <span className="font-mono">MYSQL_USER</span>,{' '}
            <span className="font-mono">MYSQL_PASSWORD</span>, and{' '}
            <span className="font-mono">MYSQL_DATABASE=smar_attendance_db</span> in your{' '}
            <span className="font-mono">.env</span> file. A standalone SQL schema is also included at{' '}
            <span className="font-mono">database/smar_attendance_db.sql</span>.
          </p>
        </div>
      </div>
    </Modal>
  );
}
