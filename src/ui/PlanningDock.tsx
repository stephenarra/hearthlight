import React, { useState } from 'react';
import type { Card, Snapshot } from '../game/runTypes';
import type { GameHudProps } from './GameHud';
import { BellIcon, BerryIcon, TileCardArt } from './icons';

function Cost({ amount }: { amount: number }) {
  return <span className="hud-cost"><BerryIcon size={15} />{amount}<span className="sr-only"> berries</span></span>;
}

function CardPicture({ card, size }: { card: Card; size: number }) {
  return <span className={'ui-card-art-window hud-art-' + card.kind}>
    <TileCardArt tileId={card.tileId} specialId={card.specialId} size={size} />
  </span>;
}

function activeRule(s: Snapshot, card: Card) {
  if (s.redrawingPath) return 'Use this tile to move a path tip. Its trap moves with it.';
  if (card.kind === 'path') return card.specialId ? card.shortDesc : 'Extend a path into light or unlit ground. Cross a straight creek to build a Bridge.';
  if (card.kind === 'patch' && s.day === s.maxDays) return 'Draws Crows away from the Fire, or helps a nearby Beehive sting twice.';
  return card.shortDesc;
}

function teaching(s: Snapshot) {
  if (s.activeCardUnplaceable) return 'No spots for this tile. Skip for free.';
  if (s.day === 1 && s.activeCard?.kind === 'path') return 'Raiders start at the path tip. Make them walk past your towers.';
  if (s.day === 1 && s.activeCard?.kind === 'lantern') return 'Link to the Fire or a lit Lantern to light new ground.';
  if (s.day === 1 && s.activeCard) return 'Place on lit ground for free. Spend berries to save, trade, or draw.';
  if (s.day === 1) return 'Ring the bell when ready. Your towers fight on their own.';
  if (s.wavePlan.bossKind === 'stoat_boss') return 'The Lantern Thief takes the shortest path and puts out Lanterns.';
  if (s.wavePlan.bossKind === 'briarback_boss') return 'The Pale Stag takes the shortest path. Keep the Fire lit to win!';
  const has = (kind: 'crow' | 'stoat') => s.wavePlan.groups.some(group => group.enemyCounts[kind]);
  if (s.day <= 4 && has('stoat')) return 'Stoats stop to put out Lanterns. Guard the path near each one.';
  if (s.day <= 3 && has('crow')) return 'Crows fly over paths to raid Berry Patches. Beehives target them first.';
  if (s.day === 2 && s.activeCard?.kind === 'path') return 'Extend a path so towers get more shots, or use Redraw to move its tip.';
  if (s.day === 2 && s.activeCard?.kind === 'lantern') return 'Close a loop of light links around towers or Patches to boost them.';
  if (s.freeLanternMovesLeft > 0) return 'You can move 1 Lantern for free today. Click a lit Lantern to pick it up.';
  return '';
}

