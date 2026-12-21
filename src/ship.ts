// Navires : le canal passe sous le pont dans l'axe de la vue, donc le navire arrive de face.
// Sa section (rectangle ou triangle) est immobile dans le plan du pont ; seule sa durée de passage compte.
import { SHIPS, SHIP_DRAFT, type LevelEvent, type Pt, type ShipType } from './data.ts';

/** durée de l'approche (le navire est encore derrière le pont) et de l'éloignement, en secondes */
export const SHIP_APPROACH = 2;
export const SHIP_LEAVE = 1.5;

/** Seuls les navires motorisés ont une corne de brume : le voilier passe en silence. */
export function shipHasHorn(type: ShipType): boolean {
  return type !== 'small';
}

export type ShipPhase = 'waiting' | 'approach' | 'passing' | 'leaving' | 'done';

/** Abscisse du canal où passe le navire : celle de l'événement, sinon le milieu de la brèche. */
export function shipChannelX(level: { x0: number; x1: number }, event: Pick<LevelEvent, 'x'>): number {
  return event.x ?? Math.round((level.x0 + level.x1) / 2);
}

/** Durée pendant laquelle la coque est dans le plan du pont, donc dangereuse. */
export function shipPassingSeconds(type: ShipType): number {
  return SHIPS[type].length / SHIPS[type].speed;
}

/** Où en est le navire `elapsed` secondes après l'heure de son événement ; `t` avance de 0 à 1 dans la phase. */
export function shipPhaseAt(type: ShipType, elapsed: number): { phase: ShipPhase; t: number } {
  if (elapsed < 0) return { phase: 'waiting', t: 0 };
  const passing = shipPassingSeconds(type);
  if (elapsed < SHIP_APPROACH) return { phase: 'approach', t: elapsed / SHIP_APPROACH };
  if (elapsed < SHIP_APPROACH + passing) return { phase: 'passing', t: (elapsed - SHIP_APPROACH) / passing };
  if (elapsed < SHIP_APPROACH + passing + SHIP_LEAVE) return { phase: 'leaving', t: (elapsed - SHIP_APPROACH - passing) / SHIP_LEAVE };
  return { phase: 'done', t: 1 };
}

/** Contour du gabarit, dans le sens horaire (axe y vers le bas) : un rectangle, ou un triangle pointe en haut. */
export function shipOutline(type: ShipType, x: number, waterY: number): Pt[] {
  const def = SHIPS[type];
  const left = x - def.beam / 2, right = x + def.beam / 2, top = waterY - def.height, bottom = waterY + SHIP_DRAFT;
  return def.profile === 'triangle'
    ? [{ x, y: top }, { x: right, y: bottom }, { x: left, y: bottom }]
    : [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

/**
 * Vrai si le segment [a, b] touche le polygone convexe `poly` (sens horaire) : un bout dedans, ou le segment qui le traverse.
 * Une poutre qui enjambe le gabarit sans qu'aucun bout n'y soit doit casser aussi.
 */
export function segmentHitsConvex(a: Pt, b: Pt, poly: readonly Pt[]): boolean {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    // normale intérieure d'une arête orientée dans le sens horaire (y vers le bas)
    const nx = -(q.y - p.y), ny = q.x - p.x;
    const side = nx * (a.x - p.x) + ny * (a.y - p.y);
    const slope = nx * dx + ny * dy;
    if (slope === 0) { if (side < 0) return false; continue; }
    const t = -side / slope;
    if (slope > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}
