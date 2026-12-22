import { useAuth } from "../../context/AuthContext.jsx";
import DashboardLayout from "../../components/DashboardLayout.jsx";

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

export default function OrganizerLayout() {
  const { org } = useAuth();
  return <DashboardLayout title="Organization" context={org?.name} nav={NAV} />;
}