function modeNote(s: Snapshot) {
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
  const { snap: s, onTrade, onSkip, onPocket, onBuyTile, onTowerMode, onRingBell, onUndo } = props;
  const [dismissed, setDismissed] = useState('');
  const [tip, setTip] = useState('');
  const [peek, setPeek] = useState<string | null>(null);
  const card = s.activeCard;
  const saved = s.pocketCard;
  const preview = s.upcomingCards.find(c => c.uid === peek);
  const free = s.activeCardUnplaceable;
  const mode = modeNote(s);
  const manipulating = Boolean(s.towerMode || s.movingLanternFrom);
  const tutorial = teaching(s);
  const info = s.hoverInfo;
  const hover = info?.hints.join(' · ') || info?.reason;
  const network = props.networkVisible
    ? s.loopBeneficiaries + (s.loopBeneficiaries === 1 ? ' building boosted' : ' buildings boosted') + ' · Loop bonus counts once per building.'
    : '';
  const detail = tip || props.enemyInfo || hover || (preview && preview.name + ' · ' + preview.shortDesc) || network || mode;
  const note = detail || (dismissed !== tutorial ? tutorial : '');
  const danger = Boolean(!tip && !props.enemyInfo && info?.reason && !info.valid && !info.hints.length);
  const draw = s.buyCard ? 'Add ' + s.buyCard.name + ' to the end of your hand. Its spot may fill up before you play it.' : 'No playable tiles left in your deck.';
  const alreadyTraded = !free && !s.canTrade && s.berries >= s.skipCost && Boolean(s.tradeCard);
  const trade = free ? 'No spots for this tile. Skip it for free.' :
    alreadyTraded ? 'Already traded today.' :
    s.tradeCard ? 'Trade for ' + s.tradeCard.name + ' from your deck (once per day).' : 'No trade available.';
  const pocket = saved ? (card ? 'Swap with ' : 'Play ') + saved.name + ' (free).' : 'Save this tile for later or tomorrow.';
  const explain = (text: string) => ({
    title: text,
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setTip(text); },
    onPointerLeave: () => setTip(''),
    onFocus: (e: React.FocusEvent) => { if (e.currentTarget.matches(':focus-visible')) setTip(text); },
    onBlur: () => setTip(''),
    onClickCapture: () => { setTip(''); setPeek(null); },
  });

  return (
    <div className="hud-bottom-zone is-planning">
      <div className="hud-hint-row" aria-live="polite">
        {note && <div className={'hud-hint-pill parchment-ribbon' + (danger ? ' is-invalid' : '')}>
          <span>{note}</span>
          {mode ? <button className="hud-hint-cancel" onClick={props.onCancelLanternMove}>Cancel</button> :
            (!detail || preview) && <button className="hud-hint-cancel" aria-label="Dismiss hint" onClick={() => {
              if (preview) setPeek(null);
              else setDismissed(tutorial);
            }}>×</button>}
        </div>}
      </div>
      <div className="hud-day-dock">
        {card ? (
          <div className={'ui-tile-card hud-active-card' + (card.specialId ? ' is-special' : '')}>
            <CardPicture card={card} size={96} />
            <div className="hud-active-copy">
              <span className="ui-card-name-ribbon hud-card-title">{card.name}</span>
              <span className="hud-card-desc">{activeRule(s, card)}</span>
              {card.kind === 'path' && !manipulating && <PathControls {...props} />}
            </div>
          </div>
        ) : (
          <div className="parchment-ribbon hud-active-empty">
            <strong>Hand complete</strong>
            <span>{saved ? saved.name + ' stays saved overnight.' : 'Draw another tile or ring the bell.'}</span>
          </div>
        )}

        {saved && (
          <div className="hud-upcoming-strip hud-saved-strip" aria-label="Saved tile">
            <span className="hud-next-label">Saved</span>
            <div className="hud-upcoming-list">
              <button className="ui-tile-card hud-next-peek" disabled={manipulating} onClick={onPocket}
                aria-label={(card ? 'Swap with ' : 'Play ') + saved.name + ' · ' + saved.shortDesc}
                {...explain(pocket + ' (P)')}>
                <CardPicture card={saved} size={58} />
                <span className="hud-next-name">{saved.name}</span>
              </button>
            </div>
          </div>
        )}

        {!!s.upcomingCards.length && (
          <div className="hud-upcoming-strip" aria-label="Upcoming tiles">
            <span className="hud-next-label">Next in hand</span>
            <div className="hud-upcoming-list">
              {s.upcomingCards.map(c => (
                <button key={c.uid} className="ui-tile-card hud-next-peek" aria-pressed={preview?.uid === c.uid}
                  aria-label={c.name + ' · ' + c.shortDesc} title={c.name + ' · ' + c.shortDesc}
                  onClick={() => setPeek(preview?.uid === c.uid ? null : c.uid)}>
                  <CardPicture card={c} size={58} />
                  <span className="hud-next-name">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="hud-dock-actions parchment-panel">
          <div className="hud-action-stack">
            <div className="hud-action-subrow">
              <button className={'storybook-btn hud-btn-pocket' + (saved ? ' has-card' : '')} disabled={manipulating || (!saved && (!card || s.berries < s.pocketCost))}
                onClick={onPocket} {...explain(pocket + ' (P)')}>
                {saved ? (card ? 'Swap' : 'Play saved') : <>Save <Cost amount={s.pocketCost} /></>}
              </button>
              <button className="storybook-btn hud-btn-skip" disabled={manipulating || !card || (!free && (!s.canTrade || s.berries < s.skipCost))}
                onClick={free ? onSkip : onTrade} {...explain(trade + (free ? ' (S)' : ' (T)'))}>
                {free ? 'Skip free' : <>Trade <Cost amount={s.skipCost} /></>}
              </button>
              <button className="storybook-btn hud-btn-buy" disabled={manipulating || !s.canBuyCard || s.berries < s.buyTileCost}
                onClick={onBuyTile} {...explain(draw + ' (B)')}>
                <span>Draw tile <Cost amount={s.buyTileCost} /></span>
                {s.buyCard && <small>{s.buyCard.name}</small>}
              </button>
            </div>
            <div className="hud-tools">
              <button className="hud-undo" onClick={onUndo} disabled={!props.canUndo} {...explain('Undo your last move (Z)')}>↶ Undo</button>
              {s.hasTowers && <>
                <button aria-pressed={s.towerMode === 'move'} disabled={s.towerMode !== 'move' && !s.canMoveTower}
                  onClick={() => onTowerMode(s.towerMode === 'move' ? null : 'move')} {...explain('Move a tower once per day.')}>
                  Move tower <Cost amount={s.towerMoveCost} />
                </button>
                {s.wavePlan.groups.some(g => g.enemyCounts.crow) &&
                  <button aria-pressed={s.towerMode === 'priority' || Boolean(s.priorityTower)}
                    onClick={() => onTowerMode(s.towerMode === 'priority' ? null : 'priority')}
                    {...explain('Pick one Acorn Tower to shoot Crows first tonight.')}>Crows first</button>}
              </>}
              {!s.hasTowers && <span className="hud-tap-tip">Tap to preview. Tap again to place.</span>}
              {!s.hasTowers && <span className="hud-key-tip">P Save · T Trade · B Draw</span>}
            </div>
          </div>
          <button className={'storybook-btn storybook-btn--bell hud-btn-bell' + (!card ? ' is-ready' : '')}
            disabled={!!card || manipulating} onClick={onRingBell} title={card ? 'Play or save your tiles first' : 'Start the night (Space)'}>
            <BellIcon size={23} /><span>Ring bell</span>
            {card && <small>{s.queueRemaining} left</small>}
          </button>
        </div>
      </div>
    </div>
  );
}
