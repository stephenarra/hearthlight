import { type CSSProperties, type ReactNode, useState } from 'react';
import {
  BOON_SPECS,
  CHARTER_SPECS,
  ENEMY_SPECS,
  GRID_SIZE,
  MAP_ARCHETYPE_LABELS,
  PACT_SPECS,
  SPECIAL_CARD_PILLAR,
  SPECIAL_CARD_SPECS,
  SPELL_CARD_SPECS,
  SQUAD_SPECS,
  TILE_SPECS,
} from '../game/constants';
import type { EnemyKind, GridPos, HudSnapshot, LandmarkNode, VictoryPath, WavePlan } from '../game/types';
import { getWaveRoutes } from '../game/waves';
import { BoonCardEffects } from './cardCopy';
import { BerryIcon, BoonCardArt, HearthIcon, LandmarkIcon, SpellCardArt, SquadPortrait, TileCardArt } from './icons';
import type { OverlaysProps } from './Overlays';

const enemyNames: Record<EnemyKind, [string, string]> = {
  weasel: ['weasel', 'weasels'],
  stoat: ['stoat', 'stoats'],
  crow: ['crow', 'crows'],
  stoat_boss: [ENEMY_SPECS.stoat_boss.name, ENEMY_SPECS.stoat_boss.name],
  briarback_boss: [ENEMY_SPECS.briarback_boss.name, ENEMY_SPECS.briarback_boss.name],
};

const targetNames = { hearth: 'Hearth', lantern: 'lanterns', berry: 'berry patches' };

export const victoryTitle: Record<VictoryPath, string> = {
  hearthkeeper: 'The Hearth Shines On',
  illumination: 'The Wood Shines Bright',
  harvest: 'The Great Feast',
};

export const victoryResult: Record<VictoryPath, string> = {
  hearthkeeper: 'Hearth defended',
  illumination: 'All landmarks lit',
  harvest: 'Harvest victory',
};

export function runLoadout(snapshot: HudSnapshot) {
  const team = CHARTER_SPECS[snapshot.charterId].name;
  const challenges = snapshot.activePacts.map((id) => PACT_SPECS[id].name).join(', ');
  return `${team} · ${challenges || 'No challenges'}`;
}

function LedgerRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="hl-ledger-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

function BerryAmount({ amount }: { amount: number }) {
  return <span className="hl-run-berry-amount hl-tnum">+{amount}<BerryIcon size={15} /></span>;
}

function landmarkPayout(landmark: LandmarkNode, report: NonNullable<HudSnapshot['dawnReport']>) {
  if (landmark.landmarkId === 'abandoned_watermill' && report.watermillYield > 0) {
    return <BerryAmount amount={report.watermillYield} />;
  }
  if (landmark.landmarkId === 'wild_blackberry_thicket' && report.thicketHealed) {
    return 'Animals fully healed';
  }
  return landmark.isLit ? 'Lit' : 'Unlit';
}

function activeLandmarkEffect(landmark: LandmarkNode) {
  if (landmark.landmarkId === 'abandoned_watermill') return 'Earns berries at dawn.';
  return landmark.description;
}

