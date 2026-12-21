import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build, run, LEVELS } from './helpers.ts';
import { reference } from './refs.ts';
import { BridgeSim, FRAME_DT, type SimEvent, type Structure } from '../src/physics.ts';
import { SHIPS, SHIP_DRAFT, type LevelDef, type ShipType } from '../src/data.ts';
import { SHIP_APPROACH, SHIP_LEAVE, segmentHitsConvex, shipChannelX, shipHasHorn, shipOutline, shipPassingSeconds, shipPhaseAt } from '../src/ship.ts';
import { shipBounds, shipParts, shipSvg } from '../src/ship-art.ts';
import { parseSpec, deriveLevel, type LevelSpec } from '../src/level.ts';
import { BUILTIN_SPECS } from '../src/levels.ts';

const cargo = LEVELS.find((level) => level.events.length > 0)!;
const flat = (level: LevelDef, shipType: ShipType, time = 0, x?: number): LevelDef => ({ ...level, events: [{ type: 'ship', time, shipType, ...(x === undefined ? {} : { x }) }] });
const MID = shipChannelX(cargo, {});

/** Une structure de nœuds tous fixes : seul le navire peut casser ces poutres. */
function rigid(level: LevelDef, nodes: [number, number][], beams: [number, number][]): Structure {
  return {
    nodes: [...level.anchors.map((a) => ({ x: a.x, y: a.y, fixed: true })), ...nodes.map(([x, y]) => ({ x, y, fixed: true }))],
    beams: beams.map(([a, b]) => ({ a, b, mat: 'wood' as const })),
  };
}

/** Joue le passage du navire sans véhicule et renvoie les poutres cassées. */
function sailPast(level: LevelDef, structure: Structure): number {
  const sim = new BridgeSim(level, structure);
  sim.carX = -5000;
  let breaks = 0;
  for (let i = 0; i < 20 / FRAME_DT && !sim.ships.every((ship) => ship.done); i++) {
    sim.step();
    breaks += sim.events.splice(0).filter((event) => event.type === 'break').length;
  }
  return breaks;
}

test('le Passage du Cargo existe : un cargo passe à 1 s', () => {
  assert.equal(cargo.name, 'Le Passage du Cargo');
  assert.deepEqual(cargo.events, [{ type: 'ship', time: 1, shipType: 'medium' }]);
});

test('seuls les navires motorisés ont une corne de brume : le voilier passe en silence', () => {
  assert.equal(shipHasHorn('small'), false, 'le voilier ne klaxonne pas');
  assert.equal(shipHasHorn('medium'), true, 'le cargo si');
  assert.equal(shipHasHorn('large'), true, 'le grand cargo si');
});

test('le gabarit est une section de coque : un rectangle pour un cargo, un triangle pour un voilier', () => {
  const rect = shipOutline('medium', 400, 440), triangle = shipOutline('small', 400, 440);
  assert.equal(rect.length, 4);
  assert.deepEqual([rect[0], rect[2]], [{ x: 332.5, y: 365 }, { x: 467.5, y: 440 + SHIP_DRAFT }]);
  assert.equal(triangle.length, 3);
  assert.deepEqual(triangle[0], { x: 400, y: 380 }, 'pointe en haut, au milieu');
  assert.equal(SHIPS.medium.profile, 'rect');
  assert.equal(SHIPS.small.profile, 'triangle');
});

test('segment contre polygone : bout dedans, traversée sans bout dedans, et côtés extérieurs', () => {
  const box = shipOutline('medium', 400, 440);
  assert.equal(segmentHitsConvex({ x: 400, y: 420 }, { x: 300, y: 420 }, box), true, 'un bout dedans');
  assert.equal(segmentHitsConvex({ x: 340, y: 420 }, { x: 460, y: 420 }, box), true, 'enjambe le gabarit sans y avoir de bout');
  assert.equal(segmentHitsConvex({ x: 295, y: 420 }, { x: 325, y: 420 }, box), false, 'à côté, à la même hauteur');
  assert.equal(segmentHitsConvex({ x: 340, y: 355 }, { x: 460, y: 355 }, box), false, 'au-dessus');
  const triangle = shipOutline('small', 400, 440);
  assert.equal(segmentHitsConvex({ x: 360, y: 400 }, { x: 368, y: 408 }, triangle), false, 'dans le coin du rectangle englobant, hors du triangle');
  assert.equal(segmentHitsConvex({ x: 380, y: 440 }, { x: 420, y: 440 }, triangle), true, 'à la base, il est plein');
  assert.equal(segmentHitsConvex({ x: 380, y: 405 }, { x: 420, y: 405 }, triangle), true, 'la pointe est mince mais le segment la coupe');
});

