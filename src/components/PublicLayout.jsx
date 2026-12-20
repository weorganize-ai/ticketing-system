import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import ExperienceIcon from "./ExperienceIcon.jsx";
import "../public-site.css";
import "../public-pages.css";

export default function PublicLayout() {
  const { user, signOut } = useAuth();
  const { pathname, search } = useLocation();
  const contactQuery = /^\/contact\/?$/i.test(pathname) ? search : "";
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    setMenuOpen(false);
  }, [pathname, contactQuery]);

  const dashHref =
    user?.role === "platform"
      ? "/platform"
      : user?.role === "organizer"
      ? "/organizer"
      : user?.role === "door"
      ? "/door"
      : null;

  return (
    <div className="public-site">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="container site-header-inner">
          <Link to="/" className="site-brand"><span className="public-brand-icon"><ExperienceIcon name="ticket" /></span>Ticketing<span className="brand-period">.</span></Link>
          <button type="button" className="public-menu-toggle btn btn-secondary" aria-expanded={menuOpen} aria-controls="public-primary-nav" onClick={() => setMenuOpen((open) => !open)}>
            Menu <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span>
          </button>
          <nav className={`site-nav${menuOpen ? " site-nav-open" : ""}`} id="public-primary-nav" aria-label="Primary">
            <NavLink to="/events">Explore events</NavLink>
            <NavLink to="/register">Host an event</NavLink>
            {dashHref ? (
              <>
                <NavLink to={dashHref}>Dashboard</NavLink>
                <button className="btn btn-secondary btn-sm" onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              <NavLink to="/login" className="btn btn-primary btn-sm">
                Sign in
              </NavLink>
            )}
          </nav>
        </div>
      </header>

      <main id="main" className={`page${pathname === "/" ? " public-home-page" : ""}`}>
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container public-footer-inner">
          <div>
            <Link to="/" className="site-brand"><span className="public-brand-icon"><ExperienceIcon name="ticket" /></span>Ticketing<span className="brand-period">.</span></Link>
            <p>Discover great events. Make lasting memories.</p>
          </div>
          <nav aria-label="Explore" className="public-footer-nav">
            <h2>Explore</h2>
            <Link to="/events">Explore events</Link>
            <Link to="/about">About us</Link>
            <Link to="/register">Host an event</Link>
          </nav>
          <nav aria-label="Support" className="public-footer-nav">
            <h2>Support</h2>
            <Link to="/contact">Contact us</Link>
            <Link to="/faq">Frequently asked questions</Link>
            <Link to="/refund-policy">Booking & cancellation</Link>
          </nav>
          <nav aria-label="Legal" className="public-footer-nav">
            <h2>Legal</h2>
            <Link to="/privacy-policy">Privacy Policy</Link>
            <Link to="/terms-and-conditions">Terms & Conditions</Link>
          </nav>
        </div>
        <div className="container public-footer-bottom"><span>© {new Date().getFullYear()} Ticketing</span></div>
      </footer>
    </div>
  );
}
