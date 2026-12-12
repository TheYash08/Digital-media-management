import React, { useState, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';

// Layout & Common Components (Loaded immediately for fast shell rendering)
import Header from './components/common/Header';
import Sidebar from './components/common/Sidebar';
import MobileNav from './components/common/MobileNav';
import Toast from './components/common/Toast';
import OfflineBanner from './components/common/OfflineBanner';
import PwaInstallBanner from './components/common/PwaInstallBanner';
import TaskCreateModal from './components/tasks/TaskCreateModal';

// Code-split pages for high performance and fast initial load
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const SignupPage = lazy(() => import('./pages/auth/SignupPage'));
const OwnerDashboard = lazy(() => import('./pages/owner/OwnerDashboard'));
const ManagerDashboard = lazy(() => import('./pages/manager/ManagerDashboard'));
const ApprovalsPage = lazy(() => import('./pages/manager/ApprovalsPage'));
const EmployeeDashboard = lazy(() => import('./pages/employee/EmployeeDashboard'));
const TasksPage = lazy(() => import('./pages/tasks/TasksPage'));
const TeamPage = lazy(() => import('./pages/team/TeamPage'));
const AnalyticsPage = lazy(() => import('./pages/analytics/AnalyticsPage'));
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage'));
const ClientsPage = lazy(() => import('./pages/clients/ClientsPage'));
const BulkCreatePage = lazy(() => import('./pages/tasks/BulkCreatePage'));
const ClientDetailPage = lazy(() => import('./pages/clients/ClientDetailPage'));

// Lightweight page loader fallback
const PageLoader = () => (
  <div className="min-h-[50vh] flex flex-col items-center justify-center p-8 space-y-3">
    <div className="w-8 h-8 rounded-full border-2 border-brand-dark/20 border-t-brand-dark animate-spin" />
    <span className="text-xs font-semibold text-slate-400 animate-pulse">Loading view...</span>
  </div>
);

// Authenticated Layout Wrapper
const AppLayout = ({ children }) => {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F7F8] flex flex-col text-[#111111]">
      <OfflineBanner />
      <PwaInstallBanner />
      <Header />

      <div className="flex-1 flex w-full">
        <Sidebar onOpenCreateTask={() => setIsCreateModalOpen(true)} />
        <main className="flex-1 p-4 sm:p-6 lg:p-7 pb-20 lg:pb-7 min-w-0 max-w-full overflow-x-hidden">
          <Suspense fallback={<PageLoader />}>
            {children}
          </Suspense>
        </main>
      </div>

      <MobileNav onOpenCreateTask={() => setIsCreateModalOpen(true)} />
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
const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] space-y-3">
        <div className="w-9 h-9 rounded-full border-2 border-brand-dark/20 border-t-brand-dark animate-spin" />
        <span className="text-xs font-semibold text-slate-400">Initializing Obsidian Media...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <AppLayout>{children}</AppLayout>;
};

// Dynamic Role-based Dashboard Switcher
const DashboardRouter = () => {
  const { isOwner, isManager } = useAuth();
  const [createModalOpen, setCreateModalOpen] = useState(false);

  return (
    <>
      {isOwner ? (
        <OwnerDashboard onOpenCreateTask={() => setCreateModalOpen(true)} />
      ) : isManager ? (
        <ManagerDashboard onOpenCreateTask={() => setCreateModalOpen(true)} />
      ) : (
        <EmployeeDashboard />
      )}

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
        <BrowserRouter>
          <Suspense
            fallback={
              <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC]">
                <div className="w-8 h-8 rounded-full border-2 border-brand-dark/20 border-t-brand-dark animate-spin" />
              </div>
            }
          >
            <Routes>
              {/* Public Auth Route */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />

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
                path="/tasks/bulk"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'manager']}>
                    <BulkCreatePage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/approvals"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'manager']}>
                    <ApprovalsPage />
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
                path="/analytics"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'manager']}>
                    <AnalyticsPage />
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
        </BrowserRouter>
      </NotificationProvider>
    </AuthProvider>
  );
}

export default App;

