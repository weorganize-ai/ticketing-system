import DashboardLayout from "../../components/DashboardLayout.jsx";

const NAV = [
  { to: "/platform", end: true, label: "Overview", icon: "overview", group: "Workspace" },
  { to: "/platform/organizations", label: "Organizations", icon: "building", group: "Management" },
  { to: "/platform/events", label: "All events", icon: "ticket", group: "Management" },
  { to: "/platform/orders", label: "Orders", icon: "orders", group: "Management" },
  { to: "/platform/payouts", label: "Payouts", icon: "money", group: "Management" },
  { to: "/platform/users", label: "Users & roles", icon: "users", group: "Management" },
  { to: "/platform/reports", label: "Reports", icon: "chart", group: "Insights" },
];

export default function PlatformLayout() {
  return <DashboardLayout title="Platform" context="Admin control panel" nav={NAV} />;
}