export function DawnLedger({ snapshot }: { snapshot: HudSnapshot }) {
  const report = snapshot.dawnReport;
  if (!report) return null;
  const patchNotes = [
    report.berryPatchesRaided ? `${report.berryPatchesRaided} raided` : null,
    report.berryPatchesUnlit ? `${report.berryPatchesUnlit} unlit` : null,
  ].filter(Boolean).join(' · ');
  const bonuses = [
    [BOON_SPECS.gilded_feast.name, report.gildedFeastBonus ?? 0],
    [BOON_SPECS.starlit_spire.name, report.starlitSpireBonus ?? 0],
    ['Unhit Hearth', report.cleanDefenseBonus ?? 0],
  ] as const;

  return (
    <details className="hl-run-details">
      <summary>Morning ledger</summary>
      <LedgerRow label="Morning harvest"><BerryAmount amount={report.baseBerryBonus} /></LedgerRow>
      {bonuses.map(([label, amount]) => amount > 0 && (
        <LedgerRow key={label} label={label}><BerryAmount amount={amount} /></LedgerRow>
      ))}
      {report.berryPatchCount > 0 && (
        <LedgerRow label={<>Berry patches ({report.berryPatchCount}){patchNotes && <small>{patchNotes}</small>}</>}>
          <BerryAmount amount={report.berryPatchYield + report.berryPatchBonus} />
        </LedgerRow>
      )}
      {report.irrigatedBerryBonus > 0 && (
        <LedgerRow label="Patches beside water"><BerryAmount amount={report.irrigatedBerryBonus} /></LedgerRow>
      )}
      {snapshot.landmarks.map((landmark) => (
        <LedgerRow key={landmark.landmarkId} label={
          <span className="hl-run-landmark">
            <LandmarkIcon landmarkId={landmark.landmarkId} size={20} />
            <span>{landmark.name}{landmark.isLit && <small>{activeLandmarkEffect(landmark)}</small>}</span>
          </span>
        }>
          {landmarkPayout(landmark, report)}
        </LedgerRow>
      ))}
      {report.recoveredSquads.length > 0 && (
        <LedgerRow label="Recovered at the Hearth">{report.recoveredSquads.join(', ')}</LedgerRow>
      )}
      {snapshot.snuffedLanternCount > 0 && (
        <LedgerRow label="Lantern posts still out">{snapshot.snuffedLanternCount}</LedgerRow>
      )}
    </details>
  );
}

