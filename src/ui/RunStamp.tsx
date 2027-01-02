import React, { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  BOSS_SPECS,
  MAPS,
  MODIFIERS,
  RELICS,
  SPECIAL_RAIDER_FROM,
  SPECIAL_RAIDER_NAME,
  SPECIAL_RAIDER_SHORT,
  getEnemyName,
  terrainMix,
} from '../game/rules';
import type { Snapshot } from '../game/runTypes';
import { EnemyGlyph, Portrait } from './icons';
import { GroundStamp, ModifierStamp, RelicStamp, SpecialRaiderStamp } from './RuleStamp';

export interface RunStampProps {
  snap: Snapshot;
  onBegin: () => void;
}

export function RunStampView({
  snap: s,
  onBegin,
  dialogRef,
  titleId,
  closing = false,
}: RunStampProps & { dialogRef?: React.Ref<HTMLDialogElement>; titleId: string; closing?: boolean }) {
  const mapLabel = MAPS.find((m) => m.seed === s.seed)?.label ?? 'Woodland';
  const mix = terrainMix(s.seed);
  const groundLabel = mix === 'cliff' ? 'High ground' : 'Thorns';
  const groundShort = mix === 'cliff' ? 'Towers reach farther on ledges' : 'Hurts raiders on the path';
  const specialName = SPECIAL_RAIDER_NAME[s.runRaider];
  const nights = Array.from({ length: s.maxDays }, (_, i) => i + 1);

  return (
    <dialog
      ref={dialogRef}
      className={'hud-sheet run-stamp paper' + (closing ? ' is-closing' : '')}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onBegin(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onBegin(); }}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
          // Avoid double-firing if focus is already on the Begin button for Space/Enter.
          if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof HTMLButtonElement) return;
          e.preventDefault();
          if (!e.repeat) onBegin();
        }
      }}
    >
      <header className="hud-sheet-head">
        <span className="section-label">This clearing</span>
        <h2 tabIndex={-1} id={titleId}>{mapLabel}</h2>
        <span className="hud-briar-rule" aria-hidden="true" />
      </header>

      <div className="run-stamp-cards">
        <article className="run-stamp-card">
          <span className="section-label">Ground</span>
          <strong>{groundLabel}</strong>
          <GroundStamp mix={mix} />
          <small>{groundShort}</small>
        </article>

        <article className="run-stamp-card">
          <span className="section-label">Night {SPECIAL_RAIDER_FROM}+</span>
          <strong className="run-stamp-title-inline">
            <EnemyGlyph kind={s.runRaider} size={26} />
            {specialName}
          </strong>
          <SpecialRaiderStamp kind={s.runRaider} />
          <small>{SPECIAL_RAIDER_SHORT[s.runRaider]}</small>
        </article>

        {s.modifier && (
          <article className="run-stamp-card">
            <span className="section-label">Rule</span>
            <strong>{MODIFIERS[s.modifier].name}</strong>
            <ModifierStamp kind={s.modifier} />
            <small>{MODIFIERS[s.modifier].short}</small>
          </article>
        )}
      </div>

      {s.relics.length > 0 && (
        <section className="run-stamp-relics" aria-label="Relics">
          <span className="section-label">Light one with a Lantern</span>
          <div className="run-stamp-relic-row">
            {s.relics.map((r) => (
              <div key={r.kind} className="run-stamp-relic">
                <Portrait name={r.kind} size={38} />
                <div>
                  <strong>{RELICS[r.kind].name}</strong>
                  <RelicStamp kind={r.kind} />
                  <small>{RELICS[r.kind].short}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="run-stamp-timeline" aria-label={`${s.maxDays}-night preview`}>
        <ol className="run-stamp-track">
          {nights.map((n) => {
            const bossesHere = s.bosses.filter((b) => b.night === n);
            const hasSpecial = n === SPECIAL_RAIDER_FROM;
            return (
              <li
                key={n}
                className={`run-stamp-node${n === 1 ? ' is-start' : ''}${hasSpecial ? ' has-special' : ''}${bossesHere.length > 0 ? ' has-boss' : ''}`}
              >
                <span className="run-stamp-dot" aria-hidden="true" />
                <span className="run-stamp-night">{n}</span>
                {hasSpecial && (
                  <span className="run-stamp-pin is-special">
                    <EnemyGlyph kind={s.runRaider} size={22} label={specialName} />
                    <b>{specialName}s</b>
                  </span>
                )}
                {bossesHere.map((b, idx) => (
                  <span key={`${b.kind}-${b.night}-${idx}`} className="run-stamp-pin is-boss">
                    <Portrait name={b.kind} size={32} label={getEnemyName(b.kind)} />
                    <b>{getEnemyName(b.kind)}</b>
                    <small>{BOSS_SPECS[b.kind].short}</small>
                  </span>
                ))}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="hud-sheet-actions">
        <button type="button" className="storybook-btn storybook-btn--bell hud-btn-play run-stamp-begin" onClick={onBegin}>
          Begin
        </button>
      </div>
    </dialog>
  );
}

export function RunStamp({ snap, onBegin }: RunStampProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    if (closing) return;
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onBegin();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      onBegin();
    }, 170);
  }, [closing, onBegin]);

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (typeof el.showModal === 'function' && !el.open) el.showModal();
    el.querySelector<HTMLButtonElement>('.run-stamp-begin')?.focus();
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      if (typeof el.close === 'function' && el.open) el.close();
    };
  }, []);

  return <RunStampView snap={snap} onBegin={dismiss} dialogRef={dialog} titleId={titleId} closing={closing} />;
}
