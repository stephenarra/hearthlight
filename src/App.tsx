import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { GameSim } from './game/sim';
import type { HudSnapshot, SquadSpecies } from './game/types';
import { DioramaEngine } from './render/DioramaEngine';
import { Hud } from './ui/Hud';
import { Overlays } from './ui/Overlays';

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<GameSim | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const engineRef = useRef<DioramaEngine | null>(null);

  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const sim = new GameSim();
    const audio = new AudioEngine();
    simRef.current = sim;
    audioRef.current = audio;

    const engine = new DioramaEngine(container, sim, {
      onSnapshot: (snap) => setSnapshot(snap),
      onAudioEvent: (ev) => audio.playEvent(ev),
    });
    engineRef.current = engine;
    setSnapshot(sim.getSnapshot());

    const unlockAudio = () => {
      audio.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (inEditable) return;

      const key = e.key.toLowerCase();

      if (key === 'escape') {
        e.preventDefault();
        sim.handleEscape();
        engine.forceSnapshot();
        return;
      }

      if (key === 'r' && !e.metaKey && !e.ctrlKey) {
        engine.resetCamera();
        return;
      }

      if (key === 'm' && !e.metaKey && !e.ctrlKey) {
        const nextMuted = !sim.muted;
        sim.setMuted(nextMuted);
        audio.setMuted(nextMuted);
        engine.forceSnapshot();
        return;
      }

      if (key === 'p' && sim.phase === 'NIGHT_PHASE') {
        e.preventDefault();
        sim.togglePause();
        engine.forceSnapshot();
        return;
      }

      if (['1', '2', '3', '4'].includes(key)) {
        const idx = Number(key) - 1;
        const squad = sim.squads[idx];
        if (squad && (sim.phase === 'DAY_PHASE' || sim.phase === 'NIGHT_PHASE')) {
          e.preventDefault();
          const nextId = sim.selectedSquadId === squad.id ? null : squad.id;
          sim.selectSquad(nextId);
          engine.forceSnapshot();
        }
        return;
      }

      if (e.code === 'Space') {
        // Avoid double-firing when a focused button also handles Space.
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        if (sim.phase === 'TITLE') {
          sim.startGame();
        } else if (sim.phase === 'DAWN_PHASE') {
          sim.continueFromDawn();
        } else if (sim.phase === 'DAY_PHASE') {
          sim.ringDuskBell();
        } else if (sim.phase === 'NIGHT_PHASE' && sim.selectedSquadId) {
          sim.triggerSquadAbility(sim.selectedSquadId, sim.hoveredTile ?? undefined);
        } else if (sim.phase === 'NIGHT_PHASE') {
          sim.toggleSlowMo();
        }
        engine.forceSnapshot();
        return;
      }

      if (e.code === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        if (sim.phase === 'TITLE') {
          e.preventDefault();
          sim.startGame();
          engine.forceSnapshot();
        } else if (sim.phase === 'DAWN_PHASE') {
          e.preventDefault();
          sim.continueFromDawn();
          engine.forceSnapshot();
        } else if (sim.phase === 'VICTORY' || sim.phase === 'GAME_OVER') {
          e.preventDefault();
          sim.restart();
          engine.forceSnapshot();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      engine.dispose();
      audio.dispose();
      engineRef.current = null;
      audioRef.current = null;
      simRef.current = null;
    };
  }, []);

  const sync = useCallback(() => {
    engineRef.current?.forceSnapshot();
  }, []);

  const handleStartGame = useCallback(() => {
    audioRef.current?.unlock();
    simRef.current?.startGame();
    sync();
  }, [sync]);

  const handleRestart = useCallback(() => {
    audioRef.current?.unlock();
    simRef.current?.restart();
    sync();
  }, [sync]);

  const handleContinueFromDawn = useCallback(() => {
    audioRef.current?.unlock();
    simRef.current?.continueFromDawn();
    sync();
  }, [sync]);

  const handleSelectCard = useCallback(
    (uid: string | null) => {
      simRef.current?.selectCard(uid);
      sync();
    },
    [sync],
  );

  const handleReroll = useCallback(() => {
    simRef.current?.rerollHand();
    sync();
  }, [sync]);

  const handleBuyExtraTile = useCallback(() => {
    simRef.current?.buyExtraTile();
    sync();
  }, [sync]);

  const handleRingDuskBell = useCallback(() => {
    audioRef.current?.unlock();
    simRef.current?.ringDuskBell();
    sync();
  }, [sync]);

  const handleSelectSquad = useCallback(
    (squadId: string | null) => {
      simRef.current?.selectSquad(squadId);
      sync();
    },
    [sync],
  );

  const handleTriggerAbility = useCallback(
    (squadId: string) => {
      const sim = simRef.current;
      if (!sim) return;
      sim.triggerSquadAbility(squadId, sim.hoveredTile ?? undefined);
      sync();
    },
    [sync],
  );

  const handleRecruitSquad = useCallback(
    (species: SquadSpecies) => {
      simRef.current?.recruitSquad(species);
      sync();
    },
    [sync],
  );

  const handleUpgradeSquad = useCallback(
    (squadId: string) => {
      simRef.current?.upgradeSquad(squadId);
      sync();
    },
    [sync],
  );

  const handleRepairAll = useCallback(() => {
    simRef.current?.repairAll();
    sync();
  }, [sync]);

  const handleTogglePause = useCallback(() => {
    simRef.current?.togglePause();
    sync();
  }, [sync]);

  const handleSetSpeed = useCallback(
    (speed: 'slow' | 1 | 2) => {
      const sim = simRef.current;
      if (!sim) return;
      if (speed === 'slow') {
        if (sim.isPaused) sim.togglePause();
        if (!sim.manualSlowMo) sim.toggleSlowMo();
      } else {
        sim.setSpeedPreference(speed);
      }
      sync();
    },
    [sync],
  );

  const handleToggleMute = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    const next = !sim.muted;
    sim.setMuted(next);
    audioRef.current?.setMuted(next);
    sync();
  }, [sync]);

  const handleResetCamera = useCallback(() => {
    engineRef.current?.resetCamera();
  }, []);

  const isNight = snapshot?.phase === 'NIGHT_PHASE';
  const isSlowMo = Boolean(snapshot?.isSlowMo);

  return (
    <div className="app-root">
      <div
        ref={containerRef}
        className="diorama-canvas-container"
        role="application"
        aria-label="Hearthlight 3D Woodland Diorama"
      />
      <div className="paper-grain-overlay" aria-hidden="true" />
      <div
        className={`vignette-overlay${isNight ? ' is-night' : ''}${isSlowMo ? ' is-slowmo' : ''}`}
        aria-hidden="true"
      />

      {snapshot && (
        <>
          <Hud
            snapshot={snapshot}
            onSelectCard={handleSelectCard}
            onReroll={handleReroll}
            onBuyExtraTile={handleBuyExtraTile}
            onRingDuskBell={handleRingDuskBell}
            onSelectSquad={handleSelectSquad}
            onTriggerAbility={handleTriggerAbility}
            onRecruitSquad={handleRecruitSquad}
            onUpgradeSquad={handleUpgradeSquad}
            onRepairAll={handleRepairAll}
            onTogglePause={handleTogglePause}
            onSetSpeed={handleSetSpeed}
            onToggleMute={handleToggleMute}
            onResetCamera={handleResetCamera}
          />
          <Overlays
            snapshot={snapshot}
            onStartGame={handleStartGame}
            onContinueFromDawn={handleContinueFromDawn}
            onRestart={handleRestart}
          />
        </>
      )}
    </div>
  );
}
