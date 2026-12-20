import { createContext, useContext, useEffect, useState } from "react";
import { useData } from "./DataContext.jsx";
import { api } from "../data/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { db, refresh, contactOnly } = useData();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    let active = true;
    api.getSession().then((session) => {
      if (active) setUser(session.user);
    }).catch(() => {}).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function signIn(email, password, token, orgId) {
    const match = await api.signIn(email, password, token, orgId);
    await refresh();
    setUser(match);
    return match;
  }

  async function signOut() {
    setAuthError(null);
    try {
      await api.signOut();
      setUser(null);
      if (!contactOnly || db.users.length) await refresh();
    } catch (error) {
      setAuthError(error.message);
    }
  }

  const org = user?.orgId ? db.organizations.find((o) => o.id === user.orgId) : null;

  return (
    <AuthContext.Provider value={{ user, org, loading, authError, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
