import React, { useState } from 'react';
import {
  RUN_ACTION_SPECS, RUN_TONIGHT_EFFECT_SPECS, getCardBerryCost,
} from '../game/rules';
import type { Card, CardKind, Snapshot, TonightEffect } from '../game/runTypes';
import type { GameHudProps } from './GameHud';
import { ActionCardArt, BellIcon, BerryIcon, TacticCardArt, TileCardArt } from './icons';

export type CardFamily = 'path' | 'building' | 'tactic' | 'action';

export function getCardFamily(kind: CardKind): CardFamily {
  if (kind === 'path') return 'path';
  if (kind === 'tactic') return 'tactic';
  if (kind === 'action') return 'action';
  return 'building';
}

function Cost({ amount }: { amount: number }) {
  return <span className="hud-cost"><BerryIcon size={15} />{amount}<span className="sr-only"> berries</span></span>;
}

export function CardCostPill({
  family,
  cost,
  floating = false,
}: {
  family: CardFamily;
  cost: number;
  floating?: boolean;
}) {
  const cls = `hud-cost-pill is-${family}${floating ? ' is-floating' : ''}`;
  if (family === 'path') return <span className={cls} title="Free — doesn’t use a hand play">Bonus</span>;
  if (family === 'building') {
    return (
      <span className={cls} aria-label={`${cost} ${cost === 1 ? 'berry' : 'berries'}`}>
        <BerryIcon size={10} />{cost}
      </span>
    );
  }
  return <span className={cls}>Free</span>;
}

export function CardMetaBadges({
  family,
  duration,
  targetTag,
  rare = false,
}: {
  family: CardFamily | 'relic';
  duration: string;
  targetTag?: string;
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
      {targetTag && <span className="hud-micro-pill is-target">{targetTag}</span>}
      {rare && <span className="hud-micro-pill is-rare">Rare</span>}
    </span>
  );
}