test('un navire arrive de face : il attend, approche, passe sous le pont le temps de sa longueur, s’éloigne, puis disparaît', () => {
  const sim = new BridgeSim(flat(cargo, 'medium', 0.5), { nodes: [], beams: [] });
  sim.carX = -5000;
  const [ship] = sim.ships;
  assert.equal(ship.x, MID, 'abscisse fixe, milieu du canal');
  const passing = shipPassingSeconds('medium');
  assert.equal(passing, SHIPS.medium.length / SHIPS.medium.speed);
  const seen: string[] = [];
  const events: SimEvent[] = [];
  for (let i = 0; i < 20 / FRAME_DT && !ship.done; i++) {
    sim.step();
    events.push(...sim.events.splice(0));
    if (seen[seen.length - 1] !== ship.phase) seen.push(ship.phase);
    assert.equal(ship.x, MID, 'il ne glisse jamais sur le côté');
    if (sim.time < 0.5) assert.equal(ship.sailing, false, 'il attend l’heure de l’événement');
  }
  assert.deepEqual(seen, ['waiting', 'approach', 'passing', 'leaving', 'done']);
  assert.equal(events.filter((e) => e.type === 'ship').length, 1, 'une seule sirène par navire');
  assert.ok(ship.done && !ship.sailing);
  const total = 0.5 + SHIP_APPROACH + passing + SHIP_LEAVE;
  assert.ok(Math.abs(sim.time - total) < 2 * FRAME_DT, `fin à ${total.toFixed(2)} s, pas ${sim.time.toFixed(2)} s`);
  assert.deepEqual(shipPhaseAt('small', -1), { phase: 'waiting', t: 0 });
  assert.equal(shipPhaseAt('small', SHIP_APPROACH + 0.01).phase, 'passing');
});

test('le gabarit : ce qui descend sous 7,5 m au-dessus de l’eau, dans la largeur du cargo, casse ; le reste est épargné', () => {
  const level = cargo; // eau à 440, cargo de 135 × 75 px : gabarit de x 332,5 à 467,5, au-dessus de y = 365
  const above = build(level, [[400, 340], [400, 350]], [[0, 2, 'road'], [2, 1, 'road'], [0, 3, 'steel'], [3, 1, 'steel'], [2, 3, 'steel']]); // acier : rigide, la voiture ne l'enfonce pas dans le gabarit
  const below = build(level, [[400, 340], [400, 420]], [[0, 2, 'road'], [2, 1, 'road'], [0, 3, 'wood'], [3, 1, 'wood'], [2, 3, 'wood']]);
  assert.equal(run(level, above).breaks, 0);
  const hit = run(level, below);
  assert.ok(hit.breaks > 0, 'les poutres basses sont brisées par la coque');
  assert.equal(run({ ...level, events: [] }, below).breaks, 0, 'sans navire, le même pont tient');
});

test('à côté du gabarit, à la même hauteur, rien ne casse : le passage est étroit et fixe', () => {
  const beside = rigid(cargo, [[290, 420], [320, 420]], [[2, 3]]);
  assert.equal(sailPast(cargo, beside), 0);
  const shifted = rigid(cargo, [[340, 420], [380, 420]], [[2, 3]]);
  assert.equal(sailPast(cargo, shifted), 1, 'le même objet glissé dans la largeur du cargo casse');
  assert.equal(sailPast(flat(cargo, 'medium', 1, 250), shifted), 0, 'un navire décalé à gauche passe ailleurs');
});

test('une poutre qui enjambe le gabarit sans y avoir de bout casse aussi', () => {
  const spanning = rigid(cargo, [[340, 420], [460, 420]], [[2, 3]]);
  assert.equal(sailPast(cargo, spanning), 1);
  assert.equal(sailPast({ ...cargo, events: [] }, spanning), 0);
});

test('un voilier est un triangle : il épargne les coins du rectangle qu’un cargo détruirait', () => {
  const corner = rigid(cargo, [[358, 398], [368, 408]], [[2, 3]]);
  assert.equal(sailPast(flat(cargo, 'small', 0.5), corner), 0, 'hors du triangle');
  assert.equal(sailPast(flat(cargo, 'medium', 0.5), corner), 1, 'dans le rectangle du cargo');
});

test('un petit navire passe sous un pont qu’un grand navire détruirait', () => {
  const level = flat(cargo, 'small', 0.5); // gabarit du voilier : y ≥ 380
  const mid = build(level, [[400, 340], [400, 370]], [[0, 2, 'road'], [2, 1, 'road'], [0, 3, 'wood'], [3, 1, 'wood'], [2, 3, 'wood']]);
  assert.equal(run(level, mid).breaks, 0);
  assert.ok(run(flat(cargo, 'large', 0.5), mid).breaks > 0);
});

