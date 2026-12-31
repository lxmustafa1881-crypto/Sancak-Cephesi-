import { createRoot } from 'react-dom/client';
import App from '../App.tsx';
import { FirebaseErrorBoundary } from '../components/FirebaseErrorBoundary.tsx';
import '../index.css';

// Enforce landscape orientation lock on mobile APK WebViews
try {
  const so = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
  if (so && typeof so.lock === 'function') {
    so.lock('landscape').catch(() => {});
  }
} catch {
  // ignore unsupported orientation API
}

createRoot(document.getElementById('root')!).render(
  <FirebaseErrorBoundary>
    <App />
  </FirebaseErrorBoundary>
);