export function getCardBadges(card: Card): {
  family: CardFamily;
  cost: number;
  duration: string;
  targetTag?: string;
} {
  const family = getCardFamily(card.kind);
  const cost = getCardBerryCost(card);
  if (card.kind === 'tactic' && card.tacticId) {
    const spec = RUN_TONIGHT_EFFECT_SPECS[card.tacticId];
    return { family, cost, duration: spec.badge, targetTag: spec.targetTag };
  }
  if (card.kind === 'action' && card.actionId) {
    const spec = RUN_ACTION_SPECS[card.actionId];
    return { family, cost, duration: spec.badge, targetTag: spec.targetTag };
  }
  return { family, cost, duration: 'Forever' };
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

const ARMED_SHORT_LABELS: Record<TonightEffect['kind'], string> = {
  fireline: 'Fireline',
  acorn_volley: 'Volley',
  berry_bait: 'Bait',
  loose_swarm: 'Swarm',
  bell_stun: 'Stun Bell',
};

function formatArmedChip(effect: TonightEffect): { label: string; color: string; title: string } {
  const spec = RUN_TONIGHT_EFFECT_SPECS[effect.kind];
  const short = ARMED_SHORT_LABELS[effect.kind] ?? effect.name;
  const chargeSuffix = effect.chargesLeft && effect.chargesLeft > 0 ? ` ×${effect.chargesLeft}` : '';
  return {
    label: `${short}${chargeSuffix}`,
    color: spec?.color ?? '#9e6b2e',
    title: `${spec?.name ?? effect.name} — ${spec?.shortDesc ?? ''}`,
  };
}

function isEchoUnavailable(s: Snapshot, card: Card): boolean {
  return card.kind === 'action' && card.actionId === 'echo_tactic' && !s.lastTacticId;
}

function activeRule(s: Snapshot, card: Card) {
  if (s.pendingActionFrom) return 'Pick a lit empty tile to place your shifted Tower.';
  if (isEchoUnavailable(s, card)) return 'Play a Tactic first to echo it.';
  if (s.redrawingPath) return 'Use this tile to move a path tip. Its trap moves with it.';
  if (card.kind === 'path') return card.specialId ? card.shortDesc : 'Extend a path through light or ink. Cross a straight creek for a Bridge.';
  if (card.kind === 'patch' && s.day === s.maxDays) return 'Draws Crows away from the Fire, or helps a nearby Beehive sting twice.';
  return card.shortDesc;
}

function teaching(s: Snapshot) {
  if (s.activeCard && isEchoUnavailable(s, s.activeCard)) {
    return 'Play a Tactic first to echo it.';
  }
  if (s.activeCardUnplaceable && s.activeCard) {
    const cost = getCardBerryCost(s.activeCard);
    if (cost > 0 && s.berries < cost) return `Need ${cost} berries to build. Pick a free Tactic or Action first.`;
    return 'No spots for this card. Pick another or skip for free.';
  }
  if (s.day === 1 && s.pathCard && s.selectedCardUid === s.pathCard.uid) {
    return 'Extend a path (bonus, doesn’t use a play), then play 2 cards from your hand.';
  }
  if (s.day === 1 && s.playsLeft > 0) {
    return 'Buildings cost berries and last forever. Tactics and Actions are free.';
  }
  if (s.day === 1) return 'Ring the bell when ready, or spend berries for +1 play.';
  if (s.wavePlan.bossKind === 'stoat_boss') return 'The Lantern Thief takes the shortest path and puts out Lanterns.';
  if (s.wavePlan.bossKind === 'briarback_boss') return 'The Pale Stag takes the shortest path. Keep the Fire lit to win!';
  if (s.wavePlan.bossKind === 'crow_boss') return 'The Crow Matriarch flies toward the Fire with a flock.';
  if (s.wavePlan.bossKind === 'gale_boss') return 'The Gale Warden sweeps over paths toward the Fire.';
  if (s.wavePlan.bossKind === 'brute_boss') return 'The Rootbound Brute marches slowly down the shortest path.';
  if (s.day === 2 && s.wavePlan.groups.some(g => g.enemyCounts.crow)) {
    return 'Crows fly tonight. Build a Beehive, play Loose Swarm, or save berries.';
  }
  if (s.day === 3 && s.wavePlan.groups.some(g => g.enemyCounts.stoat)) {
    return 'A Stoat hunts your Lanterns tonight. Guard or trap its path.';
  }
  if (s.freeLanternMovesLeft > 0) return 'You can move 1 Lantern for free today. Click a lit Lantern to pick it up.';
  return '';
}

function modeNote(s: Snapshot) {
  if (s.pendingActionFrom) return 'Pick a lit empty tile to place your shifted Tower.';
  if (s.armingLantern) return 'Click a lit Lantern to arm it as a trap for tonight.';
  if (s.movingLanternFrom) return 'Pick a new spot within reach of the Fire or another lit Lantern.';
  if (s.towerMode === 'move') return s.movingTowerFrom ? 'Pick a lit spot for this tower.' : 'Click the tower you want to move.';
  if (s.towerMode === 'priority') return 'Click an Acorn Tower to make it shoot Crows first tonight.';
  if (s.redrawingPath) return 'Pick a new spot for the path tip.';
  if (s.selectedPathIndex !== null) return 'Adding to Path ' + (s.selectedPathIndex + 1);
  return '';
}

function PathControls({ snap: s, onSelectPath }: GameHudProps) {
  const selected = s.selectedPathIndex;
  const redraw = s.redrawingPath;
  return (
    <div className="hud-route">
      <span>Path</span>
      {s.pathheads.map((head, i) => (
        <button key={head.id} aria-label={'Path ' + (i + 1)} aria-pressed={selected === i}
          disabled={redraw && !s.redrawPathIndices.includes(i)}
          title={(head.active ? 'Active tonight' : 'Opens Day ' + head.activatesOnDay) + ' · ' + head.tiles.length + ' tiles'}
          onClick={() => onSelectPath(selected === i ? null : i, redraw)}>{i + 1}</button>
      ))}
      <button className="hud-redraw" title="Move a path tip instead of making the path longer"
        aria-pressed={redraw} disabled={!redraw && !s.redrawPathIndices.length}
        onClick={() => onSelectPath(selected !== null && s.redrawPathIndices.includes(selected) ? selected : null, !redraw)}>
        Redraw
      </button>
    </div>
  );
}

export function PlanningDock(props: GameHudProps) {
  const {
    snap: s, onSelectCard, onTrade, onSkip, onPocket, onBuyTile,
    onBuyExtraPlay, onToggleArmLantern, onTowerMode, onRingBell, onUndo,
  } = props;
  const [dismissed, setDismissed] = useState('');
  const [tip, setTip] = useState('');
  const card = s.activeCard;
  const pathCard = s.pathCard;
  const saved = s.pocketCard;
  const isPathSelected = Boolean(pathCard && card && pathCard.uid === card.uid);
  const free = s.activeCardUnplaceable;
  const mode = modeNote(s);
  const manipulating = Boolean(s.towerMode || s.movingLanternFrom || s.armingLantern || s.pendingActionFrom);
  const tutorial = teaching(s);
  const info = s.hoverInfo;
  const hover = info?.hints.join(' · ') || info?.reason;
  const network = props.networkVisible
    ? s.loopBeneficiaries + (s.loopBeneficiaries === 1 ? ' building boosted' : ' buildings boosted') + ' · Loop bonus counts once per building.'
    : '';
  const detail = tip || props.enemyInfo || hover || network || mode;
  const note = detail || (dismissed !== tutorial ? tutorial : '');
  const danger = Boolean(!tip && !props.enemyInfo && info?.reason && !info.valid && !info.hints.length);
  const draw = s.buyCard ? 'Draw ' + s.buyCard.name + ' into your hand.' : 'No playable cards left in your deck.';
  const alreadyTraded = !free && !s.canTrade && s.berries >= s.skipCost && Boolean(s.tradeCard);
  const trade = free ? 'Skip this unplayable card for free.' :
    alreadyTraded ? 'Already traded today.' :
    s.tradeCard ? 'Trade for ' + s.tradeCard.name + ' from your deck (once per day).' : 'No trade available.';
  const pocket = saved
    ? (card && !isPathSelected ? 'Swap with ' : 'Take ') + saved.name + ' (free).'
    : `Save the selected hand card for tomorrow (${s.pocketCost} ${s.pocketCost === 1 ? 'berry' : 'berries'}).`;
  const explain = (text: string) => ({
    title: text,
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setTip(text); },
    onPointerLeave: () => setTip(''),
    onFocus: (e: React.FocusEvent) => { if (e.currentTarget.matches(':focus-visible')) setTip(text); },
    onBlur: () => setTip(''),
    onClickCapture: () => setTip(''),
  });

  const armedChips = [
    ...s.tonightEffects.map(formatArmedChip),
    ...(s.armedLanterns.length > 0 ? [{
      label: `${s.armedLanterns.length === 1 ? 'Trap' : 'Traps'} ×${s.armedLanterns.length}`,
      color: '#C95A3A',
      title: 'Armed Lantern traps burst, stun, and pay berries when triggered tonight.',
    }] : []),
  ];

  const selectedBadges = card ? getCardBadges(card) : null;
  const showArmTrap = s.armLanternsLeft > 0 || s.armingLantern;

  return (
    <div className="hud-bottom-zone is-planning">
      <div className="hud-hint-row" aria-live="polite">
        {armedChips.length > 0 && (
          <div className="hud-armed-strip parchment-ribbon" aria-label="Armed for tonight">
            <span className="hud-armed-label">Tonight</span>
            {armedChips.map((chip, idx) => (
              <span
                key={`${chip.label}-${idx}`}
                className="hud-armed-chip"
                style={{ '--armed-color': chip.color } as React.CSSProperties}
                title={chip.title}
              >
                <span className="hud-armed-dot" aria-hidden="true" />
                {chip.label}
              </span>
            ))}
          </div>
        )}
        {note && <div className={'hud-hint-pill parchment-ribbon' + (danger ? ' is-invalid' : '')}>
          <span>{note}</span>
          {mode ? <button className="hud-hint-cancel" onClick={props.onCancelLanternMove}>Cancel</button> :
            !detail && <button className="hud-hint-cancel" aria-label="Dismiss hint" onClick={() => setDismissed(tutorial)}>×</button>}
        </div>}
      </div>

      <div className="hud-day-dock hud-day-dock--hand">
        {pathCard && (
          <div className="hud-path-slot">
            <span className="hud-next-label">Daily path</span>
            <button
              className={'ui-tile-card hud-hand-card hud-path-card is-path' + (isPathSelected ? ' is-selected' : '')}
              onClick={() => onSelectCard(pathCard.uid)}
              aria-pressed={isPathSelected}
              title={pathCard.shortDesc}
            >
              <CardCostPill family="path" cost={0} floating />
              <CardPicture card={pathCard} size={50} />
              <span className="hud-hand-name">{pathCard.name}</span>
            </button>
          </div>
        )}

        <div
          className={
            'ui-tile-card hud-active-card hud-selected-panel' +
            (card?.specialId ? ' is-special' : '') +
            (selectedBadges ? ` is-${selectedBadges.family}` : '')
          }
        >
          {card && selectedBadges ? (
            <>
              <CardPicture card={card} size={74} />
              <div className="hud-active-copy">
                <div className="hud-selected-head">
                  <span className="ui-card-name-ribbon hud-card-title">{card.name}</span>
                  <CardCostPill family={selectedBadges.family} cost={selectedBadges.cost} />
                </div>
                <CardMetaBadges
                  family={selectedBadges.family}
                  duration={selectedBadges.duration}
                  targetTag={selectedBadges.targetTag}
                  rare={card.rarity === 'rare'}
                />
                <span className="hud-card-desc">{activeRule(s, card)}</span>
                {card.kind === 'path' && !manipulating && <PathControls {...props} />}
              </div>
            </>
          ) : (
            <div className="hud-active-copy">
              <strong>Ready for night</strong>
              <span className="hud-card-desc">
                {s.playsLeft === 0 ? 'Spend berries for +1 play or ring the bell.' : 'Pick a card or ring the bell.'}
              </span>
            </div>
          )}
        </div>

        <div className="hud-hand-strip" aria-label="Hand">
          <div className="hud-hand-header">
            <span className="hud-next-label">Hand</span>
            <span className={'hud-plays-badge' + (s.playsLeft === 0 ? ' is-empty' : '')}>
              {s.playsLeft} / {s.playsMax} {s.playsMax === 1 ? 'play' : 'plays'}
            </span>
          </div>
          <div className="hud-hand-list">
            {s.handCards.map(c => {
              const selected = card?.uid === c.uid;
              const family = getCardFamily(c.kind);
              const cost = getCardBerryCost(c);
              const cantAfford = cost > 0 && s.berries < cost;
              const echoLocked = isEchoUnavailable(s, c);
              const spent = s.playsLeft <= 0 && !selected;
              const costTitle = family === 'path' ? 'Bonus (free, no play used)' : cost === 0 ? 'Free' : `${cost} ${cost === 1 ? 'berry' : 'berries'}`;
              const cardTitle = echoLocked
                ? `${c.name} — Play a Tactic first to echo it.`
                : `${c.name} (${costTitle}) — ${c.shortDesc}`;
              return (
                <button
                  key={c.uid}
                  className={
                    `ui-tile-card hud-hand-card is-${family}` +
                    (selected ? ' is-selected' : '') +
                    (c.specialId ? ' is-special' : '') +
                    (cantAfford ? ' is-unaffordable' : '') +
                    (echoLocked ? ' is-unplayable' : '') +
                    (spent ? ' is-spent' : '')
                  }
                  aria-pressed={selected}
                  onClick={() => onSelectCard(c.uid)}
                  title={cardTitle}
                >
                  <CardCostPill family={family} cost={cost} floating />
                  <CardPicture card={c} size={46} />
                  <span className="hud-hand-name">{c.name}</span>
                </button>
              );
            })}
            {saved && (
              <button
                className={`ui-tile-card hud-hand-card hud-saved-card is-${getCardFamily(saved.kind)}`}
                disabled={manipulating}
                onClick={onPocket}
                {...explain(pocket + ' (P)')}
              >
                <span className="hud-saved-tag">Saved</span>
                <CardPicture card={saved} size={44} />
                <span className="hud-hand-name">{saved.name}</span>
              </button>
            )}
          </div>
        </div>

        <div className="hud-dock-actions parchment-panel">
          <div className="hud-action-stack">
            <div className="hud-action-subrow">
              <button
                className="storybook-btn hud-btn-buy"
                disabled={manipulating || s.handCards.length === 0 || s.playsLeft >= s.handCards.length || s.berries < s.extraPlayCost}
                onClick={onBuyExtraPlay}
                {...explain(s.playsLeft >= s.handCards.length ? 'You already have enough plays for every card in hand' : 'Buy 1 extra card play today (E)')}
              >
                <span>+1 play <Cost amount={s.extraPlayCost} /></span>
              </button>
              <button
                className={'storybook-btn hud-btn-pocket' + (saved ? ' has-card' : '')}
                disabled={manipulating || (!saved && (!card || isPathSelected || s.berries < s.pocketCost))}
                onClick={onPocket}
                {...explain(pocket + ' (P)')}
              >
                {saved ? (card && !isPathSelected ? 'Swap' : 'Take') : <>Save <Cost amount={s.pocketCost} /></>}
              </button>
              <button
                className="storybook-btn hud-btn-skip"
                disabled={manipulating || !card || (!free && (!s.canTrade || s.berries < s.skipCost))}
                onClick={free ? onSkip : onTrade}
                {...explain(trade + (free ? ' (S)' : ' (T)'))}
              >
                {free ? 'Skip' : <>Trade <Cost amount={s.skipCost} /></>}
              </button>
              <button
                className="storybook-btn hud-btn-buy"
                disabled={manipulating || !s.canBuyCard || s.berries < s.buyTileCost}
                onClick={onBuyTile}
                {...explain(draw + ' (B)')}
              >
                <span>Draw <Cost amount={s.buyTileCost} /></span>
              </button>
            </div>
            <div className="hud-tools">
              <button className="hud-undo" onClick={onUndo} disabled={!props.canUndo} {...explain('Undo your last move (Z)')}>↶ Undo</button>
              {showArmTrap && (
                <button
                  className="hud-arm-trap-btn"
                  aria-pressed={s.armingLantern}
                  onClick={onToggleArmLantern}
                  {...explain('Arm 1 lit Lantern to explode as a trap tonight')}
                >
                  Arm trap ({s.armLanternsLeft})
                </button>
              )}
              {s.hasTowers && <>
                <button aria-pressed={s.towerMode === 'move'} disabled={s.towerMode !== 'move' && !s.canMoveTower}
                  onClick={() => onTowerMode(s.towerMode === 'move' ? null : 'move')} {...explain('Move a tower once per day.')}>
                  Move <Cost amount={s.towerMoveCost} />
                </button>
                {s.wavePlan.groups.some(g => g.enemyCounts.crow) &&
                  <button aria-pressed={s.towerMode === 'priority' || Boolean(s.priorityTower)}
                    onClick={() => onTowerMode(s.towerMode === 'priority' ? null : 'priority')}
                    {...explain('Pick one Acorn Tower to shoot Crows first tonight.')}>Crows first</button>}
              </>}
              <span className="hud-key-tip">E +1 Play · P Save · T Trade · Z Undo · Space Bell</span>
            </div>
          </div>
          <button
            className={'storybook-btn storybook-btn--bell hud-btn-bell' + (s.playsLeft === 0 ? ' is-ready' : '')}
            disabled={manipulating}
            onClick={onRingBell}
            title={s.playsLeft > 0 ? 'End day and start the night (unplayed cards are discarded)' : 'Start the night (Space)'}
          >
            <BellIcon size={23} /><span>Ring bell</span>
            {s.playsLeft > 0 && <small>{s.playsLeft} left</small>}
          </button>
        </div>
      </div>
    </div>
  );
}
