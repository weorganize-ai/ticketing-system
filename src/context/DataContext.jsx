import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../data/api.js";

const DataContext = createContext(null);

const EMPTY = {
  organizations: [],
  users: [],
  events: [],
  tiers: [],
  orders: [],
  tickets: [],
  promos: [],
  doorPins: [],
  payoutAccounts: [],
  payoutRequests: [],
  payoutBalances: {},
  payoutSettings: { feePercent: 0, encryptionReady: false },
};

export function DataProvider({ children }) {
  const [db, setDb] = useState(EMPTY);
  const [config, setConfig] = useState({ stripeEnabled: false, turnstileSiteKey: "" });
  const [configLoading, setConfigLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { pathname } = useLocation();
  const contactOnly = /^\/contact\/?$/i.test(pathname);
  const initialRequest = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const state = await api.getState();
      setDb(state);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.getConfig().then((value) => {
      if (active) setConfig(value);
    }).catch(() => {}).finally(() => {
      if (active) setConfigLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (contactOnly || initialRequest.current) return;
    initialRequest.current = true;
    refresh();
  }, [contactOnly, refresh]);

  // Selectors derived from the current snapshot.
  const select = useMemo(
    () => ({
      org: (id) => db.organizations.find((o) => o.id === id),
      orgBySlug: (slug) => db.organizations.find((o) => o.slug === slug),
      event: (id) => db.events.find((e) => e.id === id),
      eventBySlug: (slug) => db.events.find((e) => e.slug === slug),
      tiersFor: (eventId) => db.tiers.filter((t) => t.eventId === eventId),
      eventsFor: (orgId) => db.events.filter((e) => e.orgId === orgId),
      publicEvents: () =>
        db.events.filter((e) => {
          const org = db.organizations.find((o) => o.id === e.orgId);
          return e.status === "published" && org && org.status === "active";
        }),
      ticketsFor: (eventId) => db.tickets.filter((t) => t.eventId === eventId),
      ordersFor: (orgId) => db.orders.filter((o) => o.orgId === orgId),
      usersFor: (orgId) => db.users.filter((u) => u.orgId === orgId),
      promosFor: (orgId) => db.promos.filter((p) => p.orgId === orgId),
      doorPinsFor: (orgId) => db.doorPins.filter((p) => p.orgId === orgId),
      payoutAccountFor: (orgId) => db.payoutAccounts.find((a) => a.orgId === orgId) || null,
      payoutRequestsFor: (orgId) => db.payoutRequests.filter((r) => r.orgId === orgId),
      payoutBalanceFor: (orgId) => db.payoutBalances[orgId] || null,
    }),
    [db]
  );

  // Actions: call the API then refresh the snapshot.
  const actions = useMemo(() => {
    const after = async (promise) => {
      const result = await promise;
      await refresh();
      return result;
    };
    return {
      registerOrganization: (d) => after(api.registerOrganization(d)),
      setOrgStatus: (id, s) => after(api.setOrgStatus(id, s)),
      rejectOrganization: (id, note) => after(api.rejectOrganization(id, note)),
      createUser: (d) => after(api.createUser(d)),
      updateUser: (id, d) => after(api.updateUser(id, d)),
      deleteUser: (id) => after(api.deleteUser(id)),
      createEvent: (d, cover) => after(api.createEvent(d, cover)),
      updateEvent: (id, d, cover) => after(api.updateEvent(id, d, cover)),
      setEventStatus: (id, s) => after(api.setEventStatus(id, s)),
      deleteEvent: (id) => after(api.deleteEvent(id)),
      createTier: (d) => after(api.createTier(d)),
      updateTier: (id, d) => after(api.updateTier(id, d)),
      deleteTier: (id) => after(api.deleteTier(id)),
      checkout: (d) => after(api.checkout(d)),
      simulatePayment: (d) => after(api.simulatePayment(d)),
      revokeBookingAccess: (id) => after(api.revokeBookingAccess(id)),
      sendBookingAccess: (id) => after(api.sendBookingAccess(id)),
      createCheckoutSession: (d) => api.createCheckoutSession(d),
      finalizePayment: (id) => after(api.finalizePayment(id)),
      checkIn: async (code, doorId) => {
        const result = await api.checkIn(code, doorId);
        if (result.ticket) {
          setDb((current) => {
            const found = current.tickets.some((ticket) => ticket.id === result.ticket.id);
            const tickets = found
              ? current.tickets.map((ticket) => ticket.id === result.ticket.id ? result.ticket : ticket)
              : [...current.tickets, result.ticket];
            return { ...current, tickets };
          });
        }
        return result;
      },
      createPromo: (d) => after(api.createPromo(d)),
      togglePromo: (id) => after(api.togglePromo(id)),
      createDoorPin: (d) => after(api.createDoorPin(d)),
      toggleDoorPin: (id) => after(api.toggleDoorPin(id)),
      savePayoutAccount: (d) => after(api.savePayoutAccount(d)),
      revealPayoutAccount: (orgId) => api.revealPayoutAccount(orgId),
      requestPayout: (d) => after(api.requestPayout(d)),
      cancelPayout: (id) => after(api.cancelPayout(id)),
      approvePayout: (id) => after(api.approvePayout(id)),
      processPayout: (id) => after(api.processPayout(id)),
      rejectPayout: (id, note) => after(api.rejectPayout(id, note)),
      markPayoutPaid: (id, reference) => after(api.markPayoutPaid(id, reference)),
      setPayoutFee: (feePercent) => after(api.setPayoutFee(feePercent)),
      setOrgPayoutFee: (orgId, feePercent) => after(api.setOrgPayoutFee(orgId, feePercent)),
    };
  }, [refresh]);

  const value = { db, config, configLoading, loading: !contactOnly && loading, error: contactOnly ? null : error, contactOnly, refresh, select, actions };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used within DataProvider");
  return ctx;
}
