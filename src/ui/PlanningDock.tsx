import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  fireLoss,
  getCardCategoryMeta,
  getCardFamily,
  getCardShortDesc,
  type CardFamily,
} from '../game/rules';
import type { Card, Snapshot } from '../game/runTypes';
import type { GameHudProps } from './GameHud';
import { getTip, guideStep } from './tips';
import { EnemyGlyph, FireIcon, MoonIcon, Portrait, ResetCameraIcon, TileCardArt } from './icons';
import { RELICS } from '../game/rules';
import { boardUi, type SpotlightId } from '../render/boardView';

export { getCardFamily, type CardFamily };



export function CardCostPill({ left }: { left: number }) {
  return <span className="hud-cost-pill is-path" title="Free">{left ? `${left} left` : 'Free'}</span>;
}

export function CardMetaBadges({ family, placement }: { family: CardFamily; placement: string }) {
  return (
    <span className="hud-meta-badges">
      <span className={`hud-micro-pill is-family is-${family}`}>{family === 'path' ? 'Path' : 'Building'}</span>
      <span className="hud-micro-pill is-target">{placement}</span>
    </span>
  );
}

function CardPicture({ card, size }: { card: Card; size: number }) {
  const family = getCardFamily(card.kind);
  return (
    <span className={`ui-card-art-window hud-art-${card.kind} is-${family}`}>
      <TileCardArt tileId={card.tileId} size={size} />
    </span>
  );
}

function instruction(s: Snapshot, card: Card) {
  if (card.kind !== 'path' && !s.playsLeft) {
    if (s.pathCard) return 'Lay your path tiles.';
    return 'Out of plays. Start the night.';
  }
  if (s.activeCardUnplaceable) {
    if (card.kind === 'path') return 'Path is stuck. Tap the ring at its end.';
    return 'No spots left.';
  }
  if (card.kind === 'path') return 'Pick a green spot.';
  if (card.kind === 'lantern') return 'Place near the fire or a Lantern.';
  if (s.modifier === 'bees' && card.kind === 'hive') return 'Place in the light, near dark path.';
  return 'Place in the light.';
}

/** On phones, the way back to the whole map. Only there once the player has moved it. */
export function ResetView({ onResetCamera }: Pick<GameHudProps, 'onResetCamera'>) {
  const moved = useSyncExternalStore(boardUi.subscribe, boardUi.getMoved, boardUi.getMoved);
  return moved && <button className="reset-view paper" aria-label="Reset view" title="Reset view" onClick={onResetCamera}>
    <ResetCameraIcon size={21} />
  </button>;
}

