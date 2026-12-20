import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useData } from "../context/DataContext.jsx";
import { matchesSearch } from "../lib/adminData.js";
import AdminIcon from "./admin/AdminIcon.jsx";
import { AdminAvatar } from "./admin/AdminUI.jsx";
import AdminAccountMenu from "./admin/AdminAccountMenu.jsx";
import "../admin.css";

export default function DashboardLayout({ title, context, nav }) {
  const { user, org, signOut } = useAuth();
  const { db, refresh } = useData();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const isPlatform = user?.role === "platform";
  const home = isPlatform ? "/platform" : "/organizer";
  const currentNav = nav.find((item) => item.end ? pathname === item.to : pathname.startsWith(item.to));
  const pending = db.organizations.filter((organization) => organization.status === "pending").length;

  useEffect(() => {
    setDrawerOpen(false);
    setSearchOpen(false);
    setQuery("");
    window.scrollTo(0, 0);
  }, [pathname, search]);

  useEffect(() => {
    if (!drawerOpen) return;
    function closeOnEscape(event) {
      if (event.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  const eventResults = db.events
    .filter((event) => (isPlatform || event.orgId === org?.id) && matchesSearch(query, event.title, event.venue, event.category))
    .map((event) => ({
      id: event.id, label: event.title, caption: "Event", icon: "ticket",
      to: isPlatform ? `/platform/events?search=${encodeURIComponent(event.title)}` : `/organizer/events/${event.id}`,
    }));
  const orgResults = isPlatform ? db.organizations
    .filter((organization) => matchesSearch(query, organization.name, organization.slug))
    .map((organization) => ({ id: organization.id, label: organization.name, caption: "Organization", icon: "building", to: `/platform/organizations/${organization.id}` })) : [];
  const searchResults = query.trim() ? [
    ...nav.filter((item) => matchesSearch(query, item.label)).map((item) => ({ ...item, id: item.to, caption: "Page" })),
    ...eventResults,
    ...orgResults,
  ].slice(0, 8) : [];

  async function refreshDashboard() {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  }

  function searchSubmit(event) {
    event.preventDefault();
    if (searchResults.length) navigate(searchResults[0].to);
  }

  return (
    <div className={`admin-app${collapsed ? " admin-collapsed" : ""}${drawerOpen ? " admin-drawer-open" : ""}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      {drawerOpen && <button className="admin-drawer-backdrop" type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />}
      <aside className="admin-sidebar" id="dashboard-navigation">
        <div className="admin-sidebar-brand">
          <Link to={home} className="admin-brand"><span className="admin-brand-mark"><AdminIcon name="ticket" /></span><span className="admin-brand-text">Ticketing<span>.</span></span></Link>
          <button type="button" className="admin-sidebar-close" aria-label="Close navigation" onClick={() => setDrawerOpen(false)}><AdminIcon name="close" /></button>
        </div>
        <div className="admin-workspace">
          <span className="admin-workspace-icon"><AdminIcon name={isPlatform ? "overview" : "building"} /></span>
          <div><small>{title}</small><strong>{context || "Workspace"}</strong></div>
        </div>
        <nav className="admin-navigation" aria-label="Dashboard">
          {nav.map((item, index) => (
            <div key={item.to} className="admin-nav-item">
              {item.group && item.group !== nav[index - 1]?.group && <p className="admin-nav-label">{item.group}</p>}
              <NavLink to={item.to} end={item.end} title={item.label} className="admin-nav-link">
                <AdminIcon name={item.icon} />
                <span className="admin-nav-text">{item.label}</span>
                {item.to === "/platform/organizations" && pending > 0 && <span className="admin-nav-count">{pending}</span>}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <Link to="/events" className="admin-nav-link" title="View public website"><AdminIcon name="external" /><span className="admin-nav-text">View public website</span></Link>
          <div className="admin-sidebar-account"><AdminAvatar name={user?.name} /><div><strong>{user?.name}</strong><span>{isPlatform ? "Platform admin" : "Organizer"}</span></div></div>
          <button type="button" className="admin-nav-link admin-signout" onClick={signOut} title="Sign out"><AdminIcon name="logout" /><span className="admin-nav-text">Sign out</span></button>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button type="button" className="admin-icon-button admin-collapse-toggle" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}><AdminIcon name="menu" /></button>
            <button type="button" className="admin-icon-button admin-drawer-toggle" aria-label="Open navigation" aria-expanded={drawerOpen} aria-controls="dashboard-navigation" onClick={() => setDrawerOpen((value) => !value)}><AdminIcon name="menu" /></button>
            <div className="admin-breadcrumb"><Link to={home}>{isPlatform ? "Platform" : "Workspace"}</Link><AdminIcon name="chevron" /><span>{currentNav?.label || "Dashboard"}</span></div>
          </div>
          <div className="admin-topbar-right">
            <form className="admin-global-search" role="search" onSubmit={searchSubmit} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false); }}>
              <AdminIcon name="search" />
              <input type="search" value={query} placeholder="Search dashboard..." aria-label="Search dashboard" onFocus={() => setSearchOpen(true)} onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }} onKeyDown={(event) => { if (event.key === "Escape") setSearchOpen(false); }} />
              {searchOpen && query.trim() && <div className="admin-search-dropdown">
                {searchResults.length ? searchResults.map((item) => <Link key={item.id} to={item.to}><AdminIcon name={item.icon} /><span><strong>{item.label}</strong><small>{item.caption}</small></span><AdminIcon name="chevron" /></Link>) : <p>No matches found.</p>}
              </div>}
            </form>
            <button type="button" className="admin-icon-button admin-refresh" title="Refresh data" aria-label="Refresh data" disabled={refreshing} onClick={refreshDashboard}><AdminIcon name="refresh" className={refreshing ? "admin-spinning" : ""} /></button>
            <Link to="/events" className="admin-topbar-public btn btn-secondary btn-sm">Public site <AdminIcon name="external" /></Link>
            <AdminAccountMenu />
          </div>
        </header>
        <main id="main" className="admin-content"><Outlet /></main>
      </div>
    </div>
  );
}
