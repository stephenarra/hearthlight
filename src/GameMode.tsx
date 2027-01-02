import './GameMode.css';
import { boardUi } from './render/boardView';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from './game/audio';
import { getDailyLabel, getDailySeed } from './game/constants';
import { addTime, leaveDawn, newCheckpoint, nightEntry, playAction, replayCheckpoint, RULES_VERSION, runRecord, undoIndex, type Checkpoint, type PlanAction, type RunRecord } from './game/journal';
import { GAME_TAGLINE, GAME_TITLE, MAPS, MODIFIERS, RAIDER_TEXT, getEnemyName, getUnlocks, isFireLow, modifierFor, nextMap, unlockNews, type Modifier, type RunChoice } from './game/rules';
import { addNightResult, factsFor, mapInfo, nightFacts, refusalCode, type RunSource } from './game/dayFacts';
import { rewindTo, type Hindsight } from './game/hindsight';
import { disposeHindsightWorker, runHindsightAsync } from './game/hindsightRunner';
import { litShare } from './game/network';
import { Sim, type PlanningSnapshot } from './game/sim';
import { DioramaEngine } from './render/DioramaEngine';
import { newId, noteError, notePerformance, visit } from './visit';
import { sendPlayData } from './playData';
import { nextRunNumber, readChoice, readShare, readSeenTips, readBestRuns, readRun, readSound, readWins, readRuns, recordBestRun, saveFinishedRun, saveWin, writeLocal, type SoundSettings } from './storage';
import { downloadPostcard, makePostcard, mapName } from './ui/postcard';
import { GameHud } from './ui/GameHud';
import { getTip, guideStep } from './ui/tips';
import { RunReportContext, describeMapBest, downloadRuns } from './ui/runExport';

export interface GameModeProps {
  onExit?: () => void;
}

