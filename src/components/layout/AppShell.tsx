import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarCheck2,
  CalendarRange,
  ClipboardCheck,
  Database,
  FileBarChart2,
  GraduationCap,
  HardDrive,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  RotateCcw,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { PageId } from '../../types/schema';
import { getInitials } from '../../utils/formatters';
import { AdminUsersModal } from '../ui/AdminUsersModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatabaseSettingsModal } from '../ui/DatabaseSettingsModal';
import { ErdModal } from '../ui/ErdModal';

interface NavGroup {
  label: string;
  items: { id: PageId; label: string; icon: React.ElementType }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Academic Records',
    items: [
      { id: 'schools', label: 'School', icon: Building2 },
      { id: 'school_years', label: 'School Year', icon: CalendarRange },
      { id: 'sections', label: 'Section', icon: Layers },
      { id: 'subjects', label: 'Subject', icon: BookOpen },
      { id: 'teachers', label: 'Teacher', icon: UserCog },
      { id: 'students', label: 'Student', icon: GraduationCap },
      { id: 'classes', label: 'Class', icon: CalendarCheck2 },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'subscriptions', label: 'Subscription', icon: KeyRound },
      { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
      { id: 'reports', label: 'Reports', icon: FileBarChart2 },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard',
  schools: 'School',
  school_years: 'School Year',
  sections: 'Section',
  subjects: 'Subject',
  teachers: 'Teacher',
  students: 'Student',
  classes: 'Class',
  subscriptions: 'Subscription',
  attendance: 'Attendance',
  reports: 'Reports',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { db, currentUser, authStatus, activePage, setActivePage, logout, resetDemoData } =
    useAppData();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showErd, setShowErd] = useState(false);
  const [showAdmins, setShowAdmins] = useState(false);
  const [showDatabase, setShowDatabase] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const activeSchoolYear = db.school_years.find((sy) => sy.status === 'Active');

  const handleSelectPage = (page: PageId) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-[252px] flex-col bg-slate-900 text-slate-200 transition-transform duration-200 ease-out lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <button
            type="button"
            onClick={() => handleSelectPage('dashboard')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <CalendarCheck2 className="h-4.5 w-4.5" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-white">
              Smart Attendance
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectPage(item.id)}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-blue-400' : 'text-slate-400'
                          }`}
                        />
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          <div className="border-t border-slate-800 pt-4">
            <ul className="space-y-0.5">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setShowAdmins(true);
                    setSidebarOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Users className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Admin Users</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setShowDatabase(true);
                    setSidebarOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <HardDrive className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Database ({authStatus.activeDriver === 'mysql' ? 'MySQL' : 'JSON'})</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setShowErd(true);
                    setSidebarOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Database className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Schema Reference</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(true);
                    setSidebarOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Reset Sample Data</span>
                </button>
              </li>
            </ul>
          </div>
        </nav>

        {/* Signed-in admin profile footer */}
        <div className="border-t border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-white">
              {getInitials(currentUser?.completeName ?? 'Admin')}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {currentUser?.completeName ?? 'Administrator'}
              </p>
              <p className="truncate text-xs text-slate-400">
                {currentUser?.role ?? 'Admin'} · {currentUser?.username}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors shrink-0"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-[252px]">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                Smart Attendance
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {PAGE_TITLES[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {activeSchoolYear && (
              <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap tabular-nums">
                SY {activeSchoolYear.schoolYear}
              </span>
            )}
            {activePage !== 'attendance' && (
              <button
                type="button"
                onClick={() => setActivePage('attendance')}
                className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                Take Attendance
              </button>
            )}
          </div>
        </header>

        <main className="print-container mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      <ErdModal open={showErd} onClose={() => setShowErd(false)} />
      <AdminUsersModal open={showAdmins} onClose={() => setShowAdmins(false)} />
      <DatabaseSettingsModal open={showDatabase} onClose={() => setShowDatabase(false)} />
      <ConfirmDialog
        open={confirmReset}
        title="Reset Sample Data"
        message="This will replace all current schools, students, classes, and attendance records in the active database with the original sample dataset."
        confirmLabel="Reset Data"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          void resetDemoData();
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
