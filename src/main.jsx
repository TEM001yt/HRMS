import React from "react";
import { createRoot } from "react-dom/client";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { api } from "../convex/_generated/api";
import App from "./App.jsx";
import "./styles.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
const root = createRoot(document.getElementById("root"));
const convexUrl = import.meta.env.VITE_CONVEX_URL;

if (!convexUrl) {
  root.render(<div className="loading"><div><h2>Convex is not configured</h2><p>Run <code>npm run dev:convex</code> and make sure VITE_CONVEX_URL is available to Vite.</p></div></div>);
} else {
  const convex = new ConvexReactClient(convexUrl);
  root.render(
    <React.StrictMode>
      <ConvexAuthProvider
        client={convex}
        api={{
          refreshSession: api.auth.refreshSession,
          signOut: api.auth.signOut,
          isAuthenticated: api.auth.isAuthenticated,
        }}
      >
        <App />
      </ConvexAuthProvider>
    </React.StrictMode>,
  );
}