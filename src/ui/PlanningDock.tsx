import React, { useState } from 'react';
import { RUN_TONIGHT_EFFECT_SPECS, getCardBerryCost } from '../game/rules';
import type { Card, Snapshot } from '../game/runTypes';
import type { GameHudProps } from './GameHud';
import { BellIcon, BerryIcon, TileCardArt } from './icons';

function Cost({ amount }: { amount: number }) {
  return <span className="hud-cost"><BerryIcon size={15} />{amount}<span className="sr-only"> berries</span></span>;
}

function CardCostPill({ card }: { card: Card }) {
  const cost = getCardBerryCost(card);
  if (cost === 0) return <span className="hud-card-cost-pill is-free">Free</span>;
  return (
    <span className="hud-card-cost-pill is-paid">
      <BerryIcon size={11} />{cost}
    </span>
  );
}

function CardPicture({ card, size }: { card: Card; size: number }) {
  return <span className={'ui-card-art-window hud-art-' + card.kind}>
    <TileCardArt tileId={card.tileId} specialId={card.specialId} size={size} />
  </span>;
}

function cardTypeLabel(card: Card) {
  if (card.kind === 'path') return 'Path · Free · 0 plays';
  if (card.kind === 'tactic' && card.tacticId) {
    const spec = RUN_TONIGHT_EFFECT_SPECS[card.tacticId];
    return `Tactic · ${spec.badge} · Free`;
  }
  const cost = getCardBerryCost(card);
  return `Building · Forever · ${cost} ${cost === 1 ? 'berry' : 'berries'}`;
}

function activeRule(s: Snapshot, card: Card) {
  if (s.redrawingPath) return 'Use this tile to move a path tip. Its trap moves with it.';
  if (card.kind === 'path') return card.specialId ? card.shortDesc : 'Extend a path for free. Cross a straight creek to build a Bridge.';
  if (card.kind === 'patch' && s.day === s.maxDays) return 'Draws Crows away from the Fire, or helps a nearby Beehive sting twice.';
  return card.shortDesc;
}

function teaching(s: Snapshot) {
  if (s.activeCardUnplaceable && s.activeCard) {
    const cost = getCardBerryCost(s.activeCard);
    if (cost > 0 && s.berries < cost) return `Need ${cost} berries to build. Pick a free Tactic or earn berries first.`;
    return 'No spots for this card. Pick another or skip for free.';
  }
  if (s.day === 1 && s.pathCard && s.selectedCardUid === s.pathCard.uid) {
    return 'Extend the path for free (0 plays), then play 2 cards from your hand.';
  }
  if (s.day === 1 && s.playsLeft > 0) {
    return 'Buildings cost berries and last forever. Tactics are free and last tonight.';
  }
  if (s.day === 1) return 'Ring the bell when ready, or spend berries for +1 play.';
  if (s.wavePlan.bossKind === 'stoat_boss') return 'The Lantern Thief takes the shortest path and puts out Lanterns.';
  if (s.wavePlan.bossKind === 'briarback_boss') return 'The Pale Stag takes the shortest path. Keep the Fire lit to win!';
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
  const manipulating = Boolean(s.towerMode || s.movingLanternFrom || s.armingLantern);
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
  const pocket = saved ? (card && !isPathSelected ? 'Swap with ' : 'Add ') + saved.name + ' (free).' : 'Save the selected hand card for tomorrow.';
  const explain = (text: string) => ({
    title: text,
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setTip(text); },
    onPointerLeave: () => setTip(''),
    onFocus: (e: React.FocusEvent) => { if (e.currentTarget.matches(':focus-visible')) setTip(text); },
    onBlur: () => setTip(''),
    onClickCapture: () => setTip(''),
  });

  const armedItems = [
    ...s.tonightEffects.map(e => e.name),
    ...(s.armedLanterns.length > 0 ? [`${s.armedLanterns.length} lantern ${s.armedLanterns.length === 1 ? 'trap' : 'traps'}`] : []),
  ];

  return (
    <div className="hud-bottom-zone is-planning">
      <div className="hud-hint-row" aria-live="polite">
        {armedItems.length > 0 && (
          <div className="hud-armed-strip parchment-ribbon" aria-label="Armed for tonight">
            <strong>Tonight:</strong> {armedItems.join(' · ')}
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
            <span className="hud-next-label">Path · Free</span>
            <button
              className={'ui-tile-card hud-hand-card hud-path-card' + (isPathSelected ? ' is-selected' : '')}
              onClick={() => onSelectCard(pathCard.uid)}
              aria-pressed={isPathSelected}
              title={pathCard.shortDesc}
            >
              <CardCostPill card={pathCard} />
              <CardPicture card={pathCard} size={50} />
              <span className="hud-hand-name">{pathCard.name}</span>
            </button>
          </div>
        )}

        <div className={'ui-tile-card hud-active-card hud-selected-panel' + (card?.specialId ? ' is-special' : '') + (card?.kind === 'tactic' ? ' is-tactic' : '')}>
          {card ? (
            <>
              <CardPicture card={card} size={74} />
              <div className="hud-active-copy">
                <div className="hud-selected-head">
                  <span className="ui-card-name-ribbon hud-card-title">{card.name}</span>
                </div>
                <span className={'hud-card-kind-tag' + (card.kind === 'tactic' ? ' is-tactic' : '')}>
                  {cardTypeLabel(card)}
                </span>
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
              const cost = getCardBerryCost(c);
              const cantAfford = cost > 0 && s.berries < cost;
              const disabled = s.playsLeft <= 0 && !selected;
              return (
                <button
                  key={c.uid}
                  className={
                    'ui-tile-card hud-hand-card' +
                    (selected ? ' is-selected' : '') +
                    (c.specialId ? ' is-special' : '') +
                    (c.kind === 'tactic' ? ' is-tactic' : '') +
                    (cantAfford ? ' is-unaffordable' : '') +
                    (disabled ? ' is-spent' : '')
                  }
                  aria-pressed={selected}
                  onClick={() => onSelectCard(c.uid)}
                  title={`${c.name} (${cost === 0 ? 'Free' : `${cost} berries`}) — ${c.shortDesc}`}
                >
                  <CardCostPill card={c} />
                  <CardPicture card={c} size={46} />
                  <span className="hud-hand-name">{c.name}</span>
                </button>
              );
            })}
            {saved && (
              <button
                className="ui-tile-card hud-hand-card hud-saved-card"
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
              {s.runRule === 'last_light' && s.armLanternsLeft > 0 && (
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
              <span className="hud-key-tip">E +1 Play · P Save · T Trade · Space Bell</span>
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
