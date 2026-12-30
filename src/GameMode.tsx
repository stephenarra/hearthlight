import './GameMode.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { getDailyLabel, getDailySeed } from './game/constants';
import { leaveDawn, newCheckpoint, playAction, replayCheckpoint, undoIndex, type Checkpoint, type PlanAction } from './game/journal';
import { GAME_TITLE, RUN_DEFAULT_SEEDS, RUN_KEEPERS } from './game/rules';
import { Sim } from './game/sim';
import type { KeeperId } from './game/runTypes';
import { DioramaEngine } from './render/DioramaEngine';
import { readBestRuns, readRun, readSound, readWins, recordBestRun, writeLocal, type SoundSettings } from './storage';
import { downloadPostcard, mapName } from './ui/postcard';
import { ENEMY_NAMES, GameHud } from './ui/GameHud';

export interface GameModeProps {
  onExit?: () => void;
}

const DEFAULT_SEED = RUN_DEFAULT_SEEDS[0].seed;

function randomSeed(): number {
  return Math.floor(1000 + Math.random() * 899999);
}

export const GameMode: React.FC<GameModeProps> = ({ onExit }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<DioramaEngine | null>(null);
  const [audio] = useState(() => new AudioEngine());
  const [sound, setSound] = useState(readSound);
  const [saved, setSaved] = useState(readRun);
  const journal = useRef(saved);
  const completedJournal = useRef<Checkpoint | null>(null);
  const [wins, setWins] = useState(readWins);
  const winBook = useRef(wins);
  const [bestRuns, setBestRuns] = useState(readBestRuns);
  const dailySeed = getDailySeed();
  const dailyLabel = getDailyLabel();
  const [selectedSeed, setSelectedSeed] = useState<number | null>(DEFAULT_SEED);
  const [selectedKeeper, setSelectedKeeper] = useState<KeeperId>('badger');
  const [sim] = useState(() => {
    const initial = new Sim(DEFAULT_SEED, 'badger');
    initial.returnToTitle();
    initial.setMuted(sound.muted);
    audio.setVolumes(sound.effects, sound.ambience);
    audio.setMuted(sound.muted);
    return initial;
  });
  const [runSnap, setRunSnap] = useState(() => sim.getRunSnapshot());
  const [status, setStatus] = useState<'loading' | 'ready' | 'lost' | 'error'>('loading');
  const [announcement, setAnnouncement] = useState('');
  const [notice, setNotice] = useState('');
  const [enemyInfo, setEnemyInfo] = useState('');
  const [network, setNetwork] = useState(false);
  const [held, setHeld] = useState(false);
  const networkVisible = runSnap.phase === 'DAY_PHASE' && (network || held);
  const menuPaused = useRef(false);
  const inspecting = useRef(false);
  const activeRun = useRef(false);
  const pendingNight = useRef(false);

  useEffect(() => {
    if (!enemyInfo && !notice) return;
    const timer = window.setTimeout(() => { setEnemyInfo(''); setNotice(''); }, 4200);
    return () => window.clearTimeout(timer);
  }, [enemyInfo, notice]);

  const save = useCallback(() => {
    setSaved(journal.current);
    if (!writeLocal('run', journal.current)) setNotice('Your browser can’t save right now. Keep this tab open to keep playing.');
  }, []);

  const sync = useCallback(() => {
    if (activeRun.current && pendingNight.current && sim.phase === 'DAWN_PHASE') {
      pendingNight.current = false;
      journal.current!.entries.push({ type: 'night' });
      if (sim.isEndless) {
        const nextBest = recordBestRun({
          day: sim.day,
          fireHp: sim.fireHp,
          won: false,
          keeperId: sim.keeperId,
          dailyKey: sim.seed === dailySeed ? dailyLabel : undefined,
        });
        setBestRuns(nextBest);
      }
      save();
    }
    if (activeRun.current && (sim.phase === 'GAME_OVER' || sim.phase === 'VICTORY')) {
      const wasPendingNight = pendingNight.current;
      activeRun.current = pendingNight.current = false;
      const won = sim.phase === 'VICTORY';
      if (won) {
        const entries = journal.current
          ? (wasPendingNight ? [...journal.current.entries, { type: 'night' as const }] : [...journal.current.entries])
          : [];
        completedJournal.current = journal.current
          ? { ...journal.current, entries }
          : null;
        const key = `${sim.seed}:${sim.keeperId}`;
        const book = { ...winBook.current, [key]: (winBook.current[key] ?? 0) + 1 };
        winBook.current = book;
        setWins(book);
        writeLocal('wins', book);
      } else {
        completedJournal.current = null;
      }
      const nextBest = recordBestRun({
        day: sim.day,
        fireHp: sim.fireHp,
        won,
        keeperId: sim.keeperId,
        dailyKey: sim.seed === dailySeed ? dailyLabel : undefined,
      });
      setBestRuns(nextBest);
      journal.current = null;
      save();
    }
    setRunSnap(sim.getRunSnapshot());
    audio.setState({ phase: sim.phase, isPaused: sim.isPaused, isSlowMo: false });
  }, [audio, dailyLabel, dailySeed, sim, save]);

  const plan = useCallback((action: PlanAction) => {
    if (!activeRun.current || !journal.current || sim.phase !== 'DAY_PHASE') return false;
    if (action.type === 'cancel' && !(sim.movingLanternFrom || sim.towerMode || sim.armingLantern || sim.pendingActionFrom || sim.redrawingPath || sim.selectedPathIndex !== null)) return false;
    const before = action.type === 'tile' ? sim.getLoopBeneficiaries().length : 0;
    const ok = playAction(sim, action);
    if (ok) {
      journal.current.entries.push(action);
      save();
      setEnemyInfo('');
      if (action.type !== 'tile') audio.playUi(action.type === 'draw' || action.type === 'extra_play' ? 'extra_tile' : 'select');
      else if (sim.getLoopBeneficiaries().length > before) audio.playProductiveLoop();
    } else audio.playUi('invalid');
    sync();
    return ok;
  }, [audio, save, sim, sync]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let engine: DioramaEngine;
    try {
      engine = new DioramaEngine(container, sim, {
        onSnapshot: sync,
        onAudioEvent: ev => audio.playEvent(ev),
        onPreviewEnemy: kind => setEnemyInfo(ENEMY_NAMES[kind]),
        onAnnounce: setAnnouncement,
        onBoardAction: pos => plan({ type: 'tile', pos }),
        onBoardCancel: () => plan({ type: 'cancel' }),
        onContextLost: lost => {
          if (lost && sim.phase === 'NIGHT_PHASE' && !sim.isPaused) sim.togglePause();
          setStatus(lost ? 'lost' : 'ready');
        },
      });
    } catch (error) {
      console.error('Could not start the woodland renderer', error);
      setStatus('error');
      return;
    }
    engineRef.current = engine;
    let cancelled = false;
    const markReady = () => {
      if (!cancelled) setStatus('ready');
    };
    const fallbackTimer = window.setTimeout(markReady, 2500);
    const frame = requestAnimationFrame(() => {
      void engine.whenAssetsReady().then(() => {
        window.clearTimeout(fallbackTimer);
        markReady();
      });
    });
    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      cancelAnimationFrame(frame);
      engine.dispose();
      engineRef.current = null;
      audio.dispose();
    };
  }, [audio, sim, plan, sync]);

  useEffect(() => {
    engineRef.current?.setNetworkVisible(networkVisible);
  }, [networkVisible]);

  useEffect(() => {
    if (status !== 'ready' || runSnap.phase !== 'TITLE') return;
    const shell = containerRef.current?.parentElement;
    const crest = shell?.querySelector('.hud-title-crest');
    const bar = shell?.querySelector('.hud-title-bar');
    if (!shell || !crest || !bar) return;
    const observer = new ResizeObserver(() => {
      engineRef.current?.setCoverWindow(crest.getBoundingClientRect().bottom, bar.getBoundingClientRect().top);
    });
    for (const element of [shell, crest, bar]) observer.observe(element);
    return () => observer.disconnect();
  }, [status, runSnap.phase]);

  const changeSound = (settings: SoundSettings) => {
    setSound(settings);
    writeLocal('sound', settings);
    sim.setMuted(settings.muted);
    audio.setVolumes(settings.effects, settings.ambience);
    audio.setMuted(settings.muted);
    if (!settings.muted) audio.unlock();
    sync();
  };

  const resetControls = () => {
    setNetwork(false);
    setHeld(false);
    setEnemyInfo('');
    setAnnouncement('');
    inspecting.current = menuPaused.current = pendingNight.current = false;
    engineRef.current?.setInteractionBlocked(false);
    engineRef.current?.resetCamera();
  };

  const start = (seed: number, keeper = selectedKeeper) => {
    resetControls();
    completedJournal.current = null;
    audio.playUi('click');
    sim.startGame(seed, keeper);
    setSelectedKeeper(keeper);
    setSelectedSeed(seed);
    journal.current = newCheckpoint(sim);
    activeRun.current = true;
    save();
    sync();
  };

  const title = () => {
    activeRun.current = false;
    completedJournal.current = null;
    resetControls();
    audio.playUi('click');
    sim.startNewRun(selectedSeed ?? DEFAULT_SEED, selectedKeeper);
    sim.returnToTitle();
    sync();
  };

  const resume = () => {
    if (!saved) return;
    resetControls();
    try {
      if (!replayCheckpoint(sim, saved)) throw new Error('Incompatible saved decisions');
      activeRun.current = true;
      journal.current = saved;
      setSelectedKeeper(saved.keeper);
      setSelectedSeed(saved.seed);
      audio.playUi('click');
      sync();
    } catch {
      title();
      setNotice('Couldn’t load your saved game. Start a new run to play.');
    }
  };

  const undo = useCallback(() => {
    const log = journal.current;
    if (!activeRun.current || !log || sim.phase !== 'DAY_PHASE') return;
    const index = undoIndex(log.entries);
    if (index < 0) return;
    const previous = { ...log, entries: log.entries.slice(0, index) };
    const speed = sim.speedPreference;
    if (!replayCheckpoint(sim, previous)) {
      replayCheckpoint(sim, log);
      setNotice('Couldn’t undo that move.');
    } else {
      journal.current = previous;
      save();
      audio.playUi('select');
      setAnnouncement('Undid your last move.');
    }
    sim.setSpeedPreference(speed);
    sync();
  }, [audio, save, sim, sync]);

  const bell = useCallback(() => {
    if (!activeRun.current || !sim.ringBell()) return;
    pendingNight.current = true;
    setNetwork(false);
    setEnemyInfo('');
    audio.playUi('click');
    sync();
  }, [sim, audio, sync]);

  const dawn = (reward: 'skip' | number | null) => {
    if (!journal.current || !leaveDawn(sim, reward)) return;
    inspecting.current = false;
    journal.current.entries.push({ type: 'dawn', reward });
    journal.current.day = sim.day;
    save();
    audio.playUi(typeof reward === 'number' ? 'extra_tile' : 'click');
    sync();
  };

  const startEndless = () => {
    if (!sim.startEndless()) return;
    inspecting.current = false;
    activeRun.current = true;
    pendingNight.current = false;
    const base = completedJournal.current ?? newCheckpoint(sim);
    completedJournal.current = null;
    base.entries.push({ type: 'dawn', reward: null, endless: true });
    base.day = sim.day;
    base.endless = true;
    journal.current = base;
    save();
    audio.playUi('click');
    sync();
  };

  const menuChange = (open: boolean) => {
    engineRef.current?.setInteractionBlocked(open);
    if (open) menuPaused.current = sim.phase === 'NIGHT_PHASE' && !sim.isPaused;
    if (menuPaused.current && sim.phase === 'NIGHT_PHASE' && sim.isPaused !== open) sim.togglePause();
    if (!open) menuPaused.current = false;
    sync();
  };

  const pause = useCallback(() => { sim.togglePause(); audio.playUi('click'); sync(); }, [audio, sim, sync]);
  const speed = useCallback((value: 1 | 2) => {
    sim.setSpeedPreference(value);
    audio.playUi('select');
    sync();
  }, [sim, audio, sync]);

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey ||
        status !== 'ready' || inspecting.current || document.querySelector('dialog[open], :popover-open')) return;
      const el = event.target;
      if (el instanceof HTMLElement && el.closest('input, textarea, select, [contenteditable]')) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key !== 'z') return;
      if (key === ' ' && el instanceof HTMLElement && el.closest('button, a')) return;
      if (sim.phase === 'DAY_PHASE') {
        if (sim.runRuleChoices.length) return;
        if (sim.pendingActionFrom || sim.movingLanternFrom || sim.armingLantern) {
          if (key !== 'escape' && key !== 'z' && key !== 'n') return;
        }
        if (key === 'z') undo();
        else if (key === 'n') setHeld(true);
        else if (key === 'escape') plan({ type: 'cancel' });
        else if (key === ' ') bell();
        else if (key === 'p') plan({ type: 'pocket' });
        else if (key === 's' && !sim.redrawingPath && sim.selectedPathIndex === null &&
          (sim.playsLeft || sim.activeCard?.kind === 'path') && sim.isActiveCardUnplaceable()) plan({ type: 'skip' });
        else if (key === 'e') plan({ type: 'extra_play' });
        else return;
      } else if (sim.phase === 'NIGHT_PHASE') {
        if (key === ' ') pause();
        else if (key === '1' || key === '2') speed(key === '1' ? 1 : 2);
        else return;
      } else return;
      event.preventDefault();
    };
    const release = () => setHeld(false);
    const keyUp = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'n') release(); };
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', release);
    };
  }, [sim, plan, pause, bell, speed, status, undo]);

  const postcard = async () => {
    try {
      if (engineRef.current) await downloadPostcard(engineRef.current.captureBoard(), runSnap);
    } catch { setNotice('Couldn’t save the postcard. Please try again.'); }
  };

  const isNight = runSnap.phase === 'NIGHT_PHASE';

  return (
    <div className="hud-shell" onClick={event => {
      // A pointer click on a planning control shouldn't make Space buy another
      // play. Keep normal button focus for Tab and keyboard activation.
      if (event.detail && event.target instanceof Element &&
          event.target.closest('.hud-day-dock button, .hud-night-bar button')) {
        containerRef.current?.querySelector('canvas')?.focus({ preventScroll: true });
      }
    }}>
      <svg
        width="0"
        height="0"
        style={{ position: 'absolute', pointerEvents: 'none' }}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <filter id="ui-deckle" x="-3%" y="-3%" width="106%" height="106%">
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
          <filter id="ui-ink-wobble" x="-4%" y="-4%" width="108%" height="108%">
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
          <filter id="ui-wash-bleed" x="-35%" y="-35%" width="170%" height="170%">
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
        className="hud-canvas"
        role="application"
        aria-label="Painted Light 3D woodland diorama"
      />
      <div className={`paper-grain-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
      <div className={`vignette-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
      {status === 'ready' && runSnap.phase === 'TITLE' && (
        <div className="cover-margin" aria-hidden="true"><div /><div /></div>
      )}
      <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
      {notice && <div role="alert" className="hud-save-notice">{notice}</div>}
      {status !== 'ready' ? (
        <div role="status" className="hud-loading">
          <h1>{GAME_TITLE}</h1>
          <p>{status === 'loading' ? 'Opening the woodland…' : status === 'lost'
            ? 'Lost the display connection. Trying to reconnect…'
            : 'This browser can’t show the 3D map. Turn on graphics acceleration or try another browser.'}</p>
          {status !== 'loading' && <button className="storybook-btn" onClick={() => location.reload()}>Try again</button>}
        </div>
      ) : <GameHud
        snap={runSnap}
        selectedSeed={selectedSeed}
        selectedKeeper={selectedKeeper}
        onSelectSeed={seed => {
          setSelectedSeed(seed);
          if (seed !== null) {
            sim.startNewRun(seed, selectedKeeper);
            sim.returnToTitle();
          }
          audio.playUi('select');
          sync();
        }}
        onSelectKeeper={keeper => {
          setSelectedKeeper(keeper);
          sim.setKeeper(keeper);
          audio.playUi('select');
          sync();
        }}
        canResume={!!saved}
        resumeLabel={saved ? `${RUN_KEEPERS[saved.keeper].name} · ${mapName(saved.seed)} · Day ${saved.day}` : ''}
        onResume={resume}
        canUndo={!!journal.current && undoIndex(journal.current.entries) >= 0}
        onUndo={undo}
        onPlay={() => start(selectedSeed ?? randomSeed())}
        dailySeed={dailySeed}
        dailyLabel={dailyLabel}
        bestRuns={bestRuns}
        wins={wins}
        onExit={onExit}
        onPocket={() => plan({ type: 'pocket' })}
        onSkip={() => plan({ type: 'skip' })}
        onPickRunRule={ruleId => plan({ type: 'rule', ruleId })}
        onSelectCard={uid => plan({ type: 'card', uid })}
        onBuyExtraPlay={() => plan({ type: 'extra_play' })}
        onToggleArmLantern={() => plan({ type: 'arm_lantern', active: !sim.armingLantern })}
        onSelectPath={(index, redraw = false) => plan({ type: 'path', index, redraw })}
        onRingBell={bell}
        onContinueDawn={() => dawn(null)}
        onPickDraft={dawn}
        onSkipDraft={() => dawn('skip')}
        onStartEndless={startEndless}
        onCancelPlan={() => plan({ type: 'cancel' })}
        onToggleSpeed={() => speed(runSnap.speedPreference === 1 ? 2 : 1)}
        onTogglePause={pause}
        onToggleMute={() => changeSound({ ...sound, muted: !sound.muted })}
        onVolumes={(effects, ambience) => changeSound({ muted: sound.muted, effects, ambience })}
        effectsVolume={sound.effects}
        ambienceVolume={sound.ambience}
        onMenuChange={menuChange}
        onViewBoard={viewing => { inspecting.current = viewing; }}
        onToggleNetwork={() => setNetwork(v => !v)}
        networkVisible={networkVisible}
        enemyInfo={enemyInfo}
        onPostcard={postcard}
        onResetCamera={() => { engineRef.current?.resetCamera(); audio.playUi('click'); }}
        onRestart={() => start(sim.seed, sim.keeperId)}
        onReplayMap={() => start(sim.seed, sim.keeperId)}
        onNewRun={() => start(randomSeed(), sim.keeperId)}
        onBackToTitle={title}
      />}
    </div>
  );
};

export default GameMode;
