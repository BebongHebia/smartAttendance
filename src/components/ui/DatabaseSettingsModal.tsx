import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  RefreshCw,
  Server,
  Trash2,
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

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Not yet synced';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString();
}

export function DatabaseSettingsModal({ open, onClose }: DatabaseSettingsModalProps) {
  const {
    authStatus,
    refreshDbStatus,
    testMysqlConnection,
    switchDatabaseDriver,
    syncDatabases,
    downloadMysqlBackup,
    downloadJsonMirror,
    deleteAllData,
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
  const [backupFallbackPrompt, setBackupFallbackPrompt] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearText, setClearText] = useState('');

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
      setBackupFallbackPrompt(false);
      setShowClearConfirm(false);
      setClearText('');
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

  const handleDownloadMysql = async (allowFallback = false) => {
    setBusy(true);
    setBackupFallbackPrompt(false);
    const res = await downloadMysqlBackup(allowFallback);
    setBusy(false);
    if (!res.ok) {
      if (res.mysqlUnavailable) {
        setBackupFallbackPrompt(true);
        notify('info', 'MySQL unreachable', 'You can export a MySQL-compatible .sql file from the JSON mirror instead.');
      } else {
        notify('error', 'Backup failed', res.error);
      }
      return;
    }
    await loadStatus();
  };

  const handleDownloadJson = async () => {
    setBusy(true);
    const res = await downloadJsonMirror();
    setBusy(false);
    if (!res.ok) {
      notify('error', 'Download failed', res.error);
      return;
    }
    await loadStatus();
  };

  const handleConfirmClearAll = async () => {
    if (clearText.trim() !== 'DELETE') return;
    setBusy(true);
    const res = await deleteAllData();
    setBusy(false);
    if (res.ok) {
      setShowClearConfirm(false);
      setClearText('');
      await loadStatus();
    }
  };

  const activeDriver = status?.activeDriver ?? authStatus.activeDriver;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dual Database & Backups"
      description="Manage MySQL primary storage, automatic JSON file mirroring, SQL backups, and data reset."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Dual Sync Architecture Summary: MySQL Database -> JSON File */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Server className="h-4 w-4 text-blue-700" />
              <span>MySQL Database</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <FileJson className="h-4 w-4 text-emerald-700" />
              <span>JSON Mirror File</span>
            </div>
            <span className="font-mono text-[11px] text-slate-600 tabular-nums">
              {status?.totalRecords ?? 0} records
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            When MySQL is active, every save, reset, and deletion automatically mirrors straight into{' '}
            <span className="font-mono text-[11px] text-slate-800">
              {status?.json.filePath ?? 'data/smart_attendance.json'}
            </span>{' '}
            so the JSON file always relies on MySQL.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 tabular-nums">
            <span>Last JSON sync: {formatTimestamp(status?.lastJsonMirrorAt ?? null)}</span>
            <span>File size: {formatBytes(status?.json.sizeBytes ?? 0)}</span>
          </div>
          {status?.lastMirrorError && (
            <p className="mt-1.5 text-[11px] text-red-700">Mirror error: {status.lastMirrorError}</p>
          )}
        </div>

        {/* Driver selector cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              Primary localhost MySQL server. Automatically creates all 14 tables and mirrors updates to JSON.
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
                  <p className="text-sm font-semibold text-slate-900">JSON Mirror File</p>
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
              Mirrored JSON copy derived from MySQL. Also serves as fallback when localhost MySQL is offline.
            </p>
            <button
              type="button"
              disabled={busy || activeDriver === 'json'}
              onClick={() => void handleSwitch('json')}
              className="mt-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              {activeDriver === 'json' ? 'Currently Active' : 'Use JSON File'}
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

        {/* Backup & Downloads */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">Backup &amp; Downloads</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Download a full MySQL restore script (<span className="font-mono">.sql</span>) or the mirrored JSON datafile (<span className="font-mono">.json</span>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadMysql(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download MySQL Backup (.sql)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadJson()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <FileJson className="h-3.5 w-3.5" />
              Download JSON Mirror (.json)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSync('mysql-to-json')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync MySQL → JSON
            </button>
          </div>

          {backupFallbackPrompt && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>Localhost MySQL is unreachable right now. Export a MySQL-compatible .sql file from the JSON mirror?</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDownloadMysql(true)}
                className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Export .sql from JSON
              </button>
            </div>
          )}
        </div>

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

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSync('json-to-mysql')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Import JSON → MySQL
            </button>
          </div>

          <p className="text-[11px] text-slate-500">
            For localhost setup, set <span className="font-mono">MYSQL_HOST</span>,{' '}
            <span className="font-mono">MYSQL_PORT</span>, <span className="font-mono">MYSQL_USER</span>,{' '}
            <span className="font-mono">MYSQL_PASSWORD</span>, and{' '}
            <span className="font-mono">MYSQL_DATABASE=smar_attendance_db</span> in your{' '}
            <span className="font-mono">.env</span> file. A standalone schema is included at{' '}
            <span className="font-mono">database/smar_attendance_db.sql</span>.
          </p>
        </div>

        {/* Danger Zone: Delete All Data */}
        <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 text-red-700 shrink-0" />
              <div>
                <h3 className="text-xs font-semibold text-red-900">Delete All Data</h3>
                <p className="mt-0.5 text-xs text-red-800/80">
                  Permanently removes all schools, school years, sections, subjects, teachers, subscriptions, students, classes, and attendance records. Admin login accounts are kept.
                </p>
              </div>
            </div>
            {!showClearConfirm && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowClearConfirm(true);
                  setClearText('');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All Data
              </button>
            )}
          </div>

          {showClearConfirm && (
            <div className="space-y-3 border-t border-red-200 pt-3">
              <p className="text-xs font-medium text-red-900">
                Type <span className="font-mono font-bold">DELETE</span> to confirm clearing all records
                {activeDriver === 'mysql' ? ' in MySQL and its JSON mirror' : ''}.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={clearText}
                  onChange={(e) => setClearText(e.target.value)}
                  placeholder="Type DELETE"
                  className="w-full sm:max-w-[200px] rounded-lg border border-red-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-red-600 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || clearText.trim() !== 'DELETE'}
                    onClick={() => void handleConfirmClearAll()}
                    className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-40 disabled:pointer-events-none"
                  >
                    Confirm Delete All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowClearConfirm(false);
                      setClearText('');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

