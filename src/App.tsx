import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { GameSim } from './game/sim';
import type { GamePhase, HudSnapshot, SquadSpecies } from './game/types';
import { DioramaEngine } from './render/DioramaEngine';
import { Hud } from './ui/Hud';
import { type BestStats, Overlays } from './ui/Overlays';

const STORAGE_MUTED_KEY = 'hearthlight_muted_v1';
const STORAGE_STATS_KEY = 'hearthlight_stats_v1';

const DEFAULT_STATS: BestStats = {
  bestDay: 1,
  wins: 0,
  bestBerries: 0,
  bestHearthHp: 0,
};

function loadMutedPref(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMutedPref(muted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function loadBestStats(): BestStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_STATS_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<BestStats>;
    return {
      bestDay: typeof parsed.bestDay === 'number' ? parsed.bestDay : 1,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      bestBerries: typeof parsed.bestBerries === 'number' ? parsed.bestBerries : 0,
      bestHearthHp: typeof parsed.bestHearthHp === 'number' ? parsed.bestHearthHp : 0,
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveBestStats(stats: BestStats): void {
  try {
    window.localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<GameSim | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const engineRef = useRef<DioramaEngine | null>(null);
  const prevPhaseRef = useRef<GamePhase | null>(null);
  const prevSnuffedRef = useRef<number>(0);

  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);
  const [bestStats, setBestStats] = useState<BestStats>(() => loadBestStats());
  const [liveMessage, setLiveMessage] = useState<string>('');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const sim = new GameSim();
    const audio = new AudioEngine();
    const initialMuted = loadMutedPref();
    sim.setMuted(initialMuted);
    audio.setMuted(initialMuted);

    simRef.current = sim;
    audioRef.current = audio;

    const engine = new DioramaEngine(container, sim, {
      onSnapshot: (snap) => setSnapshot(snap),
      onAudioEvent: (ev) => audio.playEvent(ev),
    });
    engineRef.current = engine;
    setSnapshot(sim.getSnapshot());

    const removeUnlockListeners = () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };

    const unlockAudio = () => {
      audio.unlock();
      if (audio.isRunning()) {
        removeUnlockListeners();
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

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
        saveMutedPref(nextMuted);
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

      const isDialogOrPrimaryBtn =
        target?.tagName === 'BUTTON' &&
        (Boolean(target.closest('[role="dialog"]')) ||
          target.getAttribute('data-primary-action') === 'true');

      if (e.code === 'Space') {
        if (isDialogOrPrimaryBtn || target?.tagName === 'BUTTON') return;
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
        if (isDialogOrPrimaryBtn || target?.tagName === 'BUTTON') return;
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
      removeUnlockListeners();
      engine.dispose();
      audio.dispose();
      engineRef.current = null;
      audioRef.current = null;
      simRef.current = null;
    };
  }, []);

  // Sync Web Audio ambient / slow-mo filter, live announcer, and best run stats.
  useEffect(() => {
    if (!snapshot) return;

    audioRef.current?.setState({
      phase: snapshot.phase,
      isSlowMo: snapshot.isSlowMo,
      isPaused: snapshot.isPaused,
    });

    const prevPhase = prevPhaseRef.current;
    if (prevPhase !== snapshot.phase) {
      if (snapshot.phase === 'NIGHT_PHASE') {
        setLiveMessage(`Night wave ${snapshot.day} begins. ${snapshot.enemiesTotal} raiders approaching.`);
      } else if (snapshot.phase === 'DAWN_PHASE') {
        const earned = snapshot.dawnReport?.totalBerriesEarned ?? 0;
        setLiveMessage(`Dawn breaks on Day ${snapshot.day}. Earned ${earned} berries.`);
      } else if (snapshot.phase === 'VICTORY') {
        setLiveMessage(`Victory! The Hearth endured all ${snapshot.maxDays} days with ${snapshot.hearthHp} HP remaining.`);
        setBestStats((prev) => {
          const next: BestStats = {
            bestDay: Math.max(prev.bestDay, snapshot.day),
            wins: prev.wins + 1,
            bestBerries: Math.max(prev.bestBerries, snapshot.berries),
            bestHearthHp: Math.max(prev.bestHearthHp, snapshot.hearthHp),
          };
          saveBestStats(next);
          return next;
        });
      } else if (snapshot.phase === 'GAME_OVER') {
        setLiveMessage(`Defeat. The Hearth flickered out on Day ${snapshot.day}.`);
        setBestStats((prev) => {
          const next: BestStats = {
            ...prev,
            bestDay: Math.max(prev.bestDay, snapshot.day),
          };
          saveBestStats(next);
          return next;
        });
      }
      prevPhaseRef.current = snapshot.phase;
    }

    if (
      snapshot.phase === 'NIGHT_PHASE' &&
      snapshot.snuffedLanternCount > prevSnuffedRef.current
    ) {
      setLiveMessage(`Alert: ${snapshot.snuffedLanternCount} lantern post${snapshot.snuffedLanternCount === 1 ? '' : 's'} snuffed!`);
    }
    prevSnuffedRef.current = snapshot.snuffedLanternCount;
  }, [snapshot]);

  const sync = useCallback(() => {
    engineRef.current?.forceSnapshot();
  }, []);

  const handleStartGame = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    simRef.current?.startGame();
    sync();
  }, [sync]);

  const handleRestart = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    simRef.current?.restart();
    sync();
  }, [sync]);

  const handleContinueFromDawn = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    simRef.current?.continueFromDawn();
    sync();
  }, [sync]);

  const handleSelectCard = useCallback(
    (uid: string | null) => {
      audioRef.current?.playUi('select');
      simRef.current?.selectCard(uid);
      sync();
    },
    [sync],
  );

  const handleReroll = useCallback(() => {
    audioRef.current?.playUi('click');
    simRef.current?.rerollHand();
    sync();
  }, [sync]);

  const handleBuyExtraTile = useCallback(() => {
    audioRef.current?.playUi('extra_tile');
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
      audioRef.current?.playUi('select');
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
      audioRef.current?.playUi('click');
      simRef.current?.recruitSquad(species);
      sync();
    },
    [sync],
  );

  const handleUpgradeSquad = useCallback(
    (squadId: string) => {
      audioRef.current?.playUi('click');
      simRef.current?.upgradeSquad(squadId);
      sync();
    },
    [sync],
  );

  const handleRepairAll = useCallback(() => {
    audioRef.current?.playUi('repair');
    simRef.current?.repairAll();
    sync();
  }, [sync]);

  const handleTogglePause = useCallback(() => {
    audioRef.current?.playUi('click');
    simRef.current?.togglePause();
    sync();
  }, [sync]);

  const handleSetSpeed = useCallback(
    (speed: 'slow' | 1 | 2) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.playUi('click');
      if (speed === 'slow') {
        if (sim.isPaused) sim.togglePause();
        const isAutoSlowMoOnly =
          sim.phase === 'NIGHT_PHASE' && !sim.manualSlowMo && sim.selectedSquadId !== null;
        const isSlowNow =
          sim.phase === 'NIGHT_PHASE' && (sim.manualSlowMo || sim.selectedSquadId !== null);
        if (!isSlowNow) {
          sim.toggleSlowMo();
        } else if (sim.manualSlowMo) {
          sim.toggleSlowMo();
        } else if (isAutoSlowMoOnly) {
          sim.selectSquad(null);
        }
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
    saveMutedPref(next);
    sync();
  }, [sync]);

  const handleResetCamera = useCallback(() => {
    audioRef.current?.playUi('click');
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

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </div>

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
            bestStats={bestStats}
            onStartGame={handleStartGame}
            onContinueFromDawn={handleContinueFromDawn}
            onRestart={handleRestart}
          />
        </>
      )}
    </div>
  );
}
