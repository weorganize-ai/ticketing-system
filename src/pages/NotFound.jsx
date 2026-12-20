import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="container narrow" style={{ textAlign: "center", paddingTop: "var(--sp-8)" }}>
      <h1 className="page-title" style={{ display: "inline-block" }}>Page not found</h1>
      <p className="muted">The page you were looking for doesn't exist.</p>
      <Link to="/" className="btn btn-primary" style={{ marginTop: "var(--sp-4)" }}>Back home</Link>
    </div>
  );
}
