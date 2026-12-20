import { useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { Notice, Loading } from "../../components/ui.jsx";

// Landing page after a Stripe Checkout redirect. Finalizes the payment
// (idempotent) and forwards to the issued tickets.
export default function PaymentReturn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { actions } = useData();
  const [error, setError] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const sessionId = params.get("session_id");
    if (!sessionId) {
      setError("Missing payment session.");
      return;
    }
    actions
      .finalizePayment(sessionId)
      .then((r) => {
        const codes = (r.tickets || []).map((t) => t.code);
        if (codes.length) {
          navigate(`/tickets/${codes[0]}`, { replace: true, state: { codes } });
        } else {
          setError("We couldn't find tickets for this payment.");
        }
      })
      .catch((e) => {
        setUnavailable(e.code === "TICKETS_UNAVAILABLE");
        setError(e.message);
      });
  }, [params, actions, navigate]);

  return (
    <div className="container narrow">
      {error ? (
        <>
          <Notice kind="error">{error}</Notice>
          {unavailable ? (
            <div style={{ marginTop: "var(--sp-4)" }}>
              <p>Payment reference <code>{params.get("session_id")}</code></p>
              <Link className="btn btn-secondary" to="/contact">Contact support</Link>
            </div>
          ) : <p style={{ marginTop: "var(--sp-4)" }}><Link to="/events">← Back to events</Link></p>}
        </>
      ) : (
        <Loading label="Confirming your payment…" />
      )}
    </div>
  );
}
