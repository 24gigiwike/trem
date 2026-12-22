import React, { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { PublicShell } from './components/PublicShell';
import { SplashScreen } from './components/SplashScreen';
import { HomePage } from './pages/public/HomePage';
import { ExplorePage } from './pages/public/ExplorePage';
import { PropertyDetailPage } from './pages/public/PropertyDetailPage';
import { AgenciesDirectoryPage, AgencyMicrositePage } from './pages/public/AgencyMicrositePage';
import { HowItWorksPage, HowToBecomeVerifiedPage, LegalTrustPage, PricingPage } from './pages/public/InfoPages';
import { AuthGatewayPage } from './pages/auth/AuthGatewayPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { SeekerPortalPage } from './pages/seeker/SeekerPortalPage';
import { VendorOverviewPage } from './pages/vendor/VendorOverviewPage';
import { VendorPropertiesPage } from './pages/vendor/VendorPropertiesPage';
import { AddPropertyWizardPage } from './pages/vendor/AddPropertyWizardPage';
import { VendorOnboardingPage } from './pages/vendor/VendorOnboardingPage';
import { VendorPromotionPage } from './pages/vendor/VendorPromotionPage';
import {
  VendorBillingPage,
  VendorKycPage,
  VendorLeadsPage,
  VendorSettingsPage,
  VendorSupportPage,
} from './pages/vendor/VendorOperationsPages';
import { AdminConsolePage } from './pages/admin/AdminConsolePage';

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
}

function SessionLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-6">
      <div className="w-full max-w-md h-36 rounded-lg bg-white border border-[#DCE3F0] animate-pulse" />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loadingSession } = useApp();
  const location = useLocation();

  if (loadingSession) {
    return <SessionLoadingFallback />;
  }

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?mode=login&next=${next}`} replace />;
  }

  return <>{children}</>;
}

function RequireVendor({ children }: { children: React.ReactNode }) {
  const { user, vendorProfile, loadingSession, refreshSession, logout } = useApp();
  const location = useLocation();

  if (loadingSession) {
    return <SessionLoadingFallback />;
  }

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?mode=login&next=${next}`} replace />;
  }

  if (user.role === 'seeker') {
    return <Navigate to="/seeker" replace />;
  }

  if (user.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  if (!vendorProfile) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg bg-white border border-[#DCE3F0] p-6 text-center space-y-4">
          <h1 className="font-display font-bold text-lg text-[#0B1B48]">Business Profile Unavailable</h1>
          <p className="text-xs text-[#5A6782]">
            We could not load the workspace profile linked to your account. Refresh to retry or sign out and back in.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => refreshSession()}
              className="px-4 py-2 rounded-md bg-[#0B1B48] text-white text-xs font-bold"
            >
              Retry
            </button>
            <Link to="/" className="px-4 py-2 rounded-md bg-[#EEF2FA] text-[#0B1B48] text-xs font-bold">
              Return Home
            </Link>
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2 rounded-md border border-[#DCE3F0] text-[#5A6782] text-xs font-bold"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function NotFoundPage() {
  return (
    <div className="max-w-[720px] mx-auto px-4 py-20 text-center space-y-4">
      <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">404 · Route Unavailable</span>
      <h1 className="font-display font-extrabold text-3xl text-[#0B1B48]">Page Not Found</h1>
      <p className="text-sm text-[#5A6782]">
        The requested marketplace page or asset reference could not be located.
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <Link to="/" className="px-5 py-2.5 rounded-xl bg-[#0B1B48] text-white text-xs font-bold">
          Return Home
        </Link>
        <Link to="/explore" className="px-5 py-2.5 rounded-xl bg-[#E8C547] text-[#0B1B48] text-xs font-bold">
          Explore Properties
        </Link>
      </div>
    </div>
  );
}

function AppRoutes() {
  return (
    <>
      <ScrollManager />
      <Routes>
        {/* Public & Seeker Routes inside PublicShell */}
        <Route
          path="/"
          element={
            <PublicShell>
              <HomePage />
            </PublicShell>
          }
        />
        <Route
          path="/explore"
          element={
            <PublicShell>
              <ExplorePage />
            </PublicShell>
          }
        />
        <Route path="/properties" element={<Navigate to="/explore" replace />} />
        <Route
          path="/properties/:idOrRef"
          element={
            <PublicShell>
              <PropertyDetailPage />
            </PublicShell>
          }
        />
        <Route
          path="/agencies"
          element={
            <PublicShell>
              <AgenciesDirectoryPage />
            </PublicShell>
          }
        />
        <Route
          path="/agencies/:slug"
          element={
            <PublicShell>
              <AgencyMicrositePage />
            </PublicShell>
          }
        />
        <Route
          path="/vendors/:slug"
          element={
            <PublicShell>
              <AgencyMicrositePage />
            </PublicShell>
          }
        />
        <Route
          path="/pricing"
          element={
            <PublicShell>
              <PricingPage />
            </PublicShell>
          }
        />
        <Route
          path="/how-it-works"
          element={
            <PublicShell>
              <HowItWorksPage />
            </PublicShell>
          }
        />
        <Route
          path="/how-to-become-verified"
          element={
            <PublicShell>
              <HowToBecomeVerifiedPage />
            </PublicShell>
          }
        />
        <Route
          path="/legal"
          element={
            <PublicShell>
              <LegalTrustPage />
            </PublicShell>
          }
        />
        <Route
          path="/account"
          element={
            <PublicShell>
              <RequireAuth>
                <SeekerPortalPage initialTab="overview" />
              </RequireAuth>
            </PublicShell>
          }
        />
        <Route
          path="/account/profile"
          element={
            <PublicShell>
              <RequireAuth>
                <SeekerPortalPage initialTab="profile" />
              </RequireAuth>
            </PublicShell>
          }
        />
        <Route
          path="/account/saved-properties"
          element={
            <PublicShell>
              <RequireAuth>
                <SeekerPortalPage initialTab="saved" />
              </RequireAuth>
            </PublicShell>
          }
        />
        <Route
          path="/account/enquiries"
          element={
            <PublicShell>
              <RequireAuth>
                <SeekerPortalPage initialTab="enquiries" />
              </RequireAuth>
            </PublicShell>
          }
        />
        <Route path="/seeker" element={<Navigate to="/account" replace />} />

        {/* Authentication & Onboarding Gateway */}
        <Route path="/auth" element={<AuthGatewayPage />} />
        <Route path="/login" element={<Navigate to="/auth?mode=login" replace />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/signup" element={<Navigate to="/register" replace />} />
        <Route path="/auth/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        {/* Vendor & Agency Workspace */}
        <Route
          path="/vendor/dashboard"
          element={
            <RequireVendor>
              <VendorOverviewPage />
            </RequireVendor>
          }
        />
        <Route path="/vendor" element={<Navigate to="/vendor/dashboard" replace />} />
        <Route
          path="/vendor/properties"
          element={
            <RequireVendor>
              <VendorPropertiesPage />
            </RequireVendor>
          }
        />
        <Route
          path="/vendor/properties/new"
          element={
            <RequireVendor>
              <AddPropertyWizardPage />
            </RequireVendor>
          }
        />
        <Route
          path="/vendor/properties/:id/edit"
          element={
            <RequireVendor>
              <AddPropertyWizardPage />
            </RequireVendor>
          }
        />
        <Route
          path="/vendor/add"
          element={
            <RequireVendor>
              <AddPropertyWizardPage />
            </RequireVendor>
          }
        />
        <Route
          path="/vendor/promotions"
          element={
            <RequireVendor>
              <VendorPromotionPage />
            </RequireVendor>
          }
        />
        <Route path="/vendor/promote" element={<Navigate to="/vendor/promotions" replace />} />
        <Route
          path="/vendor/enquiries"
          element={
            <RequireVendor>
              <VendorLeadsPage />
            </RequireVendor>
          }
        />
        <Route path="/vendor/leads" element={<Navigate to="/vendor/enquiries" replace />} />
        <Route
          path="/vendor/subscription"
          element={
            <RequireVendor>
              <VendorBillingPage />
            </RequireVendor>
          }
        />
        <Route path="/vendor/billing" element={<Navigate to="/vendor/subscription" replace />} />
        <Route
          path="/vendor/verification"
          element={
            <RequireVendor>
              <VendorKycPage />
            </RequireVendor>
          }
        />
        <Route path="/vendor/kyc" element={<Navigate to="/vendor/verification" replace />} />
        <Route
          path="/vendor/settings"
          element={
            <RequireVendor>
              <VendorSettingsPage />
            </RequireVendor>
          }
        />
        <Route
          path="/vendor/support"
          element={
            <RequireVendor>
              <VendorSupportPage />
            </RequireVendor>
          }
        />
        <Route
          path="/onboarding"
          element={
            <RequireAuth>
              <VendorOnboardingPage />
            </RequireAuth>
          }
        />
        <Route
          path="/vendor/onboarding"
          element={
            <RequireAuth>
              <VendorOnboardingPage />
            </RequireAuth>
          }
        />

        {/* Platform Administration Console */}
        <Route path="/admin/*" element={<AdminConsolePage />} />

        {/* Fallback */}
        <Route
          path="*"
          element={
            <PublicShell>
              <NotFoundPage />
            </PublicShell>
          }
        />
      </Routes>
    </>
  );
}

function AppShell() {
  const { appReady } = useApp();
  const [splashMounted, setSplashMounted] = useState(true);

  return (
    <>
      {splashMounted && (
        <SplashScreen ready={appReady} onComplete={() => setSplashMounted(false)} />
      )}
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <AppShell />
      </AppProvider>
    </MotionConfig>
  );
}
