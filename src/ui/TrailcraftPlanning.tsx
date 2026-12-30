import React, { useState } from 'react';
import type { TrailCard, TrailSnapshot } from '../game/trailTypes';
import type { TrailcraftHudProps } from './TrailcraftHud';
import { BellIcon, BerryIcon, TileCardArt } from './icons';

function Cost({ amount }: { amount: number }) {
  return <span className="tc-cost"><BerryIcon size={15} />{amount}<span className="sr-only"> berries</span></span>;
}

function CardPicture({ card, size }: { card: TrailCard; size: number }) {
  return <span className={'hl-card-art-window tc-art-' + card.kind}>
    <TileCardArt tileId={card.tileId} specialId={card.specialId} size={size} />
  </span>;
}

function activeRule(s: TrailSnapshot, card: TrailCard) {
  if (s.redrawingTrail) return 'Use this tile to move a trail tip. Its trap moves with it.';
  if (card.kind === 'trail') return card.specialId ? card.shortDesc : 'Extend a trail into light or unlit ground. Cross a straight creek to build a Bridge.';
  if (card.kind === 'patch' && s.day === s.maxDays) return 'Draws Crows away from the Hearth, or helps a nearby Beehive sting twice.';
  return card.shortDesc;
}

function teaching(s: TrailSnapshot) {
  if (s.activeCardUnplaceable) return 'No spots for this tile. Skip for free.';
  if (s.day === 1 && s.activeCard?.kind === 'trail') return 'Raiders start at the trail tip. Make them walk past your towers.';
  if (s.day === 1 && s.activeCard?.kind === 'lantern') return 'Link to the Hearth or a lit Lantern to light new ground.';
  if (s.day === 1 && s.activeCard) return 'Place on lit ground for free. Spend berries to save, trade, or draw.';
  if (s.day === 1) return 'Ring the bell when ready. Your towers fight on their own.';
  if (s.wavePlan.bossKind === 'stoat_boss') return 'The Lantern Thief takes the shortest trail and puts out Lanterns.';
  if (s.wavePlan.bossKind === 'briarback_boss') return 'The Pale Stag takes the shortest trail. Keep the Hearth lit to win!';
  const has = (kind: 'crow' | 'stoat') => s.wavePlan.groups.some(group => group.enemyCounts[kind]);
  if (s.day <= 4 && has('stoat')) return 'Stoats stop to put out Lanterns. Guard the trail near each one.';
  if (s.day <= 3 && has('crow')) return 'Crows fly over trails to raid Berry Patches. Beehives target them first.';
  if (s.day === 2 && s.activeCard?.kind === 'trail') return 'Extend a trail so towers get more shots, or use Redraw to move its tip.';
  if (s.day === 2 && s.activeCard?.kind === 'lantern') return 'Close a loop of light links around towers or Patches to boost them.';
  if (s.freeLanternMovesLeft > 0) return 'You can move 1 Lantern for free today. Click a lit Lantern to pick it up.';
  return '';
}

function modeNote(s: TrailSnapshot) {
  if (s.movingLanternFrom) return 'Pick a new spot within reach of the Hearth or another lit Lantern.';
  if (s.towerMode === 'move') return s.movingTowerFrom ? 'Pick a lit spot for this tower.' : 'Click the tower you want to move.';
  if (s.towerMode === 'priority') return 'Click an Acorn Tower to make it shoot Crows first tonight.';
  if (s.redrawingTrail) return 'Pick a new spot for the trail tip.';
  if (s.selectedTrailIndex !== null) return 'Adding to Trail ' + (s.selectedTrailIndex + 1);
  return '';
}

function TrailControls({ snap: s, onSelectTrail }: TrailcraftHudProps) {
  const selected = s.selectedTrailIndex;
  const redraw = s.redrawingTrail;
  return (
    <div className="tc-route">
      <span>Trail</span>
      {s.trailheads.map((head, i) => (
        <button key={head.id} aria-label={'Trail ' + (i + 1)} aria-pressed={selected === i}
          disabled={redraw && !s.redrawTrailIndices.includes(i)}
          title={(head.active ? 'Active tonight' : 'Opens Day ' + head.activatesOnDay) + ' · ' + head.tiles.length + ' tiles'}
          onClick={() => onSelectTrail(selected === i ? null : i, redraw)}>{i + 1}</button>
      ))}
      <button className="tc-redraw" title="Move a trail tip instead of making the trail longer"
        aria-pressed={redraw} disabled={!redraw && !s.redrawTrailIndices.length}
        onClick={() => onSelectTrail(selected !== null && s.redrawTrailIndices.includes(selected) ? selected : null, !redraw)}>
        Redraw
      </button>
    </div>
  );
}

