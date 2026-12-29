import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { TrailcraftMode } from './TrailcraftMode';
import './index.css';

const params =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const demoParam = params?.get('demo') ?? null;
const assetParam = params?.get('asset') ?? null;
const lineupParam = params?.get('lineup') ?? null;

const isStudio =
  demoParam === 'studio' ||
  demoParam === 'preview' ||
  demoParam === 'cottage' ||
  demoParam === 'badger';

const initialStudioAsset =
  assetParam ??
  (demoParam === 'cottage' ? 'cottage' : demoParam === 'badger' ? 'badger' : null);

const AssetStudio = lazy(() =>
  import('./demo/AssetStudio').then((m) => ({ default: m.AssetStudio }))
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isStudio ? (
      <Suspense fallback={null}>
        <AssetStudio initialAsset={initialStudioAsset} initialLineup={lineupParam} />
      </Suspense>
    ) : (
      <TrailcraftMode />
    )}
  </StrictMode>
);
