import './GameMode.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { getDailyLabel, getDailySeed } from './game/constants';
import { addTime, leaveDawn, newCheckpoint, nightEntry, playAction, replayCheckpoint, runRecord, undoIndex, type Checkpoint, type PlanAction, type RunRecord } from './game/journal';
import { WEAVE_RAIDER_TEXT, isWeaveRaider } from './game/weave';
import { GAME_TITLE, RUN_DEFAULT_SEEDS, getEnemyBlurb, getEnemyName } from './game/rules';
import { Sim } from './game/sim';
import { DioramaEngine } from './render/DioramaEngine';
import { readSeenTips, readBestRuns, readRun, readSound, readWins, readRuns, recordBestRun, saveFinishedRun, saveWin, writeLocal, type SoundSettings } from './storage';
import { downloadPostcard, makePostcard, mapName } from './ui/postcard';
import { GameHud } from './ui/GameHud';
import { RunReportContext, describeMapBest, downloadRuns } from './ui/runExport';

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
  const finishedRun = useRef<RunRecord | null>(null);
  // Times how long each day takes. Stopped while the tab is hidden.
  const clock = useRef<{ at: number | null; day: number; screen: 'plan' | 'night' | 'dawn' }>({ at: null, day: 1, screen: 'plan' });
  const [wins, setWins] = useState(readWins);
  const winBook = useRef(wins);
  const [bestRuns, setBestRuns] = useState(readBestRuns);
  const [mapBest, setMapBest] = useState<string | null>(null);
  const [seenTips, setSeenTips] = useState(readSeenTips);
  const dailySeed = getDailySeed();
  const dailyLabel = getDailyLabel();
  const [selectedSeed, setSelectedSeed] = useState<number | null>(DEFAULT_SEED);
  const [sim] = useState(() => {
    const initial = new Sim(DEFAULT_SEED);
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
  // Light links are highlighted while a Lantern is being placed.
  const networkVisible = runSnap.phase === 'DAY_PHASE' && runSnap.activeCard?.kind === 'lantern';
  const menuPaused = useRef(false);
  const inspecting = useRef(false);
  const activeRun = useRef(false);
  const pendingNight = useRef(false);

  useEffect(() => {
    if (!enemyInfo && !notice) return;
    const timer = window.setTimeout(() => { setEnemyInfo(''); setNotice(''); }, 4200);
    return () => window.clearTimeout(timer);
  }, [enemyInfo, notice]);

  const tick = useCallback(() => {
    const now = Date.now();
    const last = clock.current;
    if (activeRun.current && journal.current && last.at !== null) addTime(journal.current, last.day, last.screen, now - last.at);
    clock.current = {
      at: activeRun.current && !document.hidden ? now : null,
      day: sim.day,
      screen: sim.phase === 'NIGHT_PHASE' ? 'night' : sim.phase === 'DAWN_PHASE' ? 'dawn' : 'plan',
    };
  }, [sim]);

  const save = useCallback(() => {
    tick();
    setSaved(journal.current);
    if (!writeLocal('run', journal.current)) setNotice('Your browser can’t save right now. Keep this tab open to keep playing.');
  }, [tick]);

  useEffect(() => {
    const visibility = () => {
      tick();
      if (document.hidden && activeRun.current && journal.current) save();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [tick, save]);

  const sync = useCallback(() => {
    tick();
    if (activeRun.current && pendingNight.current && sim.phase === 'DAWN_PHASE') {
      pendingNight.current = false;
      journal.current!.entries.push(nightEntry(sim));
      if (sim.isEndless) {
        const nextBest = recordBestRun({
          seed: sim.seed,
          day: sim.day,
          fireHp: sim.fireHp,
          won: false,
          dailyKey: sim.seed === dailySeed ? dailyLabel : undefined,
        });
        setBestRuns(nextBest);
      }
      save();
    }
    if (activeRun.current && (sim.phase === 'GAME_OVER' || sim.phase === 'VICTORY')) {
      const wasPendingNight = pendingNight.current;
      activeRun.current = pendingNight.current = false;
      clock.current.at = null;
      const won = sim.phase === 'VICTORY';
      completedJournal.current = journal.current && {
        ...journal.current,
        day: sim.day,
        entries: wasPendingNight ? [...journal.current.entries, nightEntry(sim)] : [...journal.current.entries],
      };
      if (completedJournal.current) {
        // Endless only starts after a win, so an Endless defeat is still a won run.
        finishedRun.current = runRecord(completedJournal.current, sim,
          { won: won || !!completedJournal.current.endless, day: sim.day, fireHp: sim.fireHp });
        saveFinishedRun(finishedRun.current);
      }
      if (won) {
        const book = { ...winBook.current, [sim.seed]: (winBook.current[sim.seed] ?? 0) + 1 };
        winBook.current = book;
        setWins(book);
        saveWin(sim.seed);
      }
      if (!won) {
        setMapBest(describeMapBest(sim.day, readBestRuns().mapBestDay[sim.seed] ?? 0, !!winBook.current[sim.seed]));
      }
      const nextBest = recordBestRun({
        seed: sim.seed,
        day: sim.day,
        fireHp: sim.fireHp,
        won,
        dailyKey: sim.seed === dailySeed ? dailyLabel : undefined,
      });
      setBestRuns(nextBest);
      journal.current = null;
      save();
    }
    setRunSnap(sim.getRunSnapshot());
    audio.setState({ phase: sim.phase, isPaused: sim.isPaused, isSlowMo: false });
  }, [audio, dailyLabel, dailySeed, sim, save, tick]);

  const plan = useCallback((action: PlanAction) => {
    if (!activeRun.current || !journal.current || sim.phase !== 'DAY_PHASE') return false;
    if (action.type === 'cancel' && !(sim.armingLantern || sim.redrawingPath || sim.selectedPathIndex !== null)) return false;
    const before = action.type === 'tile' ? sim.getLoopBeneficiaries().length : 0;
    const ok = playAction(sim, action);
    if (ok) {
      journal.current.entries.push(action);
      save();
      setEnemyInfo('');
      if (action.type !== 'tile') audio.playUi(action.type === 'extra_play' ? 'extra_tile' : 'select');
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
        onPreviewEnemy: kind => setEnemyInfo(isWeaveRaider(kind) ? `${getEnemyName(kind)}: ${WEAVE_RAIDER_TEXT[kind]}` : getEnemyBlurb(kind, sim.wavePlan.bossCount)),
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
    if (import.meta.env.DEV) Object.assign(window, { __sim: sim, __engine: engine });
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
    setEnemyInfo('');
    setAnnouncement('');
    inspecting.current = menuPaused.current = pendingNight.current = false;
    clock.current.at = null;
    engineRef.current?.setInteractionBlocked(false);
    engineRef.current?.resetCamera();
  };

  const start = (seed: number) => {
    resetControls();
    completedJournal.current = null;
    audio.playUi('click');
    sim.startGame(seed);
    setSelectedSeed(seed);
    journal.current = newCheckpoint(sim);
    activeRun.current = true;
    save();
    sync();
  };

  const title = () => {
    if (activeRun.current && journal.current) save();
    activeRun.current = false;
    completedJournal.current = null;
    resetControls();
    audio.playUi('click');
    sim.startNewRun(selectedSeed ?? DEFAULT_SEED);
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
    // A copy, so the stored nine-night record stays as it was.
    const base = completedJournal.current ? structuredClone(completedJournal.current) : newCheckpoint(sim);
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
        if (sim.armingLantern) {
          if (key !== 'escape' && key !== 'z') return;
        }
        if (key === 'z') undo();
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
    window.addEventListener('keydown', keyDown);
    return () => {
      window.removeEventListener('keydown', keyDown);
    };
  }, [sim, plan, pause, bell, speed, status, undo]);

  // Every run leaves a painting behind. Wait for the last colour to finish spreading before taking it.
  const [postcardImage, setPostcardImage] = useState<string | null>(null);
  const finished = runSnap.phase === 'VICTORY' || runSnap.phase === 'GAME_OVER';
  useEffect(() => {
    setPostcardImage(null);
    if (!finished) return;
    let live = true;
    const timer = window.setTimeout(() => {
      const engine = engineRef.current;
      if (engine) makePostcard(engine.captureBoard(), sim.getRunSnapshot()).then(image => { if (live) setPostcardImage(image); }).catch(() => {});
    }, 3000);
    return () => { live = false; window.clearTimeout(timer); };
  }, [finished, sim]);

  const postcard = async () => {
    try {
      const image = postcardImage ?? (engineRef.current && await makePostcard(engineRef.current.captureBoard(), runSnap));
      if (image) downloadPostcard(image, runSnap.seed);
    } catch { setNotice('Couldn’t save the postcard. Please try again.'); }
  };

  const exportRun = useCallback((scope: 'finished' | 'all') => {
    if (scope === 'finished') {
      if (finishedRun.current) downloadRuns([finishedRun.current]);
      return;
    }
    const runs = [...readRuns()];
    if (activeRun.current && journal.current) {
      save();
      runs.push(runRecord(journal.current, sim, null));
    }
    downloadRuns(runs);
  }, [save, sim]);
  // The board only changes between these screens, so this is safe to cache.
  const lossAdvice = null;
  const runReport = useMemo(() => ({ lossAdvice, exportRun, mapBest }), [lossAdvice, exportRun, mapBest]);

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
        aria-label="Unfaded Wood 3D woodland diorama"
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
      ) : <RunReportContext.Provider value={runReport}><GameHud
        snap={runSnap}
        selectedSeed={selectedSeed}
        onSelectSeed={seed => {
          setSelectedSeed(seed);
          if (seed !== null) {
            sim.startNewRun(seed);
            sim.returnToTitle();
          }
          audio.playUi('select');
          sync();
        }}
        canResume={!!saved}
        resumeLabel={saved ? `${mapName(saved.seed)} · Day ${saved.day}` : ''}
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
        onLiftPath={() => plan({ type: 'tile', pos: { ...sim.pathheads[0].tiles[0] } })}
        onContinueDawn={() => dawn(null)}
        onPickDraft={dawn}
        onSkipDraft={() => dawn('skip')}
        onHitView={view => { sim.setHitView(view); audio.playUi('select'); sync(); }}
        onStartEndless={startEndless}
        onCancelPlan={() => plan({ type: 'cancel' })}
        onToggleSpeed={() => speed(runSnap.speedPreference === 1 ? 2 : 1)}
        onTogglePause={pause}
        onToggleMute={() => changeSound({ ...sound, muted: !sound.muted })}
        onVolumes={(effects, ambience) => changeSound({ muted: sound.muted, effects, ambience })}
        effectsVolume={sound.effects}
        ambienceVolume={sound.ambience}
        onMenuChange={menuChange}
        onViewBoard={viewing => { inspecting.current = viewing; engineRef.current?.setInspecting(viewing); }}
        enemyInfo={enemyInfo}
        onPostcard={postcard}
        postcardImage={postcardImage}
        tips={bestRuns.totalWins === 0}
        seenTips={seenTips}
        onDismissTip={id => {
          const next = [...seenTips, id];
          setSeenTips(next);
          writeLocal('tips', next);
        }}
        onResetCamera={() => { engineRef.current?.resetCamera(); audio.playUi('click'); }}
        onRestart={() => start(sim.seed)}
        onReplayMap={() => start(sim.seed)}
        onNewRun={() => start(randomSeed())}
        onBackToTitle={title}
      /></RunReportContext.Provider>}
    </div>
  );
};

export default GameMode;
