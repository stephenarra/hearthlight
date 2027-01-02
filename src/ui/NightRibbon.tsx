import React, { useEffect } from 'react';
import {
  BOSS_SPECS,
  SPECIAL_RAIDER_ADVICE,
  SPECIAL_RAIDER_FROM,
  SPECIAL_RAIDER_NAME,
  bossAlert,
  getEnemyName,
  type BossSlot,
} from '../game/rules';
import type { Snapshot } from '../game/runTypes';
import { boardUi } from '../render/boardView';
import { EnemyGlyph, Portrait } from './icons';
import { BossStamp, SpecialRaiderStamp } from './RuleStamp';

export interface NightRibbonProps {
  snap: Snapshot;
  onForecastOpen?: () => void;
  guided?: boolean;
}

function bossPinState(day: number, night: number): 'is-done' | 'is-now' | 'is-soon' | '' {
  if (night < day) return 'is-done';
  const alert = bossAlert(day, night);
  if (alert === 'tonight') return 'is-now';
  if (alert === 'tomorrow') return 'is-soon';
  return '';
}

function specialPinState(day: number): 'is-active' | 'is-now' | 'is-soon' | '' {
  if (day > SPECIAL_RAIDER_FROM) return 'is-active';
  const alert = bossAlert(day, SPECIAL_RAIDER_FROM);
  if (alert === 'tonight') return 'is-now';
  if (alert === 'tomorrow') return 'is-soon';
  return '';
}

function bossWhenLabel(day: number, night: number): string {
  if (night < day) return 'Done';
  const alert = bossAlert(day, night);
  if (alert === 'tonight') return 'Tonight';
  if (alert === 'tomorrow') return 'Tomorrow';
  return `Night ${night}`;
}

function specialWhenLabel(day: number): string {
  if (day > SPECIAL_RAIDER_FROM) return `Active · from Night ${SPECIAL_RAIDER_FROM}`;
  const alert = bossAlert(day, SPECIAL_RAIDER_FROM);
  if (alert === 'tonight') return 'Starts tonight';
  if (alert === 'tomorrow') return 'Starts tomorrow';
  return `From Night ${SPECIAL_RAIDER_FROM}`;
}

function bossPinId(b: BossSlot, idx: number): string {
  return `ribbon-boss-${b.kind}-${b.night}-${idx}`;
}

