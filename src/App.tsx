/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { LoginView } from './components/auth/LoginView';
import { AppShell } from './components/layout/AppShell';
import { ToastContainer } from './components/ui/ToastContainer';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import { AttendancePage } from './pages/AttendancePage';
import { ClassesPage } from './pages/ClassesPage';
import { DashboardPage } from './pages/DashboardPage';
import { ReportsPage } from './pages/ReportsPage';
import { SchoolYearsPage } from './pages/SchoolYearsPage';
import { SchoolsPage } from './pages/SchoolsPage';
import { SectionsPage } from './pages/SectionsPage';
import { StudentsPage } from './pages/StudentsPage';
import { SubjectsPage } from './pages/SubjectsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { TeachersPage } from './pages/TeachersPage';

function SmartAttendanceWorkspace() {
  const { currentUser, activePage, authStatus } = useAppData();

  if (authStatus.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-blue-700" />
          <p className="mt-3 text-sm font-medium text-slate-600">Restoring session...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginView />
        <ToastContainer />
      </>
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'schools':
        return <SchoolsPage />;
      case 'students':
        return <StudentsPage />;
      case 'sections':
        return <SectionsPage />;
      case 'school_years':
        return <SchoolYearsPage />;
      case 'subjects':
        return <SubjectsPage />;
      case 'teachers':
        return <TeachersPage />;
      case 'classes':
        return <ClassesPage />;
      case 'subscriptions':
        return <SubscriptionsPage />;
      case 'attendance':
        return <AttendancePage />;
      case 'reports':
        return <ReportsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <AppShell>{renderPage()}</AppShell>
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <AppDataProvider>
      <SmartAttendanceWorkspace />
    </AppDataProvider>
  );
}
