import { StrictMode, lazy, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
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
const ExpeditionMode = lazy(() => import('./ExpeditionMode'));
const TrailcraftMode = lazy(() => import('./TrailcraftMode'));

function Game() {
  const [expeditionOpen, setExpeditionOpen] = useState(demoParam === 'expedition');
  const [trailcraftOpen, setTrailcraftOpen] = useState(demoParam === 'trailcraft');
  const [shortCampaignOpen, setShortCampaignOpen] = useState(false);
  if (trailcraftOpen) {
    return (
      <Suspense fallback={<div className="sr-only" role="status">Opening Trailcraft…</div>}>
        <TrailcraftMode onExit={() => setTrailcraftOpen(false)} />
      </Suspense>
    );
  }
  if (shortCampaignOpen) {
    return <App key="short" shortCampaign onExitShortCampaign={() => setShortCampaignOpen(false)} />;
  }
  return expeditionOpen ? (
    <Suspense fallback={<div className="sr-only" role="status">Opening the expedition…</div>}>
      <ExpeditionMode onExit={() => setExpeditionOpen(false)} />
    </Suspense>
  ) : (
    <App
      key="standard"
      onOpenShortCampaign={() => setShortCampaignOpen(true)}
      onOpenTrailcraft={() => setTrailcraftOpen(true)}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isStudio ? (
      <Suspense fallback={null}>
        <AssetStudio initialAsset={initialStudioAsset} initialLineup={lineupParam} />
      </Suspense>
    ) : (
      <Game />
    )}
  </StrictMode>
);