test('le navire brise d’abord une poutre qui plonge dans son gabarit', () => {
  const level = cargo;
  const below = build(level, [[400, 340], [400, 420]], [[0, 2, 'road'], [2, 1, 'road'], [0, 3, 'wood'], [3, 1, 'wood'], [2, 3, 'wood']]);
  const sim = new BridgeSim(level, below);
  const breaks: SimEvent[] = [];
  for (let i = 0; i < 20 / FRAME_DT && sim.status === 'running'; i++) { sim.step(); breaks.push(...sim.events.splice(0).filter((e) => e.type === 'break')); }
  assert.ok(breaks.length > 0);
  const first = breaks[0];
  assert.ok(first.type === 'break');
  const beam = below.beams[first.beam];
  const reachesHull = [beam.a, beam.b].some((node) => below.nodes[node].y >= level.waterY - SHIPS.medium.height);
  assert.ok(reachesHull, 'la première poutre brisée plonge dans le gabarit');
});

test('un navire est déterministe et ne modifie pas un niveau sans événement', () => {
  const a = new BridgeSim(cargo, reference(8)), b = new BridgeSim(cargo, reference(8));
  for (let i = 0; i < 400; i++) { a.step(); b.step(); }
  assert.deepEqual(a.ships, b.ships);
  assert.equal(a.stateHash, b.stateHash);
  const quiet = new BridgeSim(LEVELS[0], reference(0));
  assert.deepEqual(quiet.ships, []);
});

test('événements de niveau : validés à l’import, triés à la dérivation, gabarit dans le canal', () => {
  const base = JSON.parse(JSON.stringify(BUILTIN_SPECS.find((spec) => spec.events?.length)!)) as LevelSpec;
  const ok = parseSpec({ ...base, events: [{ type: 'ship', time: 9, shipType: 'large' }, { type: 'ship', time: 2, shipType: 'small', x: 330 }] });
  assert.ok('spec' in ok);
  const derived = deriveLevel((ok as { spec: LevelSpec }).spec);
  assert.deepEqual(derived.events.map((e) => e.time), [2, 9]);
  assert.equal(derived.events[0].x, 330);
  for (const bad of [
    [{ type: 'ship', time: 2, shipType: 'yacht' }],
    [{ type: 'waterRise', time: 2, shipType: 'small' }],
    [{ type: 'ship', time: -1, shipType: 'small' }],
    [{ type: 'ship', time: 99, shipType: 'small' }],
    [{ type: 'ship', time: 2, shipType: 'small', x: 'gauche' }],
    [{ type: 'ship', time: 2, shipType: 'large', x: 300 }],
    [{ type: 'ship', time: 2, shipType: 'small', x: 700 }],
    Array.from({ length: 11 }, () => ({ type: 'ship', time: 1, shipType: 'small' })),
    'ship',
  ]) assert.ok('error' in parseSpec({ ...base, events: bad }), JSON.stringify(bad).slice(0, 60));
  const none = parseSpec({ ...base, events: undefined });
  assert.ok('spec' in none && !(none.spec.events?.length));
  assert.ok('error' in parseSpec({ ...base, islands: [{ x: 400, top: 380 }], anchors: [...base.anchors, { x: 400, y: 380 }], events: [{ type: 'ship', time: 1, shipType: 'small' }] }), 'un îlot dans le gabarit est refusé');
});

test('vue de face : dessin dans la largeur du gabarit, coque au tirant d’eau, boîte englobante cohérente', () => {
  for (const type of ['small', 'medium', 'large'] as const) {
    const { beam } = SHIPS[type];
    const parts = shipParts(type);
    const xs = parts.flatMap((part) => (part.kind === 'rect' ? [part.x, part.x + part.w] : part.points.map((p) => p.x)));
    const ys = parts.flatMap((part) => (part.kind === 'rect' ? [part.y, part.y + part.h] : part.points.map((p) => p.y)));
    for (const x of xs) assert.ok(Math.abs(x) <= beam / 2, `${type} : forme hors largeur (${x})`);
    assert.equal(Math.max(...ys), SHIP_DRAFT, `${type} : la coque descend au tirant d’eau`);
    const box = shipBounds(type);
    for (const x of xs) assert.ok(x >= box.x && x <= box.x + box.w, `${type} : forme hors du viewBox en x`);
    for (const y of ys) assert.ok(y >= box.y && y <= box.y + box.h, `${type} : forme hors du viewBox en y`);
    const svg = shipSvg(type);
    assert.ok(svg.startsWith('<svg xmlns') && svg.endsWith('</svg>\n') && svg.includes('viewBox='), `${type} : SVG mal formé`);
  }
});

test('les SVG de face exportés sont la géométrie du jeu (`npm run gen:ships`)', () => {
  for (const type of ['small', 'medium', 'large'] as const) {
    const file = new URL(`../assets/common/ship_${type}_front.svg`, import.meta.url);
    assert.equal(readFileSync(file, 'utf8'), shipSvg(type), `ship_${type}_front.svg est périmé : npm run gen:ships`);
  }
});

