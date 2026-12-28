import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

const demoParam =
  typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('demo')
    : null;

const CottagePreview = lazy(() =>
  import('./demo/CottagePreview').then((m) => ({ default: m.CottagePreview }))
);
const BadgerPreview = lazy(() =>
  import('./demo/BadgerPreview').then((m) => ({ default: m.BadgerPreview }))
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {demoParam === 'cottage' ? (
      <Suspense fallback={null}>
        <CottagePreview />
      </Suspense>
    ) : demoParam === 'badger' ? (
      <Suspense fallback={null}>
        <BadgerPreview />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
);
