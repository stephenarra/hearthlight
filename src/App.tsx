import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { getDailySeed } from './game/constants';
import { GameSim } from './game/sim';
import type { BoonId, CharterId, EnemyKind, GamePhase, HudSnapshot, PactId, SeasonTheme, SquadSpecies } from './game/types';
import { DioramaEngine } from './render/DioramaEngine';
import { Hud } from './ui/Hud';
import { JournalModal } from './ui/JournalModal';
import { type BestStats, Overlays } from './ui/Overlays';

const STORAGE_MUTED_KEY = 'hearthlight_muted_v1';
const STORAGE_STATS_KEY = 'hearthlight_stats_v1';
const STORAGE_SEASON_KEY = 'hearthlight_season_v1';
const STORAGE_CHARTER_KEY = 'hearthlight_charter_v1';
const STORAGE_DISCOVERED_KEY = 'hearthlight_discovered_v1';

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
      charterBestPacts:
        parsed.charterBestPacts && typeof parsed.charterBestPacts === 'object'
          ? parsed.charterBestPacts
          : {},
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

function loadSeasonTheme(): SeasonTheme {
  try {
    const raw = window.localStorage.getItem(STORAGE_SEASON_KEY);
    if (raw === 'autumn' || raw === 'frost' || raw === 'spring') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'autumn';
}

function saveSeasonTheme(theme: SeasonTheme): void {
  try {
    window.localStorage.setItem(STORAGE_SEASON_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

function loadCharterPref(): CharterId {
  try {
    const raw = window.localStorage.getItem(STORAGE_CHARTER_KEY);
    if (raw === 'hearthwardens' || raw === 'riverfolk' || raw === 'foragers' || raw === 'lampliters') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'hearthwardens';
}

function saveCharterPref(charterId: CharterId): void {
  try {
    window.localStorage.setItem(STORAGE_CHARTER_KEY, charterId);
  } catch {
    // ignore storage errors
  }
}

function loadDiscoveredIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_DISCOVERED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveDiscoveredIds(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_DISCOVERED_KEY, JSON.stringify(ids));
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
  const journalOpenRef = useRef<boolean>(false);

  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);
  const [bestStats, setBestStats] = useState<BestStats>(() => loadBestStats());
  const [liveMessage, setLiveMessage] = useState<string>('');
  const [journalOpen, setJournalOpen] = useState<boolean>(false);
  const [journalEnemy, setJournalEnemy] = useState<EnemyKind | null>(null);
  const [hasTabbed, setHasTabbed] = useState(false);
  const [isDailyRun, setIsDailyRun] = useState<boolean>(false);
  const [persistedDiscovered, setPersistedDiscovered] = useState<string[]>(() => loadDiscoveredIds());

  useEffect(() => {
    journalOpenRef.current = journalOpen;
  }, [journalOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const sim = new GameSim();
    const audio = new AudioEngine();
    const initialMuted = loadMutedPref();
    const initialSeason = loadSeasonTheme();
    const initialCharter = loadCharterPref();
    sim.setMuted(initialMuted);
    sim.setSeasonTheme(initialSeason);
    sim.setCharter(initialCharter);
    audio.setMuted(initialMuted);

    simRef.current = sim;
    audioRef.current = audio;

    const engine = new DioramaEngine(container, sim, {
      onSnapshot: (snap) => setSnapshot(snap),
      onAudioEvent: (ev) => audio.playEvent(ev),
      onPreviewEnemy: (kind) => {
        audio.playUi('click');
        setJournalEnemy(kind);
        setJournalOpen(true);
      },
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
      if (e.key === 'Tab') {
        setHasTabbed(true);
        return;
      }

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
        if (journalOpenRef.current) {
          setJournalOpen(false);
          return;
        }
        sim.handleEscape();
        engine.forceSnapshot();
        return;
      }

      if (key === 'j' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (!journalOpenRef.current) setJournalEnemy(null);
        setJournalOpen((open) => !open);
        return;
      }

      if (journalOpenRef.current) {
        // Do not let Space/Enter or gameplay shortcuts fire while Journal is open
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
          return;
        } else if (sim.phase === 'DAWN_PHASE') {
          sim.continueFromDawn();
        } else if (sim.phase === 'DAY_PHASE') {
          sim.ringDuskBell();
        } else if (sim.phase === 'NIGHT_PHASE' && sim.armedAbilitySquadId) {
          sim.triggerSquadAbility(sim.armedAbilitySquadId, sim.hoveredTile ?? undefined);
        } else if (sim.phase === 'NIGHT_PHASE' && sim.selectedSquadId) {
          sim.armAbility(sim.selectedSquadId);
        } else if (sim.phase === 'NIGHT_PHASE') {
          sim.toggleSlowMo();
        }
        engine.forceSnapshot();
        return;
      }

      if (e.code === 'Enter') {
        if (isDialogOrPrimaryBtn || target?.tagName === 'BUTTON') return;
        if (sim.phase === 'DAWN_PHASE') {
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
        const pathLabel =
          snapshot.victoryPath === 'illumination'
            ? 'All Lights On'
            : snapshot.victoryPath === 'harvest'
              ? 'Big Feast'
              : 'Safe & Sound';
        setLiveMessage(
          `Victory (${pathLabel})! Achieved on Day ${snapshot.day} with ${snapshot.hearthHp} Hearth HP remaining.`,
        );
        setBestStats((prev) => {
          const prevPact = prev.charterBestPacts?.[snapshot.charterId];
          const pactCount = snapshot.activePacts.length;
          const nextCharterBest =
            prevPact === undefined ? pactCount : Math.max(prevPact, pactCount);
          const next: BestStats = {
            bestDay: Math.max(prev.bestDay, snapshot.day),
            wins: prev.wins + 1,
            bestBerries: Math.max(prev.bestBerries, snapshot.berries),
            bestHearthHp: Math.max(prev.bestHearthHp, snapshot.hearthHp),
            charterBestPacts: {
              ...(prev.charterBestPacts ?? {}),
              [snapshot.charterId]: nextCharterBest,
            },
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
      setLiveMessage(`Alert: ${snapshot.snuffedLanternCount} lantern post${snapshot.snuffedLanternCount === 1 ? '' : 's'} went out!`);
    }
    prevSnuffedRef.current = snapshot.snuffedLanternCount;
  }, [snapshot]);

  // Persist newly discovered Codex entries across runs.
  useEffect(() => {
    if (!snapshot || !snapshot.discoveredIds.length) return;
    setPersistedDiscovered((prev) => {
      const merged = new Set(prev);
      let changed = false;
      for (const id of snapshot.discoveredIds) {
        if (!merged.has(id)) {
          merged.add(id);
          changed = true;
        }
      }
      if (!changed) return prev;
      const next = Array.from(merged);
      saveDiscoveredIds(next);
      return next;
    });
  }, [snapshot?.discoveredIds]);

  const mergedDiscoveredIds = useMemo(() => {
    const set = new Set(persistedDiscovered);
    if (snapshot?.discoveredIds) {
      for (const id of snapshot.discoveredIds) {
        set.add(id);
      }
    }
    return Array.from(set);
  }, [persistedDiscovered, snapshot?.discoveredIds]);

  const sync = useCallback(() => {
    engineRef.current?.forceSnapshot();
  }, []);

  const handlePickBoon = useCallback(
    (boonId: BoonId) => {
      audioRef.current?.playUi('click');
      simRef.current?.pickBoon(boonId);
      sync();
    },
    [sync],
  );

  const handleContinueEndless = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    simRef.current?.continueEndless();
    sync();
  }, [sync]);

  const handleSetSeasonTheme = useCallback(
    (theme: SeasonTheme) => {
      audioRef.current?.playUi('click');
      simRef.current?.setSeasonTheme(theme);
      saveSeasonTheme(theme);
      sync();
    },
    [sync],
  );

  const handleSelectCharter = useCallback(
    (charterId: CharterId) => {
      audioRef.current?.playUi('click');
      simRef.current?.setCharter(charterId);
      saveCharterPref(charterId);
      sync();
    },
    [sync],
  );

  const handleTogglePact = useCallback(
    (pactId: PactId) => {
      audioRef.current?.playUi('click');
      simRef.current?.togglePact(pactId);
      sync();
    },
    [sync],
  );

  const handleOpenJournal = useCallback(() => {
    setJournalEnemy(null);
    audioRef.current?.playUi('click');
    setJournalOpen(true);
  }, []);

  const handleCloseJournal = useCallback(() => {
    audioRef.current?.playUi('click');
    setJournalOpen(false);
  }, []);

  const handleStartGame = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    setIsDailyRun(false);
    simRef.current?.startGame();
    sync();
  }, [sync]);

  const handleStartDaily = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    setIsDailyRun(true);
    simRef.current?.startGame(getDailySeed());
    sync();
  }, [sync]);

  const handleRestart = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    setIsDailyRun(false);
    simRef.current?.restart();
    sync();
  }, [sync]);

  const handleReturnToTitle = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playUi('click');
    setIsDailyRun(false);
    simRef.current?.returnToTitle();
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

  const handleOfferFeast = useCallback(() => {
    audioRef.current?.playUi('click');
    simRef.current?.offerFeastBerries();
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
      sim.armAbility(squadId);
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

  const handleDismissHover = useCallback(() => {
    simRef.current?.setHoveredTile(null);
    sync();
  }, [sync]);

  const isNight = snapshot?.phase === 'NIGHT_PHASE';
  const isSlowMo = Boolean(snapshot?.isSlowMo);

  useEffect(() => {
    const meta = document.getElementById('theme-color-meta');
    if (meta) {
      meta.setAttribute('content', isNight ? '#262135' : '#F3ECE0');
    }
  }, [isNight]);

  return (
    <div className={`app-root${hasTabbed ? ' has-tabbed' : ''}`}>
      {/* Shared subtle Beatrix Potter stationery SVG filters */}
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}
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
            {/* Wild low-frequency warp breaks up any underlying ellipse into natural wet blooms */}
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
            {/* Modulate interior alpha with cloudy wet-paper density so it never reads as flat opacity */}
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
            {/* Whisper-soft broken capillary tea-stain pooling (only appears in organic patches) */}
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
        className="diorama-canvas-container"
        role="application"
        aria-label="The Unfaded Wood 3D Woodland Diorama"
      />
      <div className={`paper-grain-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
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
            boardRef={containerRef}
            isDailyRun={isDailyRun}
            onSelectCard={handleSelectCard}
            onReroll={handleReroll}
            onOfferFeast={handleOfferFeast}
            onRingDuskBell={handleRingDuskBell}
            onSelectSquad={handleSelectSquad}
            onTriggerAbility={handleTriggerAbility}
            onUpgradeSquad={handleUpgradeSquad}
            onRepairAll={handleRepairAll}
            onTogglePause={handleTogglePause}
            onSetSpeed={handleSetSpeed}
            onToggleMute={handleToggleMute}
            onResetCamera={handleResetCamera}
            onSetSeasonTheme={handleSetSeasonTheme}
            onOpenJournal={handleOpenJournal}
            onRestartRun={handleRestart}
            onReturnToTitle={handleReturnToTitle}
            onDismissHover={handleDismissHover}
          />
          <Overlays
            snapshot={snapshot}
            bestStats={bestStats}
            onStartGame={handleStartGame}
            onStartDaily={handleStartDaily}
            onContinueFromDawn={handleContinueFromDawn}
            onRestart={handleRestart}
            onPickBoon={handlePickBoon}
            onContinueEndless={handleContinueEndless}
            onSelectCharter={handleSelectCharter}
            onTogglePact={handleTogglePact}
          />
          <JournalModal
            isOpen={journalOpen}
            focusEnemy={journalEnemy}
            onClose={handleCloseJournal}
            discoveredIds={mergedDiscoveredIds}
            activeBoons={snapshot.activeBoons}
          />
        </>
      )}
    </div>
  );
}
