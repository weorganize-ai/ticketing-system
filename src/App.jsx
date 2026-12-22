import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { useData } from "./context/DataContext.jsx";
import { useAuth } from "./context/AuthContext.jsx";

import PublicLayout from "./components/PublicLayout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { Notice } from "./components/ui.jsx";
import Loader from "./components/Loader.jsx";

import LandingPage from "./pages/public/LandingPage.jsx";
import EventsPage from "./pages/public/EventsPage.jsx";
import EventDetailPage from "./pages/public/EventDetailPage.jsx";
import TicketPage from "./pages/public/TicketPage.jsx";
import BookingAccessPage from "./pages/public/BookingAccessPage.jsx";
import PaymentReturn from "./pages/public/PaymentReturn.jsx";
import LoginPage, { DoorLoginPage } from "./pages/auth/LoginPage.jsx";
import PasswordPage from "./pages/auth/PasswordPage.jsx";
import RegisterOrgPage from "./pages/auth/RegisterOrgPage.jsx";
import { AboutPage, ContactPage, FaqPage } from "./pages/public/SupportPages.jsx";
import { PrivacyPage, TermsPage, RefundPage } from "./pages/public/LegalPages.jsx";
import NotFound from "./pages/NotFound.jsx";

import OrganizerLayout from "./pages/organizer/OrganizerLayout.jsx";
import OrganizerHome from "./pages/organizer/OrganizerHome.jsx";
import OrganizerEvents from "./pages/organizer/OrganizerEvents.jsx";
import EventEditor from "./pages/organizer/EventEditor.jsx";
import OrganizerGuests from "./pages/organizer/OrganizerGuests.jsx";
import OrganizerPromos from "./pages/organizer/OrganizerPromos.jsx";
import OrganizerDoors from "./pages/organizer/OrganizerDoors.jsx";
import OrganizerTeam from "./pages/organizer/OrganizerTeam.jsx";
import PayoutBankPage from "./pages/organizer/PayoutBankPage.jsx";
import PayoutRequestsPage from "./pages/organizer/PayoutRequestsPage.jsx";

import PlatformLayout from "./pages/platform/PlatformLayout.jsx";
import PlatformHome from "./pages/platform/PlatformHome.jsx";
import PlatformOrganizations from "./pages/platform/PlatformOrganizations.jsx";
import PlatformOrgDetail from "./pages/platform/PlatformOrgDetail.jsx";
import PlatformUsers from "./pages/platform/PlatformUsers.jsx";
import PlatformEvents from "./pages/platform/PlatformEvents.jsx";
import PlatformPayouts from "./pages/platform/PlatformPayouts.jsx";
import AdminOrders from "./components/admin/AdminOrders.jsx";
import AdminReports from "./components/admin/AdminReports.jsx";

import DoorScanner from "./pages/door/DoorScanner.jsx";
import { doorPath } from "./lib/doorAccess.js";

function DoorWorkspace() {
  const { user, loading } = useAuth();
  const { orgId } = useParams();
  if (loading) return <div className="container"><Loader label="Loading your account" /></div>;
  if (!orgId) return <Navigate to={user?.role === "door" ? doorPath(user.orgId, "scanner") : "/door/sign-in"} replace />;
  if (user?.role !== "door" || user.orgId !== orgId) return <Navigate to={doorPath(orgId)} replace />;
  return <DoorScanner key={user.id} />;
}

function Splash({ children }) {
  return (
    <div className="splash">
      <div style={{ maxWidth: "32rem", width: "100%" }}>{children}</div>
    </div>
  );
}

export default function App() {
  const { loading, error } = useData();
  const { authError } = useAuth();

  if (loading) {
    return <Splash><Loader fullscreen label="Loading" /></Splash>;
  }
  if (error) {
    return (
      <Splash>
        <Notice kind="error">
          <strong>Can't reach the API server.</strong>
          <p style={{ margin: "var(--sp-2) 0 0" }}>{error}</p>
          <p style={{ margin: "var(--sp-2) 0 0" }}>
            {import.meta.env.DEV ? <>Start it with <code>npm run server</code> or <code>npm run dev:all</code>, and make sure PostgreSQL is running.</> : "The service is temporarily unavailable. Please try again shortly."}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: "var(--sp-3)" }} onClick={() => window.location.reload()}>Try again</button>
        </Notice>
      </Splash>
    );
  }

  return (
    <>
      {authError && <div className="container" role="alert"><Notice kind="error">{authError}</Notice></div>}
      <Routes>
        {/* Public site */}
        <Route element={<PublicLayout />}>
          <Route index element={<LandingPage />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="events/:slug" element={<EventDetailPage />} />
          <Route path="events/:slug/:id" element={<EventDetailPage />} />
          <Route path="tickets/:code" element={<TicketPage />} />
          <Route path="tickets/:orgId/:token" element={<BookingAccessPage />} />
          <Route path="recover/:orgId/:token" element={<BookingAccessPage recovery />} />
          <Route path="payment/return" element={<PaymentReturn />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="door/sign-in" element={<DoorLoginPage />} />
          <Route path="door/sign-in/:orgId" element={<DoorLoginPage />} />
          <Route path="door/forgot-password/:orgId" element={<PasswordPage key="door-forgot" />} />
          <Route path="door/reset-password/:orgId" element={<PasswordPage key="door-reset" reset />} />
          <Route path="forgot-password" element={<PasswordPage key="forgot" />} />
          <Route path="reset-password" element={<PasswordPage key="reset" reset />} />
          <Route path="register" element={<RegisterOrgPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="faq" element={<FaqPage />} />
          <Route path="privacy-policy" element={<PrivacyPage />} />
          <Route path="terms-and-conditions" element={<TermsPage />} />
          <Route path="refund-policy" element={<RefundPage />} />
          <Route path="privacy" element={<Navigate to="/privacy-policy" replace />} />
          <Route path="terms" element={<Navigate to="/terms-and-conditions" replace />} />
          <Route path="help" element={<Navigate to="/faq" replace />} />
        </Route>

        {/* Organizer dashboard */}
        <Route
          path="/organizer"
          element={
            <ProtectedRoute roles={["organizer"]}>
              <OrganizerLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<OrganizerHome />} />
          <Route path="events" element={<OrganizerEvents />} />
          <Route path="events/new" element={<EventEditor />} />
          <Route path="events/:id" element={<EventEditor />} />
          <Route path="guests" element={<OrganizerGuests />} />
          <Route path="promos" element={<OrganizerPromos />} />
          <Route path="doors" element={<OrganizerDoors />} />
          <Route path="team" element={<OrganizerTeam />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="payouts" element={<PayoutRequestsPage />} />
          <Route path="payouts/bank" element={<PayoutBankPage />} />
        </Route>

        {/* Platform admin panel */}
        <Route
          path="/platform"
          element={
            <ProtectedRoute roles={["platform"]}>
              <PlatformLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<PlatformHome />} />
          <Route path="organizations" element={<PlatformOrganizations />} />
          <Route path="organizations/:id" element={<PlatformOrgDetail />} />
          <Route path="users" element={<PlatformUsers />} />
          <Route path="events" element={<PlatformEvents />} />
          <Route path="payouts" element={<PlatformPayouts />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="reports" element={<AdminReports />} />
        </Route>

        {/* Door scanner (full-screen, own chrome) */}
        <Route path="/door" element={<DoorWorkspace />} />
        <Route path="/door/scanner/:orgId" element={<DoorWorkspace />} />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