export function NightRibbon({ snap: s, onForecastOpen, guided = false }: NightRibbonProps) {
  useEffect(() => () => {
    const f = boardUi.getHudFocus();
    if (f === 'boss_lights' || f === 'mole') boardUi.setHudFocus(null);
  }, []);
  const phaseWord = s.phase === 'DAY_PHASE' ? 'Day' : 'Night';
  const nights = Array.from({ length: s.maxDays }, (_, i) => i + 1);
  const specialId = 'ribbon-special-raider';
  const specialState = specialPinState(s.day);
  const specialName = SPECIAL_RAIDER_NAME[s.runRaider];

  // Pick the next milestone pin for the ultra-compact phone pill.
  const nextBossSlot = s.bosses
    .map((b, idx) => ({ b, idx }))
    .find(({ b }) => b.night >= s.day);
  const nextPin = s.day <= SPECIAL_RAIDER_FROM && (!nextBossSlot || SPECIAL_RAIDER_FROM < nextBossSlot.b.night)
    ? {
        id: specialId,
        label: specialName,
        night: SPECIAL_RAIDER_FROM,
        state: specialState,
        icon: <EnemyGlyph kind={s.runRaider} size={18} label={specialName} />,
      }
    : nextBossSlot
      ? {
          id: bossPinId(nextBossSlot.b, nextBossSlot.idx),
          label: getEnemyName(nextBossSlot.b.kind),
          night: nextBossSlot.b.night,
          state: bossPinState(s.day, nextBossSlot.b.night),
          icon: <Portrait name={nextBossSlot.b.kind} size={18} label={getEnemyName(nextBossSlot.b.kind)} />,
        }
      : null;

  return (
    <div className="night-ribbon">
      <strong className="ribbon-day-label">
        {phaseWord} {s.day}
        <small>{' / ' + s.maxDays}</small>
      </strong>

      {!guided && (
        <>
          <ol className="night-ribbon-track" aria-label={`Nights 1 to ${s.maxDays}`}>
            {nights.map((n) => {
              const nodeState = n < s.day ? 'is-past' : n === s.day ? 'is-now' : 'is-future';
              const bossesHere = s.bosses
                .map((b, idx) => ({ b, idx }))
                .filter(({ b }) => b.night === n);
              const hasSpecial = n === SPECIAL_RAIDER_FROM;

              return (
                <li
                  key={n}
                  className={`ribbon-node ${nodeState}${hasSpecial ? ' has-special' : ''}${bossesHere.length > 0 ? ' has-boss' : ''}`}
                  aria-current={n === s.day ? 'step' : undefined}
                >
                  <span className="ribbon-dot" aria-hidden="true" />
                  {hasSpecial && (
                    <button
                      type="button"
                      className={`ribbon-pin is-special ${specialState}`}
                      popoverTarget={specialId}
                      onPointerEnter={s.runRaider === 'mole' && s.phase === 'DAY_PHASE' ? () => boardUi.setHudFocus('mole') : undefined}
                      onPointerLeave={s.runRaider === 'mole' ? () => { if (boardUi.getHudFocus() === 'mole') boardUi.setHudFocus(null); } : undefined}
                      onFocus={s.runRaider === 'mole' && s.phase === 'DAY_PHASE' ? () => boardUi.setHudFocus('mole') : undefined}
                      onBlur={s.runRaider === 'mole' ? () => { if (boardUi.getHudFocus() === 'mole') boardUi.setHudFocus(null); } : undefined}
                      aria-label={`${specialName} (${specialWhenLabel(s.day)})`}
                      title={`${specialName} · ${specialWhenLabel(s.day)}`}
                    >
                      <EnemyGlyph kind={s.runRaider} size={16} />
                    </button>
                  )}
                  {bossesHere.map(({ b, idx }) => {
                    const name = getEnemyName(b.kind);
                    const state = bossPinState(s.day, b.night);
                    const canPreviewLights = s.phase === 'DAY_PHASE' && BOSS_SPECS[b.kind].dimsLights && (state === 'is-now' || state === 'is-soon');
                    const onEnter = canPreviewLights ? () => boardUi.setHudFocus('boss_lights') : undefined;
                    const onLeave = canPreviewLights ? () => { if (boardUi.getHudFocus() === 'boss_lights') boardUi.setHudFocus(null); } : undefined;
                    return (
                      <button
                        key={bossPinId(b, idx)}
                        type="button"
                        className={`ribbon-pin is-boss ${state}`}
                        popoverTarget={bossPinId(b, idx)}
                        onPointerEnter={onEnter}
                        onPointerLeave={onLeave}
                        onFocus={onEnter}
                        onBlur={onLeave}
                        aria-label={`${name} (${bossWhenLabel(s.day, b.night)})`}
                        title={`${name} · ${bossWhenLabel(s.day, b.night)}`}
                      >
                        <Portrait name={b.kind} size={22} />
                      </button>
                    );
                  })}
                </li>
              );
            })}
          </ol>

          {nextPin && (
            <button
              type="button"
              className={`ribbon-compact-pin ${nextPin.state}`}
              popoverTarget={nextPin.id}
              aria-label={`Next: ${nextPin.label}, Night ${nextPin.night}`}
              title={`${nextPin.label} · ${nextPin.id === specialId ? specialWhenLabel(s.day) : bossWhenLabel(s.day, nextPin.night)}`}
            >
              {nextPin.icon}
              <span>{nextPin.night === s.day ? '!' : `→${nextPin.night}`}</span>
            </button>
          )}

          {/* Special raider popover */}
          <section
            id={specialId}
            popover="auto"
            className="forecast-details ribbon-popover paper"
            aria-label={`${specialName} details`}
          >
            <button
              type="button"
              className="close-note"
              aria-label={`Close ${specialName}`}
              popoverTarget={specialId}
              popoverTargetAction="hide"
            >
              ×
            </button>
            <div className="ribbon-popover-head">
              <EnemyGlyph kind={s.runRaider} size={46} />
              <div>
                <h3>{specialName}</h3>
                <span className={`ribbon-when ${specialState}`}>{specialWhenLabel(s.day)}</span>
              </div>
            </div>
            <SpecialRaiderStamp kind={s.runRaider} />
            <p>{SPECIAL_RAIDER_ADVICE[s.runRaider]}</p>
          </section>

          {/* One popover per boss slot */}
          {s.bosses.map((b, idx) => {
            const id = bossPinId(b, idx);
            const name = getEnemyName(b.kind);
            const state = bossPinState(s.day, b.night);
            const spec = BOSS_SPECS[b.kind];
            return (
              <section
                key={id}
                id={id}
                popover="auto"
                onToggle={(e) => { if (e.newState === 'open') onForecastOpen?.(); }}
                className="forecast-details ribbon-popover paper"
                aria-label={`${name} details`}
              >
                <button
                  type="button"
                  className="close-note"
                  aria-label={`Close ${name}`}
                  popoverTarget={id}
                  popoverTargetAction="hide"
                >
                  ×
                </button>
                <div className="ribbon-popover-head">
                  <Portrait name={b.kind} size={48} />
                  <div>
                    <h3>{name}</h3>
                    <span className={`ribbon-when ${state}`}>{bossWhenLabel(s.day, b.night)}</span>
                  </div>
                </div>
                <BossStamp kind={b.kind} />
                <p>{spec.rule}</p>
                <p><b>Plan:</b> {spec.plan}</p>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
