import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { useServerEvents } from './lib/events';
import { AppShell } from './components/layout/AppShell';
import { LoadingBlock } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { InstancesPage } from './pages/InstancesPage';
import { GroupsPage } from './pages/GroupsPage';
import { ProfilesPage } from './pages/ProfilesPage';
import { DistributionPage } from './pages/DistributionPage';
import { ManagementFilesPage } from './pages/ManagementFilesPage';
import { CommandsPage } from './pages/CommandsPage';
import { AuditsPage } from './pages/AuditsPage';
import { UploadsPage } from './pages/UploadsPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const { user, loading } = useAuth();
  useServerEvents(Boolean(user));

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <LoadingBlock label="正在载入集控平台…" />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/instances" element={<InstancesPage />} />
        <Route path="/groups" element={<GroupsPage />} />
        <Route path="/profiles" element={<ProfilesPage />} />
        <Route path="/distribution" element={<DistributionPage />} />
        <Route path="/management-files" element={<ManagementFilesPage />} />
        <Route path="/commands" element={<CommandsPage />} />
        <Route path="/audits" element={<AuditsPage />} />
        <Route path="/uploads" element={<UploadsPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
