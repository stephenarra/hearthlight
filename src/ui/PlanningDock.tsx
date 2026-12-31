import React, { useLayoutEffect, useRef } from 'react';
import {
  getCardCategoryMeta,
  getCardFamily,
  getCardShortDesc,
  type CardFamily,
} from '../game/rules';
import type { Card, Snapshot } from '../game/runTypes';
import type { GameHudProps } from './GameHud';
import { SAVE_CARD_DAY, getTip, showPathControls } from './tips';
import { WEAVE_MIN_PATH } from '../game/weave';
import { BellIcon, BerryIcon, TileCardArt } from './icons';

export { getCardFamily, type CardFamily };

function Cost({ amount }: { amount: number }) {
  return <span className="hud-cost"><BerryIcon size={15} />{amount}<span className="sr-only">{amount === 1 ? ' berry' : ' berries'}</span></span>;
}

export function CardCostPill({
  family,
  cost,
  left,
}: {
  family: CardFamily;
  cost: number;
  left?: number;
}) {
  const cls = `hud-cost-pill is-${family}`;
  if (family === 'path') {
    return <span className={cls} title="Free, doesn’t use a play">{left ? `${left} left` : 'Free'}</span>;
  }
  return (
    <span className={cls} title={`Building · ${cost} ${cost === 1 ? 'berry' : 'berries'}`} aria-label={`${cost} ${cost === 1 ? 'berry' : 'berries'}`}>
      <BerryIcon size={16} />{cost}
    </span>
  );
}

export function CardMetaBadges({
  family,
  placement,
  rare = false,
}: {
  family: CardFamily | 'relic';
  placement?: string;
  rare?: boolean;
}) {
  const familyLabel = family === 'path' ? 'Path' : family === 'building' ? 'Building' : 'Relic';
  return (
    <span className="hud-meta-badges">
      <span className={`hud-micro-pill is-family is-${family}`}>{familyLabel}</span>
      {placement && <span className="hud-micro-pill is-target">{placement}</span>}
      {rare && <span className="hud-micro-pill is-rare">Rare</span>}
    </span>
  );
}

function CardPicture({ card, size }: { card: Card; size: number }) {
  const family = getCardFamily(card.kind);
  return (
    <span className={`ui-card-art-window hud-art-${card.kind} is-${family}`}>
      <TileCardArt tileId={card.tileId} specialId={card.specialId} size={size} />
    </span>
  );
}

function instruction(s: Snapshot, card: Card) {
  if (card.kind !== 'path' && !s.playsLeft) {
    if (s.pathCard) return 'You still have path tiles to lay.';
    return 'Out of plays. Unused cards go back to your deck.';
  }
  if (s.activeCardUnplaceable) {
    if (s.selectedPathIndex !== null || s.redrawingPath) return 'No spots here. Try another path.';
    if (card.specialId === 'lantern_bridge' && s.playsLeft) {
      const relay = s.handCards.find(c => c.kind === 'lantern');
      if (relay) return `Try ${relay.name} near the end of a path first.`;
    }
    if (card.kind === 'path') return 'The path is boxed in. Pick up its end to go another way.';
    return 'No valid spots.';
  }
  if (s.redrawingPath) return 'Move the end of the path to a marked spot.';
  if (card.kind === 'path') return 'Pick a marked spot at the end of the path.';
  if (card.kind === 'lantern') return 'Place near the Fire or another Lantern.';
  if (s.flip === 'bees' && card.kind === 'hive') return 'Place on colored ground, near dark path.';
  return 'Place on colored ground.';
}

function PathControls({ snap: s, onSelectPath }: GameHudProps) {
  const selected = s.selectedPathIndex;
  return (
    <div className="hud-route" role="group" aria-label="Path options">
      {s.redrawingPath && <span>Path</span>}
      {s.redrawingPath && s.pathheads.map((head, i) => (
        <button key={head.id} aria-label={'Path ' + (i + 1)} aria-pressed={selected === i}
          disabled={s.redrawingPath && !s.redrawPathIndices.includes(i)}
          title={'Show spots for Path ' + (i + 1) + (head.active ? '' : ' (opens Day ' + head.activatesOnDay + ')')}
          onClick={() => onSelectPath(selected === i ? null : i, s.redrawingPath)}>{i + 1}</button>
      ))}
      {s.redrawPathIndices.length > 0 &&
        !s.redrawingPath && <button className="storybook-btn" title="Move the end of a path instead of extending it"
          onClick={() => onSelectPath(null, true)}>
          Redraw instead
        </button>}
    </div>
  );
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
            aria-pressed={selected} onClick={() => onSelectCard(c.uid)} title={getCardShortDesc(c, s.flip)}>
            {family === 'path' && <CardCostPill family={family} cost={0} left={s.pathLeft} />}
            <CardPicture card={c} size={88} />
            <span className="hud-hand-name">{c.name}</span>
          </button>
          {hasDivider && idx === 0 && <span className="hud-hand-divider" aria-hidden="true" />}
        </React.Fragment>
      );
    })}
    {!cards.length && <span className="empty-hand">No cards left today</span>}
  </div>;
}

