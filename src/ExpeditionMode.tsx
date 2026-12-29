import { useState } from 'react';
import { createExpedition, type ExpeditionState } from './game/expedition';
import { checkpointExpedition, readExpeditionProgress, writeExpeditionProgress } from './expeditionStorage';
import Expedition from './ui/Expedition';
import { HearthIcon } from './ui/icons';
import './ExpeditionMode.css';

const FIRST_SEED = 137;

export default function ExpeditionMode({ onExit }: { onExit: () => void }) {
  const [progress, setProgress] = useState(readExpeditionProgress);
  const [state, setState] = useState<ExpeditionState | null>(null);
  const [replaySeed, setReplaySeed] = useState<number | null>(null);
  const [tool, setTool] = useState<ExpeditionState['tool']>('lantern');
  const [saveFailed, setSaveFailed] = useState(false);
  const canFerry = progress.discoveries.includes('watermill');
  const canResume = progress.state?.phase === 'planning';

  function update(next: ExpeditionState) {
    const checkpoint = checkpointExpedition(progress, next);
    if (checkpoint === progress) {
      setState(next);
      return;
    }
    const unlockedFerry = !canFerry && checkpoint.discoveries.includes('watermill');
    const saved = unlockedFerry
      ? { ...next, notice: `${next.notice} Otter Ferry is ready for future expeditions.` }
      : next;
    const savedProgress = { ...checkpoint, state: saved };
    setState(saved);
    setProgress(savedProgress);
    setSaveFailed(!writeExpeditionProgress(savedProgress));
  }

  function start(practice = false) {
    if (!practice && canResume && !window.confirm('Replace your saved expedition?')) return;
    const seed = replaySeed ?? (progress.state ? (progress.state.seed + Number(!practice)) >>> 0 : FIRST_SEED);
    update(createExpedition(seed, { practice, tool: !practice && canFerry ? tool : 'lantern' }));
  }

  function leaveOuting(): boolean {
    return state?.phase !== 'outing' || state.practice ||
      window.confirm('Leave this outing? Your expedition will resume at the last Hearth visit.');
  }

  if (state) {
    return (
      <>
        <Expedition
          state={state}
          onChange={update}
          onReplay={() => {
            if (state.practice) {
              update(createExpedition(state.seed, { practice: true }));
            } else if (leaveOuting()) {
              setReplaySeed(state.seed);
              setState(null);
            }
          }}
          onExit={() => {
            if (leaveOuting()) onExit();
          }}
        />
        {saveFailed && <div className="planning-notice parchment-panel" role="alert">
          This device couldn’t save the expedition.
          <button type="button" className="storybook-btn" onClick={() => setSaveFailed(false)}>Dismiss</button>
        </div>}
      </>
    );
  }

  return (
    <main className="expedition-setup" aria-labelledby="expedition-title">
      <section className="parchment-panel expedition-setup-card">
        <header>
          <HearthIcon size={44} />
          <h1 id="expedition-title">Lantern Expedition</h1>
          <p>Lead a crew by lamplight and bring the woodland supplies home.</p>
        </header>
        {canResume && <button type="button" className="storybook-btn storybook-btn--amber"
          autoFocus onClick={() => setState(progress.state)}>
          Resume expedition
        </button>}
        {canFerry && <fieldset className="expedition-equipment">
          <legend>Equipment for your next expedition</legend>
          <label>
            <input type="radio" name="expedition-tool" checked={tool === 'lantern'} onChange={() => setTool('lantern')} />
            <span><strong>Traveling Lantern</strong><small>See farther around the crew.</small></span>
          </label>
          <label>
            <input type="radio" name="expedition-tool" checked={tool === 'otter'} onChange={() => setTool('otter')} />
            <span><strong>Otter Ferry</strong><small>Cross an unbridged creek with the Otter.</small></span>
          </label>
        </fieldset>}
        <div className="expedition-setup-actions">
          <button type="button" autoFocus={!canResume} className="storybook-btn storybook-btn--amber" onClick={() => start()}>
            {replaySeed === null ? 'Start expedition' : 'Replay this map'}
          </button>
          {replaySeed !== null && <button type="button" className="storybook-btn" onClick={() => setReplaySeed(null)}>
            Choose a new map
          </button>}
          <button type="button" className="storybook-btn" onClick={() => start(true)}>Practice leading</button>
        </div>
        <button type="button" className="storybook-btn expedition-title-button" onClick={onExit}>Back to title</button>
      </section>
    </main>
  );
}