function Hand({ snap: s, onSelectCard }: GameHudProps) {
  const list = useRef<HTMLDivElement>(null);
  const cards = s.pathCard ? [s.pathCard, ...s.handCards] : s.handCards;
  useLayoutEffect(() => {
    const hand = list.current;
    if (hand && hand.scrollWidth > hand.clientWidth) {
      hand.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [s.selectedCardUid, cards.length]);

  const hasDivider = Boolean(s.pathCard && s.handCards.length > 0);

  return <div ref={list} className="hud-hand-list" role="group" aria-label="Daily path and hand">
    {cards.map((c, idx) => {
      const selected = s.activeCard?.uid === c.uid;
      const family = getCardFamily(c.kind);
      const unavailable = family !== 'path' && !s.playsLeft;
      return (
        <React.Fragment key={c.uid}>
          <button
            className={`ui-tile-card hud-hand-card is-${family}${unavailable ? ' is-unavailable' : ''}`}
            aria-pressed={selected} onClick={() => onSelectCard(c.uid)} title={getCardShortDesc(c, s.modifier, s.relicAwake)}>
            {family === 'path' && <CardCostPill left={s.pathLeft} />}
            <CardPicture card={c} size={88} />
            <span className="hud-hand-name">{c.name}</span>
          </button>
          {hasDivider && idx === 0 && <span className="hud-hand-divider" aria-hidden="true" />}
        </React.Fragment>
      );
    })}
    {!cards.length && <span className="empty-hand">No cards left</span>}
  </div>;
}

function UndoButton({ onUndo, canUndo }: GameHudProps) {
  return <button onClick={onUndo} disabled={!canUndo} title="Undo (Z)" aria-label="Undo">
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3 2 8l5 5M3 8h9a5 5 0 0 1 0 10H9"/>
    </svg>
    <span>Undo</span>
  </button>;
}

/** Nothing useful is left to do today, so the night is the next step. */
function readyForNight(s: Snapshot) {
  const pathDone = !s.pathLeft || (s.activeCard?.kind === 'path' && s.activeCardUnplaceable);
  return !fireLoss(s.placedHits.falls) || (pathDone && (!s.playsLeft || !s.handCards.length));
}

/** Upright phones leave the card's words out of the tray. Tapping a card shows them for a while, or until it is played. */
const CARD_WORDS_MS = 5000;

export function PlanningDock(allProps: GameHudProps & {
  /** Something else is on top, so a spotlight waits its turn. */
  covered?: boolean;
  onSpotlight?: (id: SpotlightId | null) => void;
}) {
  const [asked, setAsked] = useState<{ uid: string; left: string } | null>(null);
  const left = (now: Snapshot) => `${now.pathLeft}|${now.playsLeft}`;
  useEffect(() => {
    if (!asked) return;
    const timer = window.setTimeout(() => setAsked(null), CARD_WORDS_MS);
    return () => window.clearTimeout(timer);
  }, [asked]);
  const props = { ...allProps, onSelectCard: (uid: string) => {
    setAsked({ uid, left: left(allProps.snap) });
    allProps.onSelectCard(uid);
  } };
  const { snap: s, onRingBell } = props;
  const card = s.activeCard;
  const path = card?.kind === 'path';
  const info = s.hoverInfo;
  const hint = props.enemyInfo || info?.hints.join(' · ') || info?.reason || '';
  const found = props.tips ? getTip(s, props.seenTips) : null;
  // The dock is made new each day, so closing today's tip doesn't bring up another (except Day 1 intro -> Path step)
  const [todaysTip] = useState(found?.id);
  const tip = (s.day === 1 && todaysTip === 'w-fire') || found?.id === todaysTip ? found : null;
  const guide = guideStep(s, props.tips, props.seenTips);
  // The moment a relic wakes, say what the player just won
  const [asleepAtDawn] = useState(!s.relicAwake);
  const [metRelic, setMetRelic] = useState(false);
  const woke = asleepAtDawn && !metRelic ? s.relicAwake : null;
  const note = hint && <div role="status" className={'map-note paper' + (hint === info?.reason ? ' hud-danger' : '')}>{hint}</div>
    || card && asked?.uid === card.uid && asked.left === left(s) && <div role="status" className="map-note card-words paper">
      {getCardShortDesc(card, s.modifier, s.relicAwake)} <span className="target-note">{instruction(s, card)}</span>
    </div>;
  // Only the dock knows whether a card is really on screen, so it says when the rest of the HUD steps aside
  const spotlight = tip?.spotlight && !woke && !allProps.covered && !props.showRunStamp ? tip.spotlight : null;
  const { onSpotlight } = allProps;
  useLayoutEffect(() => {
    onSpotlight?.(spotlight);
    return () => onSpotlight?.(null);
  }, [spotlight, onSpotlight]);
  // Visual spotlight beats (Fire/light, sleeping relics, special raiders, bosses) stand alone until "Got it"
  if (spotlight && tip) return (
    <div className="hud-bottom-zone is-planning is-spotlight">
      <div role="note" className={`hud-tip is-spotlight paper${tip.items ? ' has-items' : ''}${!tip.step && tip.id.startsWith('w-boss-') ? ' is-boss-tip' : ''}`}>
        <div className="tip-head">
          <div className="tip-lead">
            {tip.fireIcon && <span className="tip-fire-badge" aria-hidden="true"><FireIcon size={34} /></span>}
            {tip.enemy && <EnemyGlyph kind={tip.enemy} size={42} />}
            {tip.pictures && <span className="tip-pictures">{tip.pictures.map(name => <Portrait key={name} name={name} size={44} />)}</span>}
            <span>{tip.text}</span>
          </div>
          <button className="storybook-btn storybook-btn--bell spotlight-ok" onClick={() => props.onDismissTip?.(tip.id)}>Got it</button>
        </div>
        {tip.items && (
          <div className="tip-items">
            {tip.items.map(item => <div key={item.name} className="tip-item">
              <Portrait name={item.picture} size={40} />
              <div><strong>{item.name}</strong><small>{item.text}</small></div>
            </div>)}
          </div>
        )}
      </div>
    </div>
  );
  // A new player's first job fills the screen on its own
  if (guide === 1 && tip) return (
    <div className="hud-bottom-zone is-planning">
      <ResetView {...props} />
      {note}
      <div className="hud-day-dock is-guide paper">
        <Hand {...props} snap={{ ...s, handCards: [] }} />
        <p role="note" className="guide-text"><b className="tip-step">1 of 3</b>{tip.text}</p>
        <div className="day-tools"><UndoButton {...props} /></div>
      </div>
    </div>
  );
  return (
    <div className="hud-bottom-zone is-planning">
      <ResetView {...props} />
      {note}
      {woke ? <div role="status" className="hud-tip relic-woke paper">
        <Portrait name={woke} size={56} />
        <span><b>{RELICS[woke].name} is awake!</b> {RELICS[woke].text} It lasts the whole game.</span>
        <button className="hud-text" onClick={() => setMetRelic(true)}>Got it</button>
      </div> : tip && <div role="note" className={`hud-tip paper${!tip.step && tip.id.startsWith('w-boss-') ? ' is-boss-tip' : ''}${tip.items ? ' has-items' : ''}`}>
        {tip.items ? <>
          <div className="tip-head">
            <span>{tip.text}</span>
            <button className="hud-text" onClick={() => props.onDismissTip?.(tip.id)}>Got it</button>
          </div>
          <div className="tip-items">
            {tip.items.map(item => <div key={item.name} className="tip-item">
              <Portrait name={item.picture} size={40} />
              <div><strong>{item.name}</strong><small>{item.text}</small></div>
            </div>)}
          </div>
        </> : <>
          {tip.pictures && <span className="tip-pictures">{tip.pictures.map(name => <Portrait key={name} name={name} size={44} />)}</span>}
          <span>{tip.step && <b className="tip-step">{tip.step} of 3</b>}{tip.text}</span>
          {(!tip.step || tip.step === 3) && <button className="hud-text" onClick={() => props.onDismissTip?.(tip.id)}>Got it</button>}
        </>}
      </div>}
      <div className="hud-day-dock paper">
        <Hand {...props} />
        <section className="card-detail" aria-label="Selected card">
            {card && (() => {
              const meta = getCardCategoryMeta(card);
              return <>
                <div className="card-heading" aria-live="polite">
                  <strong>{card.name}</strong>
                  <CardMetaBadges family={meta.family} placement={meta.placement} />
                </div>
                <p className="card-desc">{getCardShortDesc(card, s.modifier, s.relicAwake)}</p>
                <p className={s.activeCardUnplaceable && (path || s.playsLeft > 0) ? 'hud-danger' : 'target-note'}>{instruction(s, card)}</p>
              </>;
            })()}
            {!card && <strong>Ready for night</strong>}
        </section>
        <section className="turn-actions" aria-label="Day controls">
          <div className="play-counter">
            <strong>{s.playsLeft} {s.playsLeft === 1 ? 'play' : 'plays'}<span> left</span></strong>
          </div>
          <div className="day-tools">
            <UndoButton {...props} />
          </div>
          {!guide && <button className={'storybook-btn hud-btn-bell' + (readyForNight(s) ? ' storybook-btn--bell' : '')}
            onClick={onRingBell} title="Start the night (Space)">
            <MoonIcon size={25} />Start night
          </button>}
        </section>
      </div>
    </div>
  );
}
