import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { api } from './lib/api';
import { AppShell } from './components/layout/AppShell';
import { AuthPage, type AuthStatusPayload } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { AcademyPage } from './pages/AcademyPage';
import { EceLabPage } from './pages/EceLabPage';
import { MentorPage } from './pages/MentorPage';
import { SkillsPage } from './pages/SkillsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { HackathonsPage } from './pages/HackathonsPage';
import { WorkshopsPage } from './pages/WorkshopsPage';
import { NetworkingPage } from './pages/NetworkingPage';
import { CareerPage } from './pages/CareerPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { GoalsPage } from './pages/GoalsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { EmailsPage } from './pages/EmailsPage';
import { NexusAiPage } from './pages/NexusAiPage';
import { PublicProfilePage } from './pages/PublicProfilePage';
import { SkeletonBlock } from './components/ui/Primitives';

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen nexus-backdrop p-8 max-w-5xl mx-auto space-y-4">
        <SkeletonBlock className="h-16" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <AuthPage />;
}

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  useEffect(() => {
    if (user) {
      setStatusLoading(false);
      return;
    }
    setStatusLoading(true);
    api
      .get<AuthStatusPayload>('/api/auth/status')
      .then(setAuthStatus)
      .catch(() => setAuthStatus(null))
      .finally(() => setStatusLoading(false));
  }, [user]);

  if (loading || (!user && statusLoading)) {
    return (
      <div className="min-h-screen nexus-backdrop p-8 max-w-5xl mx-auto space-y-4">
        <SkeletonBlock className="h-16" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  if (!user) {
    // Public visitors arriving at `/` directly see the Owner's Read-Only Public Portfolio Preview
    if (location.pathname === '/' && authStatus?.dbConfigured && authStatus?.hasOwner && authStatus?.publicEnabled) {
      return <PublicProfilePage featured />;
    }
    return <AuthPage initialStatus={authStatus} />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/nexus-ai" element={<NexusAiPage />} />
        <Route path="/academy" element={<AcademyPage />} />
        <Route path="/ece-lab" element={<EceLabPage />} />
        <Route path="/mentor" element={<MentorPage />} />
        <Route path="/skills" element={<SkillsPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/hackathons" element={<HackathonsPage />} />
        <Route path="/workshops" element={<WorkshopsPage />} />
        <Route path="/networking" element={<NetworkingPage />} />
        <Route path="/career" element={<CareerPage />} />
        <Route path="/reviews" element={<ReviewsPage />} />
        <Route path="/goals" element={<GoalsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/emails" element={<EmailsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/profile/:slug" element={<PublicProfilePage />} />
            <Route path="/login" element={<LoginRoute />} />
            <Route path="/*" element={<ProtectedRoutes />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