export function PlanningDock(props: TrailcraftHudProps) {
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
    <div className="tc-bottom-zone is-planning">
      <div className="tc-hint-row" aria-live="polite">
        {note && <div className={'tc-hint-pill parchment-ribbon' + (danger ? ' is-invalid' : '')}>
          <span>{note}</span>
          {mode ? <button className="tc-hint-cancel" onClick={props.onCancelLanternMove}>Cancel</button> :
            (!detail || preview) && <button className="tc-hint-cancel" aria-label="Dismiss hint" onClick={() => {
              if (preview) setPeek(null);
              else setDismissed(tutorial);
            }}>×</button>}
        </div>}
      </div>
      <div className="tc-day-dock">
        {card ? (
          <div className={'hl-tile-card tc-active-card' + (card.specialId ? ' is-special' : '')}>
            <CardPicture card={card} size={96} />
            <div className="tc-active-copy">
              <span className="hl-card-name-ribbon tc-card-title">{card.name}</span>
              <span className="tc-card-desc">{activeRule(s, card)}</span>
              {card.kind === 'trail' && !manipulating && <TrailControls {...props} />}
            </div>
          </div>
        ) : (
          <div className="parchment-ribbon tc-active-empty">
            <strong>Hand complete</strong>
            <span>{saved ? saved.name + ' stays saved overnight.' : 'Draw another tile or ring the bell.'}</span>
          </div>
        )}

        {!!s.upcomingCards.length && (
          <div className="tc-upcoming-strip" aria-label="Upcoming tiles">
            <span className="tc-next-label">Next in hand</span>
            <div className="tc-upcoming-list">
              {s.upcomingCards.map(c => (
                <button key={c.uid} className="hl-tile-card tc-next-peek" aria-pressed={preview?.uid === c.uid}
                  aria-label={c.name + ' · ' + c.shortDesc} title={c.name + ' · ' + c.shortDesc}
                  onClick={() => setPeek(preview?.uid === c.uid ? null : c.uid)}>
                  <CardPicture card={c} size={58} />
                  <span className="tc-next-name">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="tc-dock-actions parchment-panel">
          <div className="tc-action-stack">
            <div className="tc-action-subrow">
              <button className="storybook-btn tc-btn-pocket" disabled={manipulating || (!saved && (!card || s.berries < s.pocketCost))}
                onClick={onPocket} {...explain(pocket + ' (P)')}>
                {saved ? <><CardPicture card={saved} size={27} />{card ? 'Swap' : 'Play saved'}</> : <>Save <Cost amount={s.pocketCost} /></>}
              </button>
              <button className="storybook-btn tc-btn-skip" disabled={manipulating || !card || (!free && (!s.canTrade || s.berries < s.skipCost))}
                onClick={free ? onSkip : onTrade} {...explain(trade + (free ? ' (S)' : ' (T)'))}>
                {free ? 'Skip free' : <>Trade <Cost amount={s.skipCost} /></>}
              </button>
              <button className="storybook-btn tc-btn-buy" disabled={manipulating || !s.canBuyCard || s.berries < s.buyTileCost}
                onClick={onBuyTile} {...explain(draw + ' (B)')}>
                <span>Draw tile <Cost amount={s.buyTileCost} /></span>
                {s.buyCard && <small>{s.buyCard.name}</small>}
              </button>
            </div>
            <div className="tc-tools">
              <button className="tc-undo" onClick={onUndo} disabled={!props.canUndo} {...explain('Undo your last move (Z)')}>↶ Undo</button>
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
              {!s.hasTowers && <span className="tc-tap-tip">Tap to preview. Tap again to place.</span>}
              {!s.hasTowers && <span className="tc-key-tip">P Save · T Trade · B Draw</span>}
            </div>
          </div>
          <button className={'storybook-btn storybook-btn--bell tc-btn-bell' + (!card ? ' is-ready' : '')}
            disabled={!!card || manipulating} onClick={onRingBell} title={card ? 'Play or save your tiles first' : 'Start the night (Space)'}>
            <BellIcon size={23} /><span>Ring bell</span>
            {card && <small>{s.queueRemaining} left</small>}
          </button>
        </div>
      </div>
    </div>
  );
}
