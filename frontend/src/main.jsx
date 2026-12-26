import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

// Register PWA Service Worker in production or supported browsers
if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.log('PWA SW registration error:', err);
    });
  });
}

// Error tracking: only when a Sentry DSN is set at build time. Loaded lazily
// so the app doesn't carry Sentry's code when it's off.
if (import.meta.env.VITE_SENTRY_DSN) {
  const secret = /(\/(?:r|c|join|review-links|calendar-links|invites\/accept)\/)[^/?#"\s]+|#[A-Za-z0-9_-]{40,}/g;
  const clean = (x) => { try { return JSON.parse(JSON.stringify(x).replace(secret, (m, before) => `${before || '#'}…`)); } catch { return null; } };
  import('@sentry/react').then((Sentry) => {
    Sentry.init({
      dsn: import.meta.env.VITE_SENTRY_DSN,
      environment: import.meta.env.MODE,
      sendDefaultPii: false,
      // Some addresses work without signing in (review, calendar, invite and
      // password links): what comes after them stays out of the reports.
      beforeSend: (event) => clean(event),
      beforeBreadcrumb: (crumb) => clean(crumb),
      tracesSampleRate: 0
    });
  }).catch(() => { /* reporting is optional */ });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
