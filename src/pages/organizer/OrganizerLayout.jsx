import { useAuth } from "../../context/AuthContext.jsx";
import DashboardLayout from "../../components/DashboardLayout.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";

const NAV = [
  { to: "/organizer", end: true, label: "Overview", icon: "overview", group: "Workspace" },
  { to: "/organizer/events", label: "Events", icon: "ticket", group: "Event management" },
  { to: "/organizer/orders", label: "Orders", icon: "orders", group: "Event management" },
  { to: "/organizer/guests", label: "Guests & check-in", icon: "users", group: "Event management" },
  { to: "/organizer/reports", label: "Reports", icon: "chart", group: "Event management" },
  { to: "/organizer/payouts", end: true, label: "Redeem earnings", icon: "money", group: "Payouts" },
  { to: "/organizer/payouts/bank", label: "Bank details", icon: "building", group: "Payouts" },
  { to: "/organizer/promos", label: "Promo codes", icon: "tag", group: "Settings" },
  { to: "/organizer/doors", label: "Door PINs", icon: "key", group: "Settings" },
  { to: "/organizer/team", label: "Team", icon: "users", group: "Settings" },
];

// Status-specific notice shown across the organizer panel until the
// organization is approved. While not active, every action is disabled (and the
// server rejects writes); the dashboard stays viewable in read-only mode.
function statusBanner(status, reviewNote) {
  if (status === "active") return null;
  const content = {
    pending: {
      icon: "clock", tone: "pending",
      title: "Your organization is awaiting approval",
      body: "You can look around your dashboard, but creating events, selling tickets and other actions stay disabled until an administrator approves your organization.",
    },
    rejected: {
      icon: "alert", tone: "rejected",
      title: "Your application was not approved",
      body: reviewNote ? `Reason from our team: ${reviewNote}` : "Please contact support if you have questions or would like to reapply.",
    },
    inactive: {
      icon: "alert", tone: "inactive",
      title: "Your organization has been deactivated",
      body: "Your dashboard is read-only. Contact support to reactivate your organization.",
    },
  }[status] || {
    icon: "alert", tone: "inactive",
    title: "Your organization isn’t active",
    body: "Actions are disabled until an administrator activates your organization.",
  };
  return (
    <div className={`org-status-banner org-status-${content.tone}`} role="status">
      <span className="org-status-icon"><AdminIcon name={content.icon} /></span>
      <div>
        <strong>{content.title}</strong>
        <p>{content.body} <a href="/contact">Contact support</a></p>
      </div>
    </div>
  );
}

export default function OrganizerLayout() {
  const { org } = useAuth();
  return (
    <DashboardLayout
      title="Organization"
      context={org?.name}
      nav={NAV}
      banner={statusBanner(org?.status, org?.reviewNote)}
    />
  );
}