export function TomorrowPreview({ plan, hearthPos }: { plan: WavePlan; hearthPos?: GridPos }) {
  const routes = getWaveRoutes(plan, hearthPos);
  const firstThreat = plan.nightTitle ?? plan.forecastTag;

  return (
    <details className="hl-run-details" open>
      <summary>Tomorrow night{firstThreat ? ` · ${firstThreat}` : ''}</summary>
      {plan.objective && <p>{plan.flavorText}</p>}
      {plan.weather === 'fog' && <p>Fog shrinks lantern light.</p>}
      {routes.length > 0 && (
        <ul className="hl-run-lanes">
          {plan.groups.map((group) => (
            <li key={group.edge}>
              <strong>{group.edge}</strong>
              <span>{routes.filter((route) => route.edge === group.edge).map(
                (route) => `${route.count} ${enemyNames[route.kind][route.count === 1 ? 0 : 1]} → ${targetNames[route.priority]}`,
              ).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

const pillarLabels: Record<'light' | 'defense' | 'harvest', string> = {
  light: 'Light',
  defense: 'Defense',
  harvest: 'Harvest',
};

export function DawnChoices({
  snapshot,
  onPickBoon,
  onPickSpecial,
  onPickDraft,
  onSkipDraft,
}: Pick<OverlaysProps, 'snapshot' | 'onPickBoon' | 'onPickSpecial' | 'onPickDraft' | 'onSkipDraft'>) {
  const draftChoices = snapshot.pendingDraftChoices ?? [];
  return (
    <>
      {snapshot.pendingBoonChoices.length > 0 && (
        <section className="hl-run-choices" aria-labelledby="hl-dawn-charms">
          <h3 id="hl-dawn-charms">Choose a charm</h3>
          <div className="hl-boon-grid">
            {snapshot.pendingBoonChoices.map((boonId) => {
              const spec = BOON_SPECS[boonId];
              return (
                <button key={boonId} type="button" className="hl-boon-card" onClick={() => onPickBoon?.(boonId)}>
                  <div className="hl-card-frame hl-boon-frame" style={{
                    backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${spec.accent} 24%, transparent), transparent 80%)`,
                  }}>
                    <div className="hl-card-art-window hl-boon-art-window" aria-hidden="true">
                      <BoonCardArt boonId={boonId} size={112} />
                    </div>
                    <span className="hl-card-name-ribbon hl-boon-name-ribbon">{spec.name}</span>
                    <div className="hl-card-text-box hl-boon-text-box">
                      <BoonCardEffects boonId={boonId} className="hl-boon-card-desc" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {draftChoices.length > 0 && (
        <section className="hl-run-choices" aria-labelledby="hl-dawn-draft">
          <h3 id="hl-dawn-draft">{snapshot.draftCardNextHand ? 'Choose a card for your next hand' : 'Choose a card for your deck'}</h3>
          <div className="hl-boon-grid">
            {draftChoices.map((option, index) => {
              if (option.kind === 'spell') {
                const spec = SPELL_CARD_SPECS[option.id];
                return (
                  <button
                    key={`spell-${option.id}-${index}`}
                    type="button"
                    className="hl-boon-card hl-special-choice-card"
                    onClick={() => onPickDraft?.(index)}
                  >
                    <div className="hl-card-frame hl-card-frame--spell hl-card-frame--special hl-boon-frame" data-pillar={spec.pillar}>
                      <div className="hl-card-art-window hl-boon-art-window" aria-hidden="true">
                        <SpellCardArt spellId={option.id} size={112} />
                      </div>
                      <span className="hl-card-name-ribbon hl-boon-name-ribbon">{spec.name}</span>
                      <div className="hl-card-text-box hl-boon-text-box">{spec.shortDesc}</div>
                      <div className="hl-draft-meta">
                        <span className="hl-draft-pillar-tag hl-spell-choice-tag" data-pillar={spec.pillar}>Night Spell</span>
                        <span className="hl-tile-type hl-boon-tagline-stamp">{spec.cost} berries</span>
                      </div>
                    </div>
                  </button>
                );
              }
              const spec = SPECIAL_CARD_SPECS[option.id];
              const pillar = SPECIAL_CARD_PILLAR[option.id];
              return (
                <button
                  key={`struct-${option.id}-${index}`}
                  type="button"
                  className="hl-boon-card hl-special-choice-card"
                  onClick={() => onPickDraft?.(index)}
                >
                  <div className="hl-card-frame hl-card-frame--support hl-card-frame--special hl-boon-frame" data-pillar={pillar}>
                    <div className="hl-card-art-window hl-boon-art-window" aria-hidden="true">
                      <TileCardArt tileId={spec.tileId} specialCardId={option.id} size={94} />
                    </div>
                    <span className="hl-card-name-ribbon hl-boon-name-ribbon">{spec.name}</span>
                    <div className="hl-card-text-box hl-boon-text-box">{spec.shortDesc}</div>
                    <div className="hl-draft-meta">
                      <span className="hl-draft-pillar-tag" data-pillar={pillar}>{pillarLabels[pillar]}</span>
                      <span className="hl-tile-type hl-boon-tagline-stamp">{snapshot.specialCardCosts[option.id]} berries</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="hl-draft-skip-row">
            <button
              type="button"
              className="storybook-btn hl-draft-skip"
              onClick={() => onSkipDraft?.()}
            >
              Skip
            </button>
          </div>
        </section>
      )}
      {snapshot.pendingSpecialChoices.length > 0 && (
        <section className="hl-run-choices" aria-labelledby="hl-dawn-cards">
          <h3 id="hl-dawn-cards">Choose a special card</h3>
          <p>{snapshot.frontierMode
            ? 'Pick one specialty to add to your build tray for this run.'
            : 'Your choice appears in the next hand and can return on later days. Lanterns remain available.'}</p>
          <div className="hl-boon-grid">
            {snapshot.pendingSpecialChoices.map((id) => {
              const spec = SPECIAL_CARD_SPECS[id];
              const pillar = SPECIAL_CARD_PILLAR[id];
              return (
                <button key={id} type="button" className="hl-boon-card hl-special-choice-card" onClick={() => onPickSpecial?.(id)}>
                  <div className="hl-card-frame hl-card-frame--support hl-card-frame--special hl-boon-frame" data-pillar={pillar}>
                    <div className="hl-card-art-window hl-boon-art-window" aria-hidden="true">
                      <TileCardArt tileId={spec.tileId} specialCardId={id} size={94} />
                    </div>
                    <span className="hl-card-name-ribbon hl-boon-name-ribbon">{spec.name}</span>
                    <div className="hl-card-text-box hl-boon-text-box">{spec.shortDesc}</div>
                    <div className="hl-draft-meta">
                      <span className="hl-draft-pillar-tag" data-pillar={pillar}>{pillarLabels[pillar]}</span>
                      <span className="hl-tile-type hl-boon-tagline-stamp">{snapshot.specialCardCosts[id]} berries</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

export function VictoryKeepsake({ snapshot }: { snapshot: HudSnapshot }) {
  const path = snapshot.victoryPath ?? 'hearthkeeper';
  const title = victoryTitle[path];
  const animals = CHARTER_SPECS[snapshot.charterId].starterSquads;
  const subtitle = path === 'illumination'
    ? `Every landmark was lit at dawn for ${snapshot.illuminationGoal} nights in a row.`
    : path === 'hearthkeeper'
      ? `Your village held the Hearth through Night ${snapshot.maxDays}.${snapshot.shortCampaign ? ' River Friends and Lamp Keepers are available on the title screen.' : ''}`
      : snapshot.harvestWinMode === 'dawn_streak'
        ? `The village harvested at least ${snapshot.harvestDawnThreshold} berries for ${snapshot.harvestDawnStreakGoal} mornings in a row.`
        : 'The village gathered enough berries for the Great Feast.';

  return (
    <figure className={`hl-victory-keepsake is-${path}`}>
      <div className="hl-keepsake-art" aria-hidden="true">
        {path === 'illumination' ? snapshot.landmarks.map((landmark) => (
          <LandmarkIcon key={landmark.landmarkId} landmarkId={landmark.landmarkId} size={53} />
        )) : (
          <>
            <SquadPortrait species={animals[0]} size={65} />
            {path === 'harvest' ? <BerryIcon size={58} /> : <HearthIcon size={58} />}
            <SquadPortrait species={animals[1]} size={65} />
          </>
        )}
      </div>
      <figcaption>
        <h2 id="hl-run-overlay-title">{title}</h2>
        <p>{subtitle}</p>
        <span>{CHARTER_SPECS[snapshot.charterId].name} · Day {snapshot.day}</span>
      </figcaption>
    </figure>
  );
}

function mapPoint(pos: GridPos) {
  return { x: (pos.x + 0.5) * 100 / GRID_SIZE, y: (pos.y + 0.5) * 100 / GRID_SIZE };
}

export function BreachRoute({ path, landmarks, hearthPos }: { path: GridPos[]; landmarks: LandmarkNode[]; hearthPos?: GridPos }) {
  const start = path[0];
  return (
    <div className="hl-breach-map" aria-hidden="true" style={{ '--hl-breach-grid-size': `${100 / GRID_SIZE}%` } as CSSProperties}>
      {path.slice(1).map((step, index) => {
        const from = mapPoint(path[index]);
        const to = mapPoint(step);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        return <span key={index} className="hl-breach-line" style={{
          left: `${from.x}%`,
          top: `${from.y}%`,
          width: `${Math.hypot(dx, dy)}%`,
          transform: `rotate(${Math.atan2(dy, dx)}rad)`,
        }} />;
      })}
      {landmarks.map((landmark) => {
        const point = mapPoint(landmark.gridPos);
        return (
          <span key={landmark.landmarkId} className="hl-breach-pin" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
            <LandmarkIcon landmarkId={landmark.landmarkId} size={16} />
          </span>
        );
      })}
      {start && <span className="hl-breach-start hl-breach-pin" style={{ left: `${mapPoint(start).x}%`, top: `${mapPoint(start).y}%` }} />}
      {hearthPos && (
        <span className="hl-breach-pin" style={{ left: `${mapPoint(hearthPos).x}%`, top: `${mapPoint(hearthPos).y}%` }}>
          <HearthIcon size={21} />
        </span>
      )}
    </div>
  );
}

export function defeatDiagnosis(snapshot: HudSnapshot) {
  const breach = snapshot.lastBreach;
  const species = snapshot.squads.map((squad) => squad.species);
  const entrance = breach?.edge ? ` from the ${breach.edge}` : '';
  const sentence = breach
    ? `${ENEMY_SPECS[breach.kind].name} reached the Hearth${entrance}${breach.damage ? ` and dealt ${breach.damage} damage` : ''}.`
    : snapshot.nightSummary ?? `Raiders reached the Hearth on Night ${snapshot.day}.`;
  const tip = breach?.kind === 'crow'
    ? `Place a lit ${TILE_SPECS.bee_hive.name} near the crow’s approach.`
    : snapshot.snuffedLanternCount > 0 && species.includes('hare')
      ? `Use the Hares’ ${SQUAD_SPECS.hare.abilityName} to relight the post powering your defenses.`
      : species.includes('badger')
        ? `Post Badgers where the raiders cross and use ${SQUAD_SPECS.badger.abilityName} to hold them there.`
        : species.includes('squirrel')
          ? 'Post Squirrels near the approach, on high ground if you can.'
          : species.includes('otter')
            ? 'Post Otters by the creek crossing to intercept raiders there.'
            : `Cover the approach with a lit ${TILE_SPECS.squirrel_belfry.name}.`;
  return { sentence, tip };
}

export function DailyResult({ snapshot, dailyDate, dailyBest }: Pick<OverlaysProps, 'snapshot' | 'dailyDate' | 'dailyBest'>) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const campaign = snapshot.campaignVictoryPath ?? snapshot.victoryPath;
  const result = snapshot.endlessMode
    ? `${campaign ? `${victoryResult[campaign]}. ` : ''}Reached Endless Night ${snapshot.day}.`
    : snapshot.phase === 'VICTORY'
      ? `${victoryResult[snapshot.victoryPath ?? 'hearthkeeper']} on Day ${snapshot.day} · ${snapshot.hearthHp}/${snapshot.hearthMaxHp} Hearth HP.`
      : `Hearth fell on Night ${snapshot.day}.`;
  const dateLabel = dailyDate ? ` ${dailyDate} UTC` : '';
  const copy = `The Unfaded Wood · Daily Map${dateLabel}\n${runLoadout(snapshot)}\n${result}`;

  async function copyResult() {
    try {
      await navigator.clipboard.writeText(copy);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }

  return (
    <section className="hl-daily-result" aria-label="Daily Map result">
      <strong>Daily Map {dailyDate && <time dateTime={dailyDate}>{dailyDate} UTC</time>}</strong>
      <p>{runLoadout(snapshot)}</p>
      <p>{result}</p>
      {dailyBest && <p>Best today · {dailyBest}</p>}
      <button type="button" className="storybook-btn hl-replay-option" onClick={copyResult}>Copy result</button>
      <span className="hl-copy-status" role="status">{copyState === 'copied' ? 'Result copied.' : ''}</span>
      {copyState === 'manual' && <textarea readOnly aria-label="Daily result to copy" value={copy} onFocus={(event) => event.currentTarget.select()} />}
    </section>
  );
}

export function RunMetadata({ snapshot }: { snapshot: HudSnapshot }) {
  const map = snapshot.mapArchetype ? MAP_ARCHETYPE_LABELS[snapshot.mapArchetype] : null;
  const seed = snapshot.seed === undefined ? null : `Seed #${snapshot.seed}`;
  const info = [map, seed].filter(Boolean).join(' · ');
  return info ? <p className="hl-run-meta">{info}</p> : null;
}
