import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { TRAIL_DEFAULT_SEEDS } from './game/trailRules';
import { TrailSim } from './game/trailSim';
import type { TrailKeeperId, TrailSnapshot } from './game/trailTypes';
import { DioramaEngine } from './render/DioramaEngine';
import { TrailcraftHud } from './ui/TrailcraftHud';

export interface TrailcraftModeProps {
  onExit?: () => void;
}

const DEFAULT_SEED = TRAIL_DEFAULT_SEEDS[0]?.seed ?? 101;

function randomSeed(): number {
  return Math.floor(1000 + Math.random() * 899999);
}

export const TrailcraftMode: React.FC<TrailcraftModeProps> = ({ onExit }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<TrailSim | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const engineRef = useRef<DioramaEngine | null>(null);

  const [selectedSeed, setSelectedSeed] = useState<number | null>(DEFAULT_SEED);
  const [selectedKeeper, setSelectedKeeper] = useState<TrailKeeperId>('badger');
  const [trailSnap, setTrailSnap] = useState<TrailSnapshot>(() => {
    const initial = new TrailSim(DEFAULT_SEED, 'badger');
    initial.returnToTitle();
    return initial.getTrailSnapshot();
  });

  const syncSnap = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    engineRef.current?.forceSnapshot();
    setTrailSnap(sim.getTrailSnapshot());
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const sim = new TrailSim(DEFAULT_SEED, 'badger');
    sim.returnToTitle();
    const audio = new AudioEngine();
    simRef.current = sim;
    audioRef.current = audio;

    const engine = new DioramaEngine(container, sim, {
      onSnapshot: () => {
        const snap = sim.getTrailSnapshot();
        setTrailSnap(snap);
        audio.setState({
          phase: snap.phase,
          isSlowMo: false,
          isPaused: snap.isPaused,
        });
      },
      onAudioEvent: (ev) => {
        audio.playEvent(ev);
      },
      onPreviewEnemy: () => {
        // Trailcraft shows enemies directly on the 3D board during Night.
      },
    });
    engineRef.current = engine;
    setTrailSnap(sim.getTrailSnapshot());

    return () => {
      engine.dispose();
      engineRef.current = null;
      audio.dispose();
      audioRef.current = null;
      simRef.current = null;
    };
  }, []);

  const handleSelectSeed = useCallback(
    (seed: number | null) => {
      setSelectedSeed(seed);
      audioRef.current?.unlock();
      audioRef.current?.playUi('select');
      const sim = simRef.current;
      if (sim && seed !== null && sim.phase === 'TITLE') {
        sim.startNewRun(seed, selectedKeeper);
        sim.returnToTitle();
        syncSnap();
      }
    },
    [selectedKeeper, syncSnap],
  );

  const handleSelectKeeper = useCallback(
    (keeperId: TrailKeeperId) => {
      setSelectedKeeper(keeperId);
      audioRef.current?.unlock();
      audioRef.current?.playUi('select');
      simRef.current?.setKeeper(keeperId);
      syncSnap();
    },
    [syncSnap],
  );

  const handlePlay = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    const seedToUse = selectedSeed ?? randomSeed();
    sim.startGame(seedToUse, selectedKeeper);
    syncSnap();
  }, [selectedKeeper, selectedSeed, syncSnap]);

  const handlePocket = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    const ok = sim.pocketOrSwapActiveCard();
    audioRef.current?.playUi(ok ? 'select' : 'invalid');
    syncSnap();
  }, [syncSnap]);

  const handleSkip = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    const ok = sim.skipActiveCard();
    audioRef.current?.playUi(ok ? 'click' : 'invalid');
    syncSnap();
  }, [syncSnap]);

  const handleBuyTile = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    const ok = sim.buyExtraCard();
    audioRef.current?.playUi(ok ? 'extra_tile' : 'invalid');
    syncSnap();
  }, [syncSnap]);

  const handleRingBell = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    const ok = sim.ringBell();
    audioRef.current?.playUi(ok ? 'click' : 'invalid');
    syncSnap();
  }, [syncSnap]);

  const handleContinueDawn = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    sim.continueFromDawn();
    syncSnap();
  }, [syncSnap]);

  const handlePickDraft = useCallback(
    (index: number) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.unlock();
      const ok = sim.pickDraft(index);
      audioRef.current?.playUi(ok ? 'extra_tile' : 'invalid');
      syncSnap();
    },
    [syncSnap],
  );

  const handleSkipDraft = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    const ok = sim.skipDraft();
    audioRef.current?.playUi(ok ? 'click' : 'invalid');
    syncSnap();
  }, [syncSnap]);

  const handleCancelLanternMove = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.playUi('click');
    sim.cancelMoveLantern();
    syncSnap();
  }, [syncSnap]);

  const handleToggleSpeed = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('select');
    const next: 1 | 2 = sim.getTrailSnapshot().speedPreference === 2 ? 1 : 2;
    sim.setSpeedPreference(next);
    syncSnap();
  }, [syncSnap]);

  const handleTogglePause = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    sim.togglePause();
    syncSnap();
  }, [syncSnap]);

  const handleToggleMute = useCallback(() => {
    const sim = simRef.current;
    const audio = audioRef.current;
    if (!sim || !audio) return;
    const nextMuted = !sim.getAudioMuted();
    sim.setMuted(nextMuted);
    audio.setMuted(nextMuted);
    if (!nextMuted) {
      audio.unlock();
      audio.playUi('select');
    }
    syncSnap();
  }, [syncSnap]);

  const handleResetCamera = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    engineRef.current?.resetCamera();
  }, []);

  const handleRestart = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    sim.restart();
    syncSnap();
  }, [syncSnap]);

  const handleReplayMap = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    const current = sim.getTrailSnapshot();
    sim.startGame(current.seed, current.keeperId);
    syncSnap();
  }, [syncSnap]);

  const handleNewRun = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    const current = sim.getTrailSnapshot();
    sim.startGame(randomSeed(), current.keeperId);
    syncSnap();
  }, [syncSnap]);

  const handleBackToTitle = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    sim.returnToTitle();
    syncSnap();
  }, [syncSnap]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const sim = simRef.current;
      if (!sim) return;
      const snap = sim.getTrailSnapshot();

      if (e.key === 'p' || e.key === 'P') {
        if (snap.phase === 'DAY_PHASE') {
          e.preventDefault();
          handlePocket();
        }
        return;
      }

      if (e.key === 's' || e.key === 'S') {
        if (snap.phase === 'DAY_PHASE') {
          e.preventDefault();
          handleSkip();
        }
        return;
      }

      if (e.key === 'b' || e.key === 'B') {
        if (snap.phase === 'DAY_PHASE') {
          e.preventDefault();
          handleBuyTile();
        }
        return;
      }

      if (e.key === ' ' || e.key === 'Enter') {
        if (snap.phase === 'DAY_PHASE' && snap.queueRemaining === 0) {
          e.preventDefault();
          handleRingBell();
        } else if (snap.phase === 'DAWN_PHASE' && snap.draftChoices.length === 0) {
          e.preventDefault();
          handleContinueDawn();
        } else if (snap.phase === 'NIGHT_PHASE') {
          e.preventDefault();
          handleTogglePause();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        sim.cancelMoveLantern();
        sim.handleEscape();
        syncSnap();
        return;
      }

      if (e.key === '1' || e.key === '2') {
        const speed: 1 | 2 = e.key === '2' ? 2 : 1;
        if (snap.speedPreference !== speed) {
          audioRef.current?.unlock();
          audioRef.current?.playUi('select');
          sim.setSpeedPreference(speed);
          syncSnap();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBuyTile, handleContinueDawn, handlePocket, handleRingBell, handleSkip, handleTogglePause, syncSnap]);

  const isNight = trailSnap.phase === 'NIGHT_PHASE';

  return (
    <div className="tc-shell">
      <svg
        width="0"
        height="0"
        style={{ position: 'absolute', pointerEvents: 'none' }}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <filter id="hl-deckle" x="-3%" y="-3%" width="106%" height="106%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.032"
              numOctaves="3"
              seed="17"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="1.85"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
          <filter id="hl-ink-wobble" x="-4%" y="-4%" width="108%" height="108%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.055"
              numOctaves="2"
              seed="9"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="1.15"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
          <filter id="hl-wash-bleed" x="-35%" y="-35%" width="170%" height="170%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.011 0.016"
              numOctaves="4"
              seed="14"
              result="macroNoise"
            />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.036"
              numOctaves="3"
              seed="27"
              result="cloudNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="macroNoise"
              scale="46"
              xChannelSelector="R"
              yChannelSelector="G"
              result="warped"
            />
            <feDisplacementMap
              in="warped"
              in2="cloudNoise"
              scale="12"
              xChannelSelector="R"
              yChannelSelector="G"
              result="disp"
            />
            <feColorMatrix
              in="cloudNoise"
              type="matrix"
              values="0 0 0 0 1
                      0 0 0 0 1
                      0 0 0 0 1
                      0.95 0 0 0 0.42"
              result="cloudMask"
            />
            <feComposite in="disp" in2="cloudMask" operator="in" result="cloudyWash" />
            <feGaussianBlur in="cloudyWash" stdDeviation="4.2" result="softWash" />
            <feGaussianBlur in="disp" stdDeviation="1.6" result="midSoft" />
            <feMorphology in="midSoft" operator="erode" radius="4" result="inner" />
            <feComposite in="midSoft" in2="inner" operator="out" result="edgeRing" />
            <feComposite in="edgeRing" in2="cloudMask" operator="in" result="brokenEdge" />
            <feColorMatrix
              in="brokenEdge"
              type="matrix"
              values="0.58 0 0 0 0
                      0 0.54 0 0 0
                      0 0 0.46 0 0
                      0 0 0 0.14 0"
              result="faintRim"
            />
            <feGaussianBlur in="faintRim" stdDeviation="2.2" result="softRim" />
            <feMerge>
              <feMergeNode in="softWash" />
              <feMergeNode in="softRim" />
            </feMerge>
          </filter>
        </defs>
      </svg>

      <div
        ref={containerRef}
        className="tc-canvas"
        role="application"
        aria-label="Hearthlight Trailcraft 3D Woodland Diorama"
      />
      <div className={`paper-grain-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
      <div className={`vignette-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
      <TrailcraftHud
        snap={trailSnap}
        selectedSeed={selectedSeed}
        selectedKeeper={selectedKeeper}
        onSelectSeed={handleSelectSeed}
        onSelectKeeper={handleSelectKeeper}
        onPlay={handlePlay}
        onExit={onExit}
        onPocket={handlePocket}
        onSkip={handleSkip}
        onBuyTile={handleBuyTile}
        onRingBell={handleRingBell}
        onContinueDawn={handleContinueDawn}
        onPickDraft={handlePickDraft}
        onSkipDraft={handleSkipDraft}
        onCancelLanternMove={handleCancelLanternMove}
        onToggleSpeed={handleToggleSpeed}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onResetCamera={handleResetCamera}
        onRestart={handleRestart}
        onReplayMap={handleReplayMap}
        onNewRun={handleNewRun}
        onBackToTitle={handleBackToTitle}
      />
    </div>
  );
};

export default TrailcraftMode;
