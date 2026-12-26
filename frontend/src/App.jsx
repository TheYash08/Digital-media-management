import React, { useState, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useTheme } from './utils/theme';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';

// Layout & Common Components (Loaded immediately for fast shell rendering)
import Header from './components/common/Header';
import Sidebar from './components/common/Sidebar';
import MobileNav from './components/common/MobileNav';
import Toast from './components/common/Toast';
import OfflineBanner from './components/common/OfflineBanner';
import ConfirmEmailBanner from './components/common/ConfirmEmailBanner';
import PageGuard from './components/common/PageGuard';
import { isMedia } from './components/common/navigation';
import SectionTabs from './components/common/SectionTabs';
import { ConfirmHost } from './components/ui/dialog';
import TaskCreateModal from './components/tasks/TaskCreateModal';

// Code-split pages for high performance and fast initial load
// Public site
const HomePage = lazy(() => import('./marketing/pages/HomePage'));
const ProblemPage = lazy(() => import('./marketing/pages/ProblemPage'));
const SolutionPage = lazy(() => import('./marketing/pages/SolutionPage'));
const GetProductPage = lazy(() => import('./marketing/pages/GetProductPage'));
const PricingPage = lazy(() => import('./marketing/pages/PricingPage'));
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const SignupPage = lazy(() => import('./pages/auth/SignupPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const ConfirmEmailPage = lazy(() => import('./pages/auth/ConfirmEmailPage'));
const JoinPage = lazy(() => import('./pages/auth/JoinPage'));
const Dashboard = lazy(() => import('./pages/home/Dashboard'));
const TasksPage = lazy(() => import('./pages/tasks/TasksPage'));
const TeamPage = lazy(() => import('./pages/team/TeamPage'));
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage'));
const ClientsPage = lazy(() => import('./pages/clients/ClientsPage'));
const BulkCreatePage = lazy(() => import('./pages/tasks/BulkCreatePage'));
const ImportPage = lazy(() => import('./pages/tasks/ImportPage'));
const CalendarPage = lazy(() => import('./pages/calendar/CalendarPage'));
const ClientCalendarPage = lazy(() => import('./pages/calendar/ClientCalendarPage'));
const ClientDetailPage = lazy(() => import('./pages/clients/ClientDetailPage'));
const FilesPage = lazy(() => import('./pages/files/FilesPage'));
const AttendancePage = lazy(() => import('./pages/attendance/AttendancePage'));
const PayrollPage = lazy(() => import('./pages/payroll/PayrollPage'));
const FinancePage = lazy(() => import('./pages/finance/FinancePage'));
const PayslipPage = lazy(() => import('./pages/payroll/PayslipPage'));
const StoragePage = lazy(() => import('./pages/storage/StoragePage'));
const IntegrationsPage = lazy(() => import('./pages/settings/IntegrationsPage'));
const ProjectPage = lazy(() => import('./pages/review/ProjectPage'));
const ItemPage = lazy(() => import('./pages/review/ItemPage'));
const ReviewsPage = lazy(() => import('./pages/review/ReviewsPage'));
const ClientReviewPage = lazy(() => import('./pages/review/ClientReviewPage'));

// Lightweight page loader fallback
const Spinner = () => <div className="w-7 h-7 rounded-full border-2 border-purple/20 border-t-purple animate-spin" role="status" aria-label="Loading" />;
const PageLoader = () => <div className="min-h-[50vh] flex items-center justify-center"><Spinner /></div>;

const FullLoader = () => <div className="min-h-screen flex items-center justify-center"><Spinner /></div>;
// For pages without the menu around them, and anything the inner guard misses.
const SiteGuard = ({ children }) => <PageGuard resetKey={useLocation().pathname} fallback={<FullLoader />}>{children}</PageGuard>;

// Authenticated Layout Wrapper
const AppLayout = ({ children }) => {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const { isOwner, isManager } = useAuth();
  const { scope } = useTheme();

  // "N" opens a new task from anywhere (not while typing in a field).
  React.useEffect(() => {
    if (!isOwner && !isManager) return undefined;
    const onKey = (e) => {
      if (e.key !== 'n' && e.key !== 'N') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], .fixed.inset-0.z-50')) return;
      e.preventDefault();
      setIsCreateModalOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOwner, isManager]);

  // Tasks, Clients, Files and Reviews use the whole width and scroll inside their own columns.
  const { pathname } = useLocation();
  const wide = pathname === '/calendar';
  const full = pathname === '/tasks' || pathname === '/clients' || isMedia(pathname);

  return (
    <div className={`${scope} min-h-screen flex`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[90] btn-ink">Skip to content</a>
      <Sidebar />

      <div className={`flex-1 min-w-0 flex flex-col ${full ? 'lg:h-dvh' : ''}`}>
        <OfflineBanner />
        <ConfirmEmailBanner />
        <Header />
        <main id="main" className={full
          ? 'flex-1 min-h-0 min-w-0 pb-[calc(60px+env(safe-area-inset-bottom))] lg:pb-0 lg:overflow-hidden'
          : `flex-1 px-4 sm:px-6 lg:px-10 pt-5 lg:pt-8 pb-24 lg:pb-12 min-w-0 ${wide ? '' : 'max-w-[1240px]'} w-full mx-auto overflow-x-clip`}>
          {!full && <SectionTabs />}
          <PageGuard resetKey={pathname} fallback={<PageLoader />}>
            <Suspense fallback={<PageLoader />}>
              {children}
            </Suspense>
          </PageGuard>
        </main>
      </div>

      <MobileNav />
      <Toast />

      {/* Global Task Creation Modal for Managers & Owner */}
      {isCreateModalOpen && (
        <TaskCreateModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onTaskCreated={() => {
            window.dispatchEvent(new CustomEvent('task-created'));
          }}
        />
      )}
    </div>
  );
};

// Route Guard
const ProtectedRoute = ({ children, allowedRoles, bare = false }) => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { scope } = useTheme();

  if (isLoading) {
    return (
      <div className={`${scope} min-h-screen bg-page flex items-center justify-center`}><Spinner /></div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return bare ? children : <AppLayout>{children}</AppLayout>;
};

// Dynamic Role-based Dashboard Switcher
const DashboardRouter = () => {
  const { isOwner, isManager } = useAuth();
  const [createModalOpen, setCreateModalOpen] = useState(false);

  return (
    <>
      {isOwner || isManager
        ? <Dashboard onOpenCreateTask={() => setCreateModalOpen(true)} />
        // Team members only see their own work, so their home is the task list.
        : <Navigate to="/tasks" replace />}

      {createModalOpen && (
        <TaskCreateModal
          isOpen={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          onTaskCreated={() => {
            window.dispatchEvent(new CustomEvent('task-created'));
          }}
        />
      )}
    </>
  );
};

function App() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <ConfirmHost />
        <BrowserRouter>
          <SiteGuard>
          <Suspense fallback={<FullLoader />}>
            <Routes>
              {/* Public site */}
              <Route path="/" element={<HomePage />} />
              <Route path="/problem" element={<ProblemPage />} />
              <Route path="/solution" element={<SolutionPage />} />
              <Route path="/product" element={<GetProductPage />} />
              <Route path="/pricing" element={<PricingPage />} />

              {/* Public Auth Route */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/confirm-email" element={<ConfirmEmailPage />} />
              <Route path="/join/:token" element={<JoinPage />} />
              {/* Client review links: no account needed */}
              <Route path="/r/:token" element={<ClientReviewPage />} />
              <Route path="/c/:token" element={<ClientCalendarPage />} />

              {/* Protected Routes */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardRouter />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/tasks"
                element={
                  <ProtectedRoute>
                    <TasksPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/reviews"
                element={
                  <ProtectedRoute>
                    <ReviewsPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/reviews/item/:itemId"
                element={
                  <ProtectedRoute bare>
                    <ItemPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/reviews/:projectId"
                element={
                  <ProtectedRoute>
                    <ProjectPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/reviews/:projectId/f/:folderId"
                element={
                  <ProtectedRoute>
                    <ProjectPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/files"
                element={
                  <ProtectedRoute>
                    <FilesPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/tasks/import" element={<ProtectedRoute allowedRoles={['owner', 'manager']}><ImportPage what="tasks" /></ProtectedRoute>} />
              <Route path="/calendar" element={<ProtectedRoute allowedRoles={['owner', 'manager']}><CalendarPage /></ProtectedRoute>} />
              <Route path="/calendar/import" element={<ProtectedRoute allowedRoles={['owner', 'manager']}><ImportPage what="posts" /></ProtectedRoute>} />
              <Route path="/attendance" element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
              <Route path="/payroll" element={<ProtectedRoute allowedRoles={['owner']}><PayrollPage /></ProtectedRoute>} />
              <Route path="/settings/integrations" element={<ProtectedRoute allowedRoles={['owner']}><IntegrationsPage /></ProtectedRoute>} />
              <Route path="/storage" element={<ProtectedRoute allowedRoles={['owner']}><StoragePage /></ProtectedRoute>} />
              <Route path="/payslips/:id" element={<ProtectedRoute bare><PayslipPage /></ProtectedRoute>} />
              <Route path="/finance" element={<ProtectedRoute allowedRoles={['owner']}><FinancePage /></ProtectedRoute>} />

              <Route
                path="/tasks/bulk"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'manager']}>
                    <BulkCreatePage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/team"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'manager']}>
                    <TeamPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/clients"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <ClientsPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/clients/:id"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <ClientDetailPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/notifications"
                element={
                  <ProtectedRoute>
                    <NotificationsPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />

              {/* Catch-all redirect */}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
          </SiteGuard>
        </BrowserRouter>
      </NotificationProvider>
    </AuthProvider>
  );
}

export default App;

