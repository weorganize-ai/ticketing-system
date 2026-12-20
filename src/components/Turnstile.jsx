import { useEffect, useRef, useState } from "react";
import { useData } from "../context/DataContext.jsx";
import { Notice } from "./ui.jsx";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const FLEXIBLE_MIN_WIDTH = 300;
let scriptPromise;

function loadScript() {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.defer = true;
    s.onload = resolve;
    s.onerror = () => {
      s.remove();
      reject(new Error("The verification script could not be loaded."));
    };
    document.head.appendChild(s);
  }).catch((error) => {
    scriptPromise = undefined;
    throw error;
  });
  return scriptPromise;
}

export function useTurnstile() {
  const { config, configLoading } = useData();
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);

  function reset() {
    setToken("");
    setResetKey((key) => key + 1);
  }

  return {
    token,
    ready: !configLoading && (!config.turnstileSiteKey || Boolean(token)),
    reset,
    widgetProps: { onToken: setToken, resetKey },
  };
}

export default function Turnstile({ onToken, resetKey }) {
  const { config } = useData();
  const ref = useRef(null);
  const siteKey = config.turnstileSiteKey;
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!siteKey) {
      onToken?.(""); // dev: backend skips when TURNSTILE_SKIP=true
      return;
    }
    let widgetId;
    let observer;
    let active = true;
    const container = ref.current;
    loadScript().then(() => {
      if (!active || !container) return;
      if (!window.turnstile) throw new Error("Verification could not be started.");
      let currentSize;
      const renderWidget = () => {
        if (!active) return;
        const size = container.clientWidth >= FLEXIBLE_MIN_WIDTH ? "flexible" : "compact";
        if (size === currentSize) return;
        currentSize = size;
        if (widgetId !== undefined) {
          window.turnstile.remove(widgetId);
          onToken?.("");
        }
        const reportToken = (token) => {
          if (active && size === currentSize) onToken?.(token);
        };
        widgetId = window.turnstile.render(container, {
          sitekey: siteKey,
          size,
          callback: reportToken,
          "expired-callback": () => reportToken(""),
          "error-callback": () => reportToken(""),
        });
      };
      renderWidget();
      observer = new ResizeObserver(renderWidget);
      observer.observe(container);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      observer?.disconnect();
      if (widgetId !== undefined && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey, onToken, resetKey, retry]);

  if (!siteKey) return null;
  return (
    <div style={{ width: "100%" }}>
      <div ref={ref} style={{ minHeight: failed ? 0 : 65 }} data-turnstile-widget />
      {failed && (
        <Notice kind="error">
          Verification couldn’t load.{" "}
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => { setFailed(false); setRetry((value) => value + 1); }}>Try again</button>
        </Notice>
      )}
    </div>
  );
}
