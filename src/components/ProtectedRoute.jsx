import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

// Guards routes by role. `roles` is an array of allowed roles.
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <p role="status" className="container muted">Loading your account…</p>;
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  if (roles && !roles.includes(user.role)) {
    // Signed in but wrong role — send to their own home.
    const home =
      user.role === "platform"
        ? "/platform"
        : user.role === "organizer"
        ? "/organizer"
        : "/door";
    return <Navigate to={home} replace />;
  }
  return children;
}
