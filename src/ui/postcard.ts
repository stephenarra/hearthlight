import { GAME_TITLE, MAPS } from '../game/rules';
import { MODIFIERS } from '../game/rules';
import type { Snapshot } from '../game/runTypes';

export function mapName(seed: number): string {
  return MAPS.find(map => map.seed === seed)?.label ?? 'Custom map';
}

/** A keepsake of the actual board, without menu or combat overlays. */
export async function makePostcard(image: string, snap: Snapshot): Promise<string> {
  const board = new Image();
  board.src = image;
  await board.decode();
  const canvas = document.createElement('canvas');
  const width = canvas.width = 1600;
  // Trim empty margins on portrait displays without losing the village.
  const height = Math.min(1750, Math.round(width * board.height / board.width));
  canvas.height = height + 206;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = '#f7edda';
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(30, 30, width - 60, height);
  ctx.clip();
  const scale = Math.max((width - 60) / board.width, height / board.height);
  ctx.drawImage(board, (width - board.width * scale) / 2, 30 + (height - board.height * scale) / 2,
    board.width * scale, board.height * scale);
  ctx.restore();
  ctx.strokeStyle = '#a97b49';
  ctx.lineWidth = 3;
  ctx.strokeRect(17, 17, width - 34, canvas.height - 34);
  ctx.fillStyle = '#38261d';
  ctx.font = '700 52px Fraunces, Georgia, serif';
  ctx.fillText(mapName(snap.seed), 62, height + 100);
  ctx.font = '600 36px "Crimson Pro", Georgia, serif';
  const memory = (snap.phase !== 'VICTORY' && (snap.bossOutcome || snap.defenseSummary)) || `Kept burning ${snap.day} ${snap.day === 1 ? 'night' : 'nights'}`;
  ctx.fillText(memory, 62, height + 153, 1080);
  ctx.fillStyle = '#81452b';
  ctx.textAlign = 'right';
  ctx.font = '700 46px Caveat, Georgia, serif';
  ctx.fillText(GAME_TITLE, width - 62, height + 100);
  ctx.font = '600 30px "Crimson Pro", Georgia, serif';
  const footerMeta = [snap.modifier ? MODIFIERS[snap.modifier].name : null, `Seed ${snap.seed}`, `Night ${snap.day}`].filter(Boolean).join(' · ');
  ctx.fillText(footerMeta, width - 62, height + 153);
  return canvas.toDataURL();
}

export function downloadPostcard(postcard: string, seed: number): void {
  const link = document.createElement('a');
  link.download = `unfaded-wood-${seed}.png`;
  link.href = postcard;
  link.click();
}