const DEFAULT_SEED = MAPS[0].seed;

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
  const [hindsight, setHindsight] = useState<Hindsight | null>(null);
  // On unless turned off. Browsers that ask sites not to share data start with it off.
  const [toldShare] = useState(() => readShare() !== null);
  const [sharing, setSharing] = useState(() => readShare() ?? !(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl);
  const sharingNow = useRef(sharing);
  const send = useCallback((run: RunRecord | null) => {
    if (engineRef.current) notePerformance(engineRef.current.getPerformance());
    sendPlayData(run, sharingNow.current);
  }, []);
  // Nothing is sent until the player starts a run or leaves, so the title can say so first.
  const acceptShare = () => { if (readShare() === null) writeLocal('share', sharingNow.current); };
  const [seenTips, setSeenTips] = useState(readSeenTips);
  const dailySeed = getDailySeed();
  const dailyLabel = getDailyLabel();
  const dailyModifier = modifierFor(dailySeed);
  const [choice, setChoice] = useState(() => readChoice() ?? { seed: DEFAULT_SEED, modifier: null });
  const [unlockedNow, setUnlockedNow] = useState<string | null>(null);
  const [sim] = useState(() => {
    const initial = new Sim(choice.seed ?? DEFAULT_SEED);
    initial.forceModifier = 'none';
    initial.returnToTitle();
    initial.setMuted(sound.muted);
    audio.setVolumes(sound.effects, sound.ambience, sound.music);
    audio.setMuted(sound.muted);
    return initial;
  });
  const [runSnap, setRunSnap] = useState(() => sim.getRunSnapshot());
  const [status, setStatus] = useState<'loading' | 'ready' | 'lost' | 'error'>('loading');
  const [announcement, setAnnouncement] = useState('');
  const [notice, setNotice] = useState('');
  const [enemyInfo, setEnemyInfo] = useState('');
  const [showRunStamp, setShowRunStamp] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Light links are highlighted while a Lantern is being placed.
  const networkVisible = runSnap.phase === 'DAY_PHASE' && runSnap.activeCard?.kind === 'lantern';
  const menuPaused = useRef(false);
  const inspecting = useRef(false);
  const activeRun = useRef(false);
  const pendingNight = useRef(false);
  const undoStack = useRef<Array<{ index: number; snap: PlanningSnapshot }>>([]);
  const dawnSnapshots = useRef<Map<number, PlanningSnapshot>>(new Map());
  const mapPickerOpenRef = useRef(false);
  const pendingTitleSeedRef = useRef<number | null>(null);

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
    if (!writeLocal('run', journal.current)) setNotice('Can’t save right now. Keep this tab open.');
  }, [tick]);

  useEffect(() => {
    const visibility = () => {
      tick();
      audio.setHidden(document.hidden);
      if (document.hidden && activeRun.current && journal.current) save();
      if (document.hidden) send(activeRun.current && journal.current ? runRecord(journal.current, sim, null) : finishedRun.current);
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [audio, tick, save, send, sim]);

  const sync = useCallback(() => {
    tick();
    if (activeRun.current && pendingNight.current && sim.phase !== 'NIGHT_PHASE') {
      const { night } = factsFor(journal.current!, sim.day);
      if (night) addNightResult(night, sim);
      if (engineRef.current) notePerformance(engineRef.current.getPerformance());
    }
    if (activeRun.current && pendingNight.current && sim.phase === 'DAWN_PHASE') {
      pendingNight.current = false;
      journal.current!.entries.push(nightEntry(sim));
      save();
      send(runRecord(journal.current!, sim, null));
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
        finishedRun.current = runRecord(completedJournal.current, sim,
          { won, day: sim.day, fireHp: sim.fireHp });
        saveFinishedRun(finishedRun.current);
        send(finishedRun.current);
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
      const before = getUnlocks(readBestRuns());
      const nextBest = recordBestRun({
        seed: sim.seed,
        day: sim.day,
        fireHp: sim.fireHp,
        won,
        dailyKey: sim.seed === dailySeed && sim.modifier === dailyModifier ? dailyLabel : undefined,
      });
      setBestRuns(nextBest);
      setUnlockedNow(unlockNews(before, getUnlocks(nextBest)));
      journal.current = null;
      save();
    }
    setRunSnap(sim.getRunSnapshot());
    audio.setState({
      phase: sim.phase,
      isPaused: sim.isPaused,
      isSlowMo: false,
      lit: litShare(sim.grid),
      fireLow: isFireLow(sim.fireHp, sim.fireMaxHp),
      bossNight: !!sim.wavePlan.bossKind,
    });
  }, [audio, dailyLabel, dailyModifier, dailySeed, sim, save, send, tick]);

  const noteLook = useCallback((kind: 'hitViews' | 'forecastOpens') => {
    if (activeRun.current && journal.current && sim.phase === 'DAY_PHASE') factsFor(journal.current, sim.day)[kind]++;
  }, [sim]);

  const plan = useCallback((action: PlanAction) => {
    if (!activeRun.current || !journal.current || sim.phase !== 'DAY_PHASE') return false;
    const refused = action.type === 'tile' ? refusalCode(sim, action.pos) : null;
    const entryIndex = journal.current.entries.length;
    const preSnap = action.type === 'card' ? null : sim.capturePlanningSnapshot();
    const ok = playAction(sim, action);
    if (ok) {
      journal.current.entries.push(action);
      if (preSnap) {
        undoStack.current.push({ index: entryIndex, snap: preSnap });
        save();
      }
      setEnemyInfo('');
      if (action.type !== 'tile') audio.playUi('select');
    } else {
      if (refused) {
        const { refused: counts } = factsFor(journal.current, sim.day);
        counts[refused] = (counts[refused] ?? 0) + 1;
      }
      audio.playUi('invalid');
    }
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
        onPreviewEnemy: kind => {
          noteLook('forecastOpens');
          setEnemyInfo(`${getEnemyName(kind)}: ${RAIDER_TEXT[kind]}`);
        },
        onAnnounce: setAnnouncement,
        onBoardAction: pos => plan({ type: 'tile', pos }),
        onContextLost: lost => {
          if (lost) visit.contextLost++;
          if (lost && sim.phase === 'NIGHT_PHASE' && !sim.isPaused) sim.togglePause();
          setStatus(lost ? 'lost' : 'ready');
        },
      });
    } catch (error) {
      console.error('Could not start the woodland renderer', error);
      visit.status = 'error';
      noteError(error);
      send(null);
      setStatus('error');
      return;
    }
    engineRef.current = engine;
    if (import.meta.env.DEV) Object.assign(window, { __sim: sim, __engine: engine, __audio: audio });
    let cancelled = false;
    const markReady = () => {
      if (cancelled) return;
      visit.status = 'ready';
      visit.readyMs ??= Math.round(performance.now());
      setStatus('ready');
      // Pre-warm AudioContext off the click stack once the title screen is ready.
      window.setTimeout(() => { if (!cancelled && !sim.muted) audio.prewarm(); }, 250);
    };
    const fallbackTimer = window.setTimeout(markReady, 2500);
    const frame = requestAnimationFrame(() => {
      void engine.whenAssetsReady().then(() => {
        window.clearTimeout(fallbackTimer);
        if (!cancelled) visit.assetsMs ??= Math.round(performance.now());
        markReady();
      });
    });
    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      cancelAnimationFrame(frame);
      engine.dispose();
      engineRef.current = null;
      disposeHindsightWorker();
      audio.dispose();
    };
  }, [audio, sim, plan, send, sync, noteLook]);

  useEffect(() => {
    engineRef.current?.setNetworkVisible(networkVisible);
  }, [networkVisible]);

  useEffect(() => {
    engineRef.current?.setInteractionBlocked(showRunStamp || menuOpen);
  }, [showRunStamp, menuOpen]);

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
    audio.setVolumes(settings.effects, settings.ambience, settings.music);
    audio.setMuted(settings.muted);
    if (!settings.muted) audio.unlock();
    setRunSnap(prev => prev.muted === settings.muted ? prev : { ...prev, muted: settings.muted });
  };

  const resetControls = () => {
    setEnemyInfo('');
    setAnnouncement('');
    undoStack.current = [];
    setShowRunStamp(false);
    setMenuOpen(false);
    inspecting.current = menuPaused.current = pendingNight.current = false;
    clock.current.at = null;
    engineRef.current?.setInteractionBlocked(false);
    engineRef.current?.resetCamera();
  };

  const describeRun = useCallback((source: RunSource, fromDay = 1): Checkpoint['info'] => ({
    id: newId(), visit: visit.id, n: nextRunNumber(), source, fromDay, startedAt: new Date().toISOString(),
    rules: RULES_VERSION, builds: [visit.build], ...mapInfo(sim),
  }), [sim]);

  const start = (seed: number, source: RunSource, modifier: Modifier | null = null) => {
    // A run left unfinished is the clearest sign that something was dull or confusing, so keep it.
    if (activeRun.current) tick();
    const left = journal.current;
    if (left) {
      const record: RunRecord = { ...runRecord(left, null, null), left: true };
      if (left.entries.length || left.facts?.length) saveFinishedRun(record);
      send(record);
    }
    acceptShare();
    resetControls();
    const isFirstRun = source !== 'daily' && bestRuns.bestDay === 0 && bestRuns.totalWins === 0 && Object.keys(winBook.current).length === 0;
    setShowRunStamp(!isFirstRun && source !== 'restart' && source !== 'replay' && source !== 'retry');
    completedJournal.current = null;
    audio.playUi('click');
    sim.forceModifier = modifier ?? 'none';
    sim.startGame(seed);
    dawnSnapshots.current.clear();
    dawnSnapshots.current.set(sim.day, sim.capturePlanningSnapshot());
    pendingTitleSeedRef.current = null;
    journal.current = { ...newCheckpoint(sim), info: describeRun(source) };
    activeRun.current = true;
    save();
    send(runRecord(journal.current, sim, null));
    sync();
  };

  const play = ({ seed, modifier }: RunChoice) => seed === null
    ? start(randomSeed(), 'random', modifier)
    : start(seed, MAPS.some(map => map.seed === seed) ? 'menu' : 'seed', modifier);

  /** Only the player's own picks are kept, never the Daily's or a restarted game's. */
  const keepChoice = (next: RunChoice) => {
    setChoice(next);
    writeLocal('choice', next);
  };

  const showBehindTitle = (seed: number) => {
    sim.forceModifier = 'none';
    sim.startNewRun(seed);
    sim.returnToTitle();
    sync();
  };

  const choose = (next: RunChoice) => {
    keepChoice(next);
    audio.playUi('select');
    if (next.seed !== null && next.seed !== choice.seed) {
      if (mapPickerOpenRef.current) {
        // Defer full 3D diorama rebuild until the Map Picker closes so tapping maps stays instant on mobile.
        pendingTitleSeedRef.current = next.seed;
      } else {
        showBehindTitle(next.seed);
      }
    }
  };

  const handleMapPickerOpen = useCallback((open: boolean) => {
    mapPickerOpenRef.current = open;
    if (!open && pendingTitleSeedRef.current !== null && !activeRun.current) {
      const nextSeed = pendingTitleSeedRef.current;
      pendingTitleSeedRef.current = null;
      if (nextSeed !== sim.seed) showBehindTitle(nextSeed);
    }
  }, [sim]);

  // After a random map comes another. Otherwise go round the menu maps, with the player's own modifier.
  const following: RunChoice = {
    seed: choice.seed === null && !MAPS.some(m => m.seed === sim.seed) ? null : nextMap(sim.seed).seed,
    modifier: choice.modifier,
  };

  const title = () => {
    if (activeRun.current && journal.current) {
      save();
      send(runRecord(journal.current, sim, null));
    }
    activeRun.current = false;
    completedJournal.current = null;
    dawnSnapshots.current.clear();
    resetControls();
    audio.playUi('click');
    showBehindTitle(choice.seed ?? DEFAULT_SEED);
  };

  const resume = () => {
    if (!saved) return;
    acceptShare();
    resetControls();
    try {
      if (!replayCheckpoint(sim, saved)) throw new Error('Incompatible saved decisions');
      dawnSnapshots.current.clear();
      activeRun.current = true;
      const info = saved.info;
      journal.current = info && info.builds.at(-1) !== visit.build
        ? { ...saved, info: { ...info, rules: RULES_VERSION, builds: [...info.builds, visit.build] } } : saved;
      audio.playUi('click');
      sync();
    } catch {
      title();
      setNotice('Couldn’t load your saved game.');
    }
  };

  const retryDay = useCallback((day: number) => {
    const lost = completedJournal.current;
    if (!lost) return;
    const earlier = rewindTo(lost, day);
    const snap = dawnSnapshots.current.get(day);
    if (snap) {
      // Instant O(1) Retry Day: restore morning snapshot in place without re-simulating Nights 1..day-1.
      sim.restorePlanningSnapshot(snap);
      for (const k of [...dawnSnapshots.current.keys()]) if (k > day) dawnSnapshots.current.delete(k);
    } else if (!replayCheckpoint(sim, earlier)) {
      setNotice('Couldn’t go back to that day.');
      return;
    } else {
      dawnSnapshots.current.clear();
      dawnSnapshots.current.set(sim.day, sim.capturePlanningSnapshot());
    }
    undoStack.current = [];
    setShowRunStamp(false);
    setMenuOpen(false);
    inspecting.current = menuPaused.current = pendingNight.current = false;
    clock.current.at = null;
    engineRef.current?.setInteractionBlocked(false);
    completedJournal.current = null;
    journal.current = { ...earlier, info: describeRun('retry', day) };
    activeRun.current = true;
    audio.playUi('click');
    save();
    send(runRecord(journal.current, sim, null));
    sync();
  }, [audio, describeRun, save, send, sim, sync]);

  const undo = useCallback(() => {
    const log = journal.current;
    if (!activeRun.current || !log || sim.phase !== 'DAY_PHASE') return;
    const index = undoIndex(log.entries);
    if (index < 0) return;
    const previous = { ...log, entries: log.entries.slice(0, index) };
    const speed = sim.speedPreference;
    const stackIdx = undoStack.current.findIndex((item) => item.index === index);
    if (stackIdx >= 0) {
      // Instant O(1) in-memory restore: zero combat replay, zero map regeneration, preserves sim.grid identity.
      const { snap } = undoStack.current[stackIdx];
      undoStack.current.length = stackIdx;
      sim.restorePlanningSnapshot(snap);
      journal.current = previous;
      factsFor(previous, sim.day).undos++;
      save();
      audio.playUi('select');
      setAnnouncement('Undid move.');
    } else if (!replayCheckpoint(sim, previous)) {
      replayCheckpoint(sim, log);
      setNotice('Couldn’t undo that move.');
    } else {
      undoStack.current = [];
      journal.current = previous;
      factsFor(previous, sim.day).undos++;
      save();
      audio.playUi('select');
      setAnnouncement('Undid move.');
    }
    sim.setSpeedPreference(speed);
    sync();
  }, [audio, save, sim, sync]);

  const dismissTip = useCallback((id: string) => {
    const next = [...seenTips, id];
    setSeenTips(next);
    writeLocal('tips', next);
  }, [seenTips]);

  const bell = useCallback(() => {
    if (!activeRun.current || !journal.current || sim.phase !== 'DAY_PHASE') return;
    const today = sim.getRunSnapshot(), tips = bestRuns.totalWins === 0;
    if (guideStep(today, tips, seenTips)) return;
    if (tips && getTip(today, seenTips)?.step === 3) dismissTip('w-start');
    const night = nightFacts(sim);
    if (!sim.ringBell()) return;
    undoStack.current = [];
    factsFor(journal.current, sim.day).night = night;
    pendingNight.current = true;
    setEnemyInfo('');
    audio.playUi('click');
    sync();
  }, [sim, audio, sync, bestRuns, seenTips, dismissTip]);

  const dawn = () => {
    if (!journal.current || !leaveDawn(sim, null)) return;
    undoStack.current = [];
    dawnSnapshots.current.set(sim.day, sim.capturePlanningSnapshot());
    inspecting.current = false;
    engineRef.current?.setInspecting(false);
    journal.current.entries.push({ type: 'dawn', reward: null });
    journal.current.day = sim.day;
    save();
    audio.playUi('click');
    sync();
  };

  const menuChange = (open: boolean) => {
    setMenuOpen(open);
    engineRef.current?.setInteractionBlocked(open || showRunStamp);
    if (open) menuPaused.current = sim.phase === 'NIGHT_PHASE' && !sim.isPaused;
    if (menuPaused.current && sim.phase === 'NIGHT_PHASE' && sim.isPaused !== open) sim.togglePause();
    if (!open) menuPaused.current = false;
    sync();
  };

  const pause = useCallback(() => {
    sim.togglePause();
    audio.playUi('click');
    setRunSnap(prev => prev.isPaused === sim.isPaused ? prev : { ...prev, isPaused: sim.isPaused });
  }, [audio, sim]);
  const speed = useCallback((value: 1 | 2) => {
    sim.setSpeedPreference(value);
    audio.playUi('select');
    setRunSnap(prev => prev.speedPreference === sim.speedPreference ? prev : { ...prev, speedPreference: sim.speedPreference });
  }, [audio, sim]);

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey ||
        status !== 'ready' || showRunStamp || inspecting.current || boardUi.getSpotlight() || document.querySelector('dialog[open], :popover-open')) return;
      const el = event.target;
      if (el instanceof HTMLElement && el.closest('input, textarea, select, [contenteditable]')) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key !== 'z') return;
      if (key === ' ' && el instanceof HTMLElement && el.closest('button, a')) return;
      if (sim.phase === 'DAY_PHASE') {
        if (key === 'z') undo();
        else if (key === ' ') bell();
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
  }, [sim, plan, pause, bell, speed, status, showRunStamp, undo]);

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

  // Look back over a lost run off the main thread while the Fire goes out.
  const isLost = runSnap.phase === 'GAME_OVER';
  useEffect(() => {
    setHindsight(null);
    if (!isLost || !completedJournal.current) return;
    let active = true;
    let job: ReturnType<typeof runHindsightAsync> | null = null;
    const timer = window.setTimeout(() => {
      if (!completedJournal.current || !active) return;
      job = runHindsightAsync(completedJournal.current);
      void job.promise.then(result => {
        if (active && result) setHindsight(result);
      });
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
      job?.cancel();
    };
  }, [isLost]);

  const postcard = async () => {
    try {
      const image = postcardImage ?? (engineRef.current && await makePostcard(engineRef.current.captureBoard(), runSnap));
      if (image) downloadPostcard(image, runSnap.seed);
    } catch { setNotice('Couldn’t save picture.'); }
  };

  const exportRun = useCallback((scope: 'finished' | 'all') => {
    if (engineRef.current) notePerformance(engineRef.current.getPerformance());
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
  const runReport = useMemo(() => ({ exportRun, mapBest, hindsight, retryDay }), [exportRun, mapBest, hindsight, retryDay]);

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
      <div
        ref={containerRef}
        className="hud-canvas"
        role="application"
        aria-label="Unfaded Wood map"
      />
      <div className={`paper-grain-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
      <div className={`vignette-overlay${isNight ? ' is-night' : ''}`} aria-hidden="true" />
      {status === 'ready' && runSnap.phase === 'TITLE' && (
        <div className="cover-margin" aria-hidden="true" />
      )}
      <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
      {notice && <div role="alert" className="hud-save-notice">{notice}</div>}
      {status !== 'ready' ? (
        <div role="status" className="hud-loading">
          {/* index.html shows the same while this code downloads */}
          <header>
            <h1>The {GAME_TITLE}</h1>
            <p>{GAME_TAGLINE}</p>
          </header>
          <p>{status === 'loading' ? 'Loading…' : status === 'lost'
            ? 'Display lost. Reconnecting…'
            : 'Your browser can’t show the map.'}</p>
          {status !== 'loading' && <button className="storybook-btn" onClick={() => location.reload()}>Try again</button>}
        </div>
      ) : <RunReportContext.Provider value={runReport}><GameHud
        snap={runSnap}
        choice={choice}
        onChoose={choose}
        onMapPickerOpen={handleMapPickerOpen}
        canResume={!!saved}
        resumeLabel={saved ? [saved.info?.source === 'daily' ? 'Daily' : mapName(saved.seed), saved.modifier ? MODIFIERS[saved.modifier].name : null, `Day ${saved.day}`].filter(Boolean).join(' · ') : ''}
        onResume={resume}
        canUndo={!!journal.current && undoIndex(journal.current.entries) >= 0}
        onUndo={undo}
        onPlay={() => play(choice)}
        onDaily={() => start(dailySeed, 'daily', dailyModifier)}
        dailyModifier={dailyModifier}
        dailyLabel={dailyLabel}
        bestRuns={bestRuns}
        wins={wins}
        onExit={onExit}
        onSelectCard={uid => plan({ type: 'card', uid })}
        onRingBell={bell}
        onContinueDawn={dawn}
        onForecastOpen={() => noteLook('forecastOpens')}
        onHitView={view => { sim.setHitView(view); if (sim.hitView !== 'none') noteLook('hitViews'); audio.playUi('select'); sync(); }}
        onToggleSpeed={() => speed(runSnap.speedPreference === 1 ? 2 : 1)}
        onTogglePause={pause}
        onToggleMute={() => changeSound({ ...sound, muted: !sound.muted })}
        onVolumes={change => changeSound({ ...sound, ...change })}
        sound={sound}
        sharing={sharing}
        tellSharing={!toldShare}
        onShare={share => { sharingNow.current = share; setSharing(share); writeLocal('share', share); }}
        onMenuChange={menuChange}
        onViewBoard={(viewing, raider) => { inspecting.current = viewing; engineRef.current?.setInspecting(viewing, raider); }}
        enemyInfo={enemyInfo}
        onPostcard={postcard}
        postcardImage={postcardImage}
        tips={bestRuns.totalWins === 0}
        seenTips={seenTips}
        onDismissTip={dismissTip}
        showRunStamp={showRunStamp}
        onDismissRunStamp={() => setShowRunStamp(false)}
        onOpenRunStamp={() => { setMenuOpen(false); setShowRunStamp(true); }}
        onResetCamera={() => { engineRef.current?.resetCamera(); audio.playUi('click'); }}
        onRestart={() => start(sim.seed, 'restart', sim.modifier)}
        onReplayMap={() => start(sim.seed, 'replay', sim.modifier)}
        unlockedNow={unlockedNow}
        nextMapLabel={following.seed === null ? 'New random map' : `Next map: ${mapName(following.seed)}`}
        onNextMap={() => { keepChoice(following); play(following); }}
        onBackToTitle={title}
      /></RunReportContext.Provider>}
    </div>
  );
};

export default GameMode;
