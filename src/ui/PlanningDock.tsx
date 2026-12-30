import React, { useLayoutEffect, useRef } from 'react';
import {
  getCardBerryCost,
  getCardCategoryMeta,
  getCardFamily,
  getCardShortDesc,
  type CardFamily,
} from '../game/rules';
import type { Card, Snapshot } from '../game/runTypes';
import type { GameHudProps } from './GameHud';
import { ActionCardArt, BellIcon, BerryIcon, TacticCardArt, TileCardArt } from './icons';

export { getCardFamily, type CardFamily };

function Cost({ amount }: { amount: number }) {
  return <span className="hud-cost"><BerryIcon size={15} />{amount}<span className="sr-only">{amount === 1 ? ' berry' : ' berries'}</span></span>;
}

export function CardCostPill({
  family,
  cost,
}: {
  family: CardFamily;
  cost: number;
}) {
  const cls = `hud-cost-pill is-${family}`;
  if (family === 'path') {
    return <span className={cls} title="Permanent path · Free, doesn’t use a hand play">Bonus</span>;
  }
  if (family === 'building') {
    return (
      <span className={cls} title={`Permanent building · ${cost} ${cost === 1 ? 'berry' : 'berries'}`} aria-label={`${cost} ${cost === 1 ? 'berry' : 'berries'}`}>
        <BerryIcon size={16} />{cost}
      </span>
    );
  }
  if (family === 'tactic') {
    return <span className={cls} title="Temporary tactic · Free, lasts tonight only" aria-label="Free, lasts tonight">Tonight</span>;
  }
  return <span className={cls} title="Board action · Free, modifies a built tile" aria-label="Free action">Action</span>;
}

export function CardMetaBadges({
  family,
  duration,
  placement,
  rare = false,
}: {
  family: CardFamily | 'relic';
  duration: string;
  placement?: string;
  rare?: boolean;
}) {
  const familyLabel =
    family === 'path' ? 'Path'
      : family === 'building' ? 'Building'
        : family === 'tactic' ? 'Tactic'
          : family === 'action' ? 'Action'
            : 'Relic';
  return (
    <span className="hud-meta-badges">
      <span className={`hud-micro-pill is-family is-${family}`}>{familyLabel}</span>
      <span className="hud-micro-pill is-duration">{duration}</span>
      {placement && <span className="hud-micro-pill is-target">{placement}</span>}
      {rare && <span className="hud-micro-pill is-rare">Rare</span>}
    </span>
  );
}

function CardPicture({ card, size }: { card: Card; size: number }) {
  const family = getCardFamily(card.kind);
  return (
    <span className={`ui-card-art-window hud-art-${card.kind} is-${family}`}>
      {card.kind === 'tactic' && card.tacticId ? (
        <TacticCardArt tacticId={card.tacticId} size={size} />
      ) : card.kind === 'action' && card.actionId ? (
        <ActionCardArt actionId={card.actionId} size={size} />
      ) : (
        <TileCardArt tileId={card.tileId} specialId={card.specialId} size={size} />
      )}
    </span>
  );
}

function isEchoUnavailable(s: Snapshot, card: Card): boolean {
  return card.kind === 'action' && card.actionId === 'echo_tactic' && !s.lastTacticId;
}

function instruction(s: Snapshot, card: Card) {
  if (card.kind !== 'path' && !s.playsLeft) {
    if (s.pathCard) return 'You still have a free path tile.';
    return s.pocketCard || s.berries < s.pocketCost ? 'Ready for night.' : 'Save a card or start the night.';
  }
  if (isEchoUnavailable(s, card)) return 'Play a Tactic first.';
  if (s.activeCardUnplaceable) {
    if (s.berries < getCardBerryCost(card)) return 'Not enough berries.';
    if (s.selectedPathIndex !== null || s.redrawingPath) return 'No spots here. Try another path.';
    if (card.specialId === 'lantern_bridge' && s.playsLeft) {
      const relay = s.handCards.find(c => c.kind === 'lantern' && s.berries >= getCardBerryCost(c));
      if (relay) return `Try ${relay.name} near a path tip first.`;
    }
    return 'No valid spots. Skip for free.';
  }
  if (s.redrawingPath) return 'Move the tip to a marked tile.';
  if (card.kind === 'path') return s.selectedPathIndex === null ? 'Pick a mark by a path tip.' : `Extend Path ${s.selectedPathIndex + 1}.`;
  if (card.kind === 'lantern') return 'Link to your Fire or a Lantern.';
  if (card.kind === 'tactic' || card.actionId === 'echo_tactic') {
    const tactic = card.tacticId ?? s.lastTacticId;
    return tactic === 'loose_swarm' ? 'Choose a path or lit tile.' : 'Choose an active path tile.';
  }
  if (card.kind === 'action') {
    if (card.actionId === 'shift_fire') return 'Choose a Tower or Beehive.';
    return card.actionId === 'snuff_draw' ? 'Choose a lit Lantern.' : 'Choose a lit Berry Patch.';
  }
  return 'Place on an empty lit tile.';
}