export function PlanningDock(props: GameHudProps) {
  const { snap: s, onSkip, onPocket, onBuyExtraPlay, onToggleArmLantern, onRingBell, onUndo } = props;
  const card = s.activeCard;
  const saved = s.pocketCard;
  const path = card?.kind === 'path';
  const swapping = saved && card && !path;
  const mode = s.armingLantern ? 'Choose a Lantern. It explodes when raiders pass and relights at Dawn.' : '';
  const info = s.hoverInfo;
  const hint = props.enemyInfo || info?.hints.join(' · ') || (s.playsLeft || path || mode ? info?.reason : '') || '';
  const found = props.tips && !mode ? getTip(s, props.seenTips) : null;
  const tip = found && !props.seenTips?.includes(found.id) ? found : null;
  const selectedPath = s.redrawingPath || s.selectedPathIndex !== null;
  const canSkip = false;
  const canLift = s.liftsLeft > 0 && s.pathheads[0]?.tiles.length > WEAVE_MIN_PATH;
  const showPocket = false;
  const extra = false;
  const urgeBuy = extra && !s.playsLeft && !mode && s.berries >= s.extraPlayCost;
  return (
    <div className="hud-bottom-zone is-planning">
      {(hint || info?.valid) && <div role="status" className={'map-note paper' + (!hint ? ' touch-only' : hint === info?.reason ? ' hud-danger' : '')}>
        {hint}
        {info?.valid && !props.enemyInfo && <span className="touch-confirm">Tap again to confirm</span>}
      </div>}
      {tip && <div role="note" className="hud-tip paper">
        <span>{tip.text}</span>
        <button className="hud-text" onClick={() => props.onDismissTip?.(tip.id)}>Got it</button>
      </div>}
      <div className="hud-day-dock paper">
        <Hand {...props} />
        <section className="card-detail" aria-label="Selected card">
          {mode ? <>
            <strong>Set trap</strong>
            <p>{mode}</p>
            <button className="storybook-btn" onClick={props.onCancelPlan}>Cancel</button>
          </> : <>
            {card && (() => {
              const meta = getCardCategoryMeta(card);
              return <>
                <div className="card-heading" aria-live="polite">
                  <strong>{card.name}</strong>
                  <CardMetaBadges
                    family={meta.family}
                    placement={meta.placement}
                    rare={card.rarity === 'rare'}
                  />
                </div>
                <p className="card-desc">{getCardShortDesc(card, s.flip)}</p>
                <p className={s.activeCardUnplaceable && (path || s.playsLeft > 0) ? 'hud-danger' : 'target-note'}>{instruction(s, card)}</p>
              </>;
            })()}
            {!card && <strong>Ready for night</strong>}
            <div className="card-options">
              {canLift && <button className="storybook-btn" onClick={props.onLiftPath}
                title={s.flip === 'thorn' ? `Turn the last tile of the path into brambles. You don’t get it back (${s.liftsLeft} left today)` : `Take back the last tile of the path (${s.liftsLeft} left today)`}>{s.flip === 'thorn' ? 'Grow brambles' : 'Pick up end'}</button>}
              {selectedPath && <button className="hud-text cancel-path" onClick={props.onCancelPlan} aria-label="Cancel path selection"><span>Cancel</span></button>}
              {showPocket && <button className="storybook-btn" disabled={!saved && s.berries < s.pocketCost}
                onClick={onPocket} title={saved ? 'Return the saved card to your hand (P)' : 'Keep this card for tomorrow. Others go back in your deck (P)'}>
                {saved ? (swapping ? 'Swap for ' : 'Take ') + saved.name : <>Keep for tomorrow <Cost amount={s.pocketCost} /></>}
              </button>}
              {canSkip && <button className="storybook-btn" onClick={onSkip} title="Discard for free (S)">Skip</button>}
            </div>
          </>}
        </section>
        <section className="turn-actions" aria-label="Day controls">
          <div className="play-counter">
            <strong>{s.playsLeft} {s.playsLeft === 1 ? 'play' : 'plays'}<span> left</span></strong>
            {extra && <button className={'storybook-btn' + (urgeBuy ? ' is-urged' : '')} disabled={!!mode || s.berries < s.extraPlayCost}
              onClick={onBuyExtraPlay} title="Buy another hand play for today (E)" aria-label={`Buy one extra play for ${s.extraPlayCost} berries`}><span>Buy</span> +1 <Cost amount={s.extraPlayCost} /></button>}
          </div>
          <div className="day-tools">
            <button onClick={onUndo} disabled={!props.canUndo} title="Undo your last move (Z)" aria-label="Undo">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 3 2 8l5 5M3 8h9a5 5 0 0 1 0 10H9"/>
              </svg>
              <span>Undo</span>
            </button>
            {s.armLanternsLeft > 0 && !mode &&
              <button onClick={onToggleArmLantern} title="Turn a Lantern into a trap for tonight">Set trap ({s.armLanternsLeft})</button>}
          </div>
          <button className="storybook-btn storybook-btn--bell hud-btn-bell"
            disabled={!!mode} onClick={onRingBell} title="Discard unplayed cards and begin the night (Space)">
            <BellIcon size={25} />Start night
          </button>
        </section>
      </div>
    </div>
  );
}
