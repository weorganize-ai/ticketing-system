import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    // Proxy the API during local dev so the frontend talks to it same-origin
    // (http://localhost:5173/api -> http://localhost:4000/api). This mirrors the
    // single-service production setup: no CORS, same-site cookies, and the
    // client's default same-origin BASE ("") just works. Override the target
    // with API_PROXY_TARGET if the API runs on a different port.
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET || "http://localhost:4000",
        changeOrigin: false,
      },
    },
  },
});