function PathControls({ snap: s, onSelectPath }: GameHudProps) {
  const selected = s.selectedPathIndex;
  return (
    <div className="hud-route" role="group" aria-label="Path options">
      <span>Path</span>
      {s.pathheads.map((head, i) => (
        <button key={head.id} aria-label={'Path ' + (i + 1)} aria-pressed={selected === i}
          disabled={s.redrawingPath && !s.redrawPathIndices.includes(i)}
          title={(head.active ? 'Active tonight' : 'Opens Day ' + head.activatesOnDay) + ' · ' + head.tiles.length + ' tiles'}
          onClick={() => onSelectPath(selected === i ? null : i, s.redrawingPath)}>{i + 1}</button>
      ))}
      {s.redrawPathIndices.length > 0 &&
        <button title="Move a path tip instead of extending the path" aria-pressed={s.redrawingPath}
          onClick={() => onSelectPath(selected !== null && s.redrawPathIndices.includes(selected) ? selected : null, !s.redrawingPath)}>
          Redraw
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
      const cost = getCardBerryCost(c);
      const unavailable = isEchoUnavailable(s, c) || s.berries < cost || (family !== 'path' && !s.playsLeft);
      return (
        <React.Fragment key={c.uid}>
          <button
            className={`ui-tile-card hud-hand-card is-${family}${unavailable ? ' is-unavailable' : ''}`}
            aria-pressed={selected} onClick={() => onSelectCard(c.uid)} title={getCardShortDesc(c)}>
            <CardCostPill family={family} cost={cost} />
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
  const mode = s.movingLanternFrom ? 'Choose a new spot in reach of a light.' :
    s.pendingActionFrom ? 'Choose an empty lit tile for this tower.' :
    s.armingLantern ? 'Choose a lit Lantern to turn into a trap.' : '';
  const info = s.hoverInfo;
  const hint = props.enemyInfo || (props.networkVisible ?
    `${s.loopBeneficiaries} ${s.loopBeneficiaries === 1 ? 'building' : 'buildings'} boosted by Light Loops` :
    info?.hints.join(' · ') || (s.playsLeft || path || mode ? info?.reason : '')) ||
    (!mode && s.freeLanternMovesLeft ? 'Select a Lantern on the map to move it for free.' : '');
  const selectedPath = s.redrawingPath || s.selectedPathIndex !== null;
  const canSkip = s.activeCardUnplaceable && !selectedPath && (path || s.playsLeft > 0);
  const showPocket = saved || (card && !path);
  const extra = s.handCards.length > s.playsLeft;
  return (
    <div className="hud-bottom-zone is-planning">
      {(hint || info?.valid) && <div role="status" className={'map-note paper' + (!hint ? ' touch-only' : hint === info?.reason ? ' hud-danger' : '')}>
        {hint}
        {info?.valid && !props.enemyInfo && <span className="touch-confirm">Tap again to confirm</span>}
      </div>}
      <div className="hud-day-dock paper">
        <Hand {...props} />
        <section className="card-detail" aria-label="Selected card">
          {mode ? <>
            <strong>{s.armingLantern ? 'Arm trap' : s.pendingActionFrom ? 'Move tower' : 'Move Lantern'}</strong>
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
                    duration={meta.duration}
                    placement={meta.placement}
                    rare={card.rarity === 'rare'}
                  />
                </div>
                <p>{getCardShortDesc(card)}</p>
                <p className={s.activeCardUnplaceable && (path || s.playsLeft > 0) ? 'hud-danger' : 'target-note'}>{instruction(s, card)}</p>
              </>;
            })()}
            {!card && <strong>Ready for night</strong>}
            <div className="card-options">
              {path && <PathControls {...props} />}
              {selectedPath && <button className="hud-text cancel-path" onClick={props.onCancelPlan} aria-label="Cancel path selection"><span>Cancel</span></button>}
              {showPocket && <button className="storybook-btn" disabled={!saved && s.berries < s.pocketCost}
                onClick={onPocket} title={saved ? 'Return the saved card to your hand (P)' : 'Keep this card for tomorrow (P)'}>
                {saved ? (swapping ? 'Swap for ' : 'Take ') + saved.name : <>Save for later <Cost amount={s.pocketCost} /></>}
              </button>}
              {canSkip && <button className="storybook-btn" onClick={onSkip} title="Discard for free (S)">Skip</button>}
            </div>
          </>}
        </section>
        <section className="turn-actions" aria-label="Day controls">
          <div className="play-counter">
            <strong>{s.playsLeft} {s.playsLeft === 1 ? 'play' : 'plays'}<span> left</span></strong>
            {extra && <button className="storybook-btn" disabled={!!mode || s.berries < s.extraPlayCost}
              onClick={onBuyExtraPlay} title="Buy another hand play for today (E)" aria-label={`Buy one extra play for ${s.extraPlayCost} berries`}>+1<span> play</span> <Cost amount={s.extraPlayCost} /></button>}
          </div>
          <div className="day-tools">
            <button onClick={onUndo} disabled={!props.canUndo} title="Undo your last move (Z)" aria-label="Undo">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 3 2 8l5 5M3 8h9a5 5 0 0 1 0 10H9"/>
              </svg>
              <span>Undo</span>
            </button>
            {s.armLanternsLeft > 0 && !mode &&
              <button onClick={onToggleArmLantern} title="Turn a lit Lantern into a trap">Arm trap ({s.armLanternsLeft})</button>}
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
