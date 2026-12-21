// Campagne : 27 niveaux en 9 chapitres de 3 (un chapitre = un biome), chacun avec un pont de référence trouvé
// par recherche et validé par la simulation. Le budget en découle (coût du pont de référence × une marge qui
// se resserre au fil de la campagne). Sorties : content/levels_campagne.mwl (le contenu du jeu) et
// test/fixtures/campaign-solutions.json (les ponts de référence, qui n'embarquent pas dans la page).
// Usage : npm run campaign
import { writeFileSync } from 'node:fs';
import { CARS, MATERIALS, type MaterialId, type Pt } from '../src/data.ts';
import { BridgeSim, FRAME_DT, structureCost, type Structure } from '../src/physics.ts';
import { deriveLevel, parseSpec, ISLAND_HALF, type CarId, type LevelSpec } from '../src/level.ts';
import { shipChannelX, shipOutline, segmentHitsConvex } from '../src/ship.ts';
import type { LevelEvent } from '../src/data.ts';

type Family = 'truss' | 'stay' | 'suspension';

interface Template {
  id: number;
  name: string;
  hint: string;
  car: CarId;
  materials: MaterialId[];
  family: Family;
  x0: number;
  x1: number;
  deckY: number;
  waterY: number;
  /** truss : profondeur des ancrages bas sur les falaises ; 0 = pont lenticulaire, ancré seulement au niveau de la route */
  depth?: number;
  /** abscisses des îlots (ils tombent sur un nœud du tablier) */
  islands?: number[];
  /** stay : abscisses des pylônes ; suspension : ils sont posés à 40 px au-delà des rives */
  towers?: number[];
  towerTop?: number;
  events?: LevelEvent[];
  /** budget = coût de référence × marge */
  margin: number;
  /** contrainte maximale tolérée pour le pont de référence */
  maxRatio?: number;
}

const ALL: MaterialId[] = ['road', 'wood', 'steel', 'rope', 'cable'];
const WOOD: MaterialId[] = ['road', 'wood'];
const STEEL: MaterialId[] = ['road', 'wood', 'steel'];
const CABLE: MaterialId[] = ['road', 'wood', 'steel', 'cable'];

const ship = (time: number, shipType: LevelEvent['shipType'], x?: number): LevelEvent => ({ type: 'ship', time, shipType, ...(x === undefined ? {} : { x }) });

const TEMPLATES: Template[] = [
  // Chapitre 1 : le bois et le pont lenticulaire
  { id: 10, name: 'Le Gué des Pêcheurs', hint: 'Plus de 30 m de vide, du bois seulement : un seul triangle ne suffit plus, enchaîne plusieurs triangles sous la route.', car: 'citadine', materials: WOOD, family: 'truss', x0: 220, x1: 580, deckY: 340, waterY: 480, depth: 0, margin: 2.1 },
  { id: 11, name: 'Le Pont de Planches', hint: 'La portée grandit : une poutre cintrée sous le tablier, reliée à lui par des montants et des diagonales, répartit la charge.', car: 'citadine', materials: WOOD, family: 'truss', x0: 160, x1: 640, deckY: 340, waterY: 480, depth: 0, margin: 2 },
  { id: 12, name: 'La Passerelle', hint: 'Même portée qu’au pont des pêcheurs, mais un jeep plus lourd : renforce les poutres, toujours en bois.', car: 'jeep1', materials: WOOD, family: 'truss', x0: 220, x1: 580, deckY: 340, waterY: 480, depth: 0, margin: 1.9 },
  // Chapitre 2 : l'acier et les ancrages bas
  { id: 13, name: 'Le Pont de Fer', hint: 'Nouveau : les falaises offrent des ancrages plus bas. Tends une poutre entre eux sous le tablier et triangule le tout. L’acier résiste mieux que le bois, mais coûte plus cher.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 220, x1: 580, deckY: 320, waterY: 490, depth: 100, margin: 1.85 },
  { id: 14, name: 'La Traversée du Fleuve', hint: 'Un jeep et près de 50 m de vide : combine acier et bois, l’acier là où l’effort est le plus fort.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 160, x1: 640, deckY: 320, waterY: 490, depth: 100, margin: 1.75 },
  { id: 15, name: 'Le Grand Treillis', hint: 'Plus de 55 m entre les falaises : le plus long treillis jusqu’ici. Compte tes poutres.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 320, waterY: 500, depth: 100, margin: 1.7 },
  // Chapitre 3 : le pilier sur un îlot
  { id: 16, name: 'L’Îlot du Passeur', hint: 'Nouveau : un îlot au milieu du canal. Appuie le tablier sur un pilier plutôt que de le porter d’un seul tenant.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 160, x1: 640, deckY: 300, waterY: 510, depth: 100, islands: [400], margin: 1.7 },
  { id: 17, name: 'Le Pilier de Pierre', hint: 'Le pilier n’est pas au milieu : les deux travées sont inégales, renforce surtout la plus longue.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 300, waterY: 510, depth: 100, islands: [340], margin: 1.65 },
  { id: 18, name: 'Les Trois Travées', hint: 'Deux îlots, trois travées : le pont est solide tant que chaque travée l’est.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 300, waterY: 520, depth: 100, islands: [300, 500], margin: 1.65 },
  // Chapitre 4 : les navires de face
  { id: 19, name: 'Le Voilier', hint: 'Nouveau : un voilier arrive de face sous le pont. Sa voile est triangulaire, étroite en haut : le gabarit jaune montre ce qui doit rester libre.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 280, x1: 520, deckY: 300, waterY: 440, depth: 60, events: [ship(1, 'small')], margin: 1.8 },
  { id: 20, name: 'Le Cargo de Nuit', hint: 'Le cargo est plus large et plus haut qu’un voilier : laisse un passage libre sous le tablier, au milieu du canal.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 220, x1: 580, deckY: 300, waterY: 440, depth: 60, events: [ship(1, 'medium')], margin: 1.7 },
  { id: 21, name: 'Le Grand Cargo', hint: 'Deux navires se suivent : un voilier d’abord, puis un grand cargo de 18 m de large. Rien ne doit rester dans leur section.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 160, x1: 640, deckY: 300, waterY: 450, events: [ship(1, 'small'), ship(5, 'large')], margin: 1.65 },
  // Chapitre 5 : les haubans
  { id: 22, name: 'Le Pylône Central', hint: 'Nouveau : le hauban. Un pylône de 20 m et des câbles fins tirent le tablier vers le haut, mais ne travaillent qu’en traction.', car: 'jeep1', materials: CABLE, family: 'stay', x0: 180, x1: 660, deckY: 340, waterY: 510, towers: [420], towerTop: 140, margin: 1.7 },
  { id: 23, name: 'Les Deux Pylônes', hint: 'Deux pylônes se partagent le tablier : répartis les haubans pour ne pas surcharger le même.', car: 'jeep2', materials: CABLE, family: 'stay', x0: 160, x1: 640, deckY: 340, waterY: 510, towers: [280, 520], towerTop: 160, margin: 1.65 },
  { id: 24, name: 'Le Viaduc des Haubans', hint: 'Soixante mètres de vide, deux pylônes : les haubans doivent travailler tous ensemble.', car: 'jeep2', materials: CABLE, family: 'stay', x0: 100, x1: 700, deckY: 340, waterY: 520, towers: [300, 500], towerTop: 140, margin: 1.6 },
  // Chapitre 6 : la suspension
  { id: 25, name: 'Le Pont Suspendu', hint: 'Nouveau : le pont suspendu. Un câble porteur entre deux pylônes, des suspentes fines jusqu’au tablier : le câble affaissé porte le pont.', car: 'jeep1', materials: ALL, family: 'suspension', x0: 220, x1: 580, deckY: 340, waterY: 500, towerTop: 160, margin: 1.7 },
  { id: 26, name: 'La Grande Suspension', hint: 'La portée augmente : plus de suspentes, un câble plus affaissé, et la même règle.', car: 'jeep2', materials: ALL, family: 'suspension', x0: 160, x1: 640, deckY: 340, waterY: 500, towerTop: 160, margin: 1.65 },
  { id: 27, name: 'Le Pont des Géants', hint: 'La plus grande suspension à ce jour, avec le jeep le plus lourd : le moindre câble compte.', car: 'jeep2', materials: ALL, family: 'suspension', x0: 100, x1: 700, deckY: 340, waterY: 510, towerTop: 160, margin: 1.6 },
  // Chapitre 7 : les îlots, tout se combine
  { id: 28, name: 'L’Archipel', hint: 'Trois îlots, quatre travées courtes : un pilier sur chaque îlot, et des choix de matériaux qui se paient.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 280, waterY: 520, depth: 100, islands: [200, 400, 600], margin: 1.55 },
  { id: 29, name: 'Les Piles du Détroit', hint: 'Un détroit profond : les piliers sur les îlots sont ta seule chance de tenir le budget.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 280, waterY: 520, depth: 120, islands: [300, 500], margin: 1.5 },
  { id: 30, name: 'Le Pont aux Âmes', hint: 'Un seul îlot, décalé : la travée de gauche est courte, celle de droite longue. Équilibre-les.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 300, waterY: 520, depth: 100, islands: [300], margin: 1.55 },
  // Chapitre 8 : les convois, îlots et navires ensemble
  { id: 31, name: 'Le Chenal Étroit', hint: 'Nouveau : un navire dans un chenal. L’îlot occupe le centre : le cargo passe à sa gauche, le gabarit jaune indique où.', car: 'jeep1', materials: STEEL, family: 'truss', x0: 160, x1: 640, deckY: 300, waterY: 440, depth: 60, islands: [400], events: [ship(1, 'medium', 260)], margin: 1.6 },
  { id: 32, name: 'La Double Passe', hint: 'Deux chenaux, un navire par chenal, l’un après l’autre. Libère les deux.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 160, x1: 640, deckY: 300, waterY: 440, depth: 60, islands: [400], events: [ship(1, 'medium', 260), ship(5, 'small', 540)], margin: 1.55 },
  { id: 33, name: 'Le Goulet', hint: 'Un grand cargo emprunte le chenal de droite, un voilier celui de gauche : le tablier est haut pour les laisser passer, ils sont larges, ne prends aucun risque.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 280, waterY: 450, depth: 60, islands: [340], events: [ship(1, 'large', 540), ship(6, 'small', 220)], margin: 1.5 },
  // Chapitre 9 : la maîtrise, marges serrées
  { id: 34, name: 'Le Canal des Îles', hint: 'Entre les deux îlots, un cargo passe au milieu. Le budget est serré : chaque poutre compte.', car: 'jeep2', materials: STEEL, family: 'truss', x0: 100, x1: 700, deckY: 300, waterY: 440, depth: 60, islands: [300, 500], events: [ship(1, 'medium', 400)], margin: 1.4 },
  { id: 35, name: 'Le Pont Impérial', hint: 'Une suspension au-dessus du canal : le grand cargo passe sous le tablier, les suspentes restent au-dessus de lui.', car: 'jeep2', materials: ALL, family: 'suspension', x0: 160, x1: 640, deckY: 340, waterY: 500, towerTop: 160, events: [ship(2, 'large')], margin: 1.4 },
  { id: 36, name: 'Le Pont Final', hint: 'La plus grande portée, deux navires, un budget serré : le dernier défi.', car: 'jeep2', materials: ALL, family: 'suspension', x0: 100, x1: 700, deckY: 340, waterY: 510, towerTop: 140, events: [ship(2, 'medium'), ship(6, 'large')], margin: 1.3 },
];

// ---------------------------------------------------------------------------------------------
// Géométrie d'un niveau

/** la surface d'un îlot est à 3 m au-dessus de l'eau */
const islandTop = (t: Template): number => t.waterY - 30;

function specOf(t: Template, solution?: Structure): LevelSpec {
  const anchors: Pt[] = [{ x: t.x0, y: t.deckY }, { x: t.x1, y: t.deckY }];
  const low = t.family === 'truss' && (t.depth ?? 0) > 0 ? t.deckY + t.depth! : null;
  if (low !== null) anchors.push({ x: t.x0, y: low }, { x: t.x1, y: low });
  const islands = (t.islands ?? []).map((x) => ({ x, top: islandTop(t) }));
  for (const island of islands) anchors.push({ x: island.x, y: island.top });
  let towers: { x: number; top: number }[] = [];
  if (t.family === 'stay') towers = (t.towers ?? []).map((x) => ({ x, top: t.towerTop! }));
  if (t.family === 'suspension') towers = [{ x: t.x0 - 40, top: t.towerTop! }, { x: t.x1 + 40, top: t.towerTop! }];
  for (const tower of towers) anchors.push({ x: tower.x, y: tower.top });
  return {
    id: t.id, label: String(t.id), name: t.name, hint: t.hint, budget: 0, materials: t.materials, car: t.car,
    x0: t.x0, x1: t.x1, deckY: t.deckY, waterY: t.waterY, anchors, towers, islands,
    ...(t.events ? { events: t.events } : {}),
    ...(solution ? { solution } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// Familles de ponts

interface Candidate { structure: Structure; cost: number; why: string }

const round20 = (v: number): number => Math.round(v / 20) * 20;
const maxLen = (mat: MaterialId): number => MATERIALS[mat].maxLen;

/** Construit une structure : les nœuds fixes viennent en tête (les ancrages du niveau, dans l'ordre), les libres suivent. */
class Builder {
  nodes: Structure['nodes'];
  beams: Structure['beams'] = [];
  valid = true;
  constructor(private anchors: Pt[]) { this.nodes = anchors.map((a) => ({ x: a.x, y: a.y, fixed: true })); }
  add(x: number, y: number): number { this.nodes.push({ x, y, fixed: false }); return this.nodes.length - 1; }
  at(x: number, y: number): number | null {
    const found = this.nodes.findIndex((n) => n.x === x && n.y === y);
    return found < 0 ? null : found;
  }
  beam(a: number, b: number, mat: MaterialId): void {
    if (a === b) return;
    const p = this.nodes[a], q = this.nodes[b];
    if (Math.hypot(p.x - q.x, p.y - q.y) > maxLen(mat) + 1e-9) { this.valid = false; return; }
    if (this.beams.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) return;
    this.beams.push({ a, b, mat });
  }
  structure(): Structure { return { nodes: this.nodes, beams: this.beams }; }
}

function trussCandidates(t: Template): Candidate[] {
  const spec = specOf(t);
  const out: Candidate[] = [];
  const gap = t.x1 - t.x0;
  const lower = (t.depth ?? 0) > 0;
  const has = (m: MaterialId) => t.materials.includes(m);
  const structural = (['wood', 'steel'] as MaterialId[]).filter(has);
  const patterns = ['pratt', 'warren', 'cross'] as const;
  const mids = lower ? [0] : [40, 60, 80, 100, 120, 140, 160];
  for (let panels = 2; panels <= 14; panels++) {
    const P = gap / panels;
    if (!Number.isInteger(P) || P % 20 !== 0 || P > maxLen('road')) continue;
    if ((t.islands ?? []).some((x) => (x - t.x0) % P !== 0)) continue;
    for (const dm of mids) for (const pattern of patterns) for (const chord of structural) for (const diag of structural) for (const vert of structural) for (const pier of structural) {
      const b = new Builder(spec.anchors);
      const deck = [0], bottom: number[] = [];
      const baseY = lower ? t.deckY + t.depth! : t.deckY;
      for (let k = 1; k < panels; k++) deck.push(b.add(t.x0 + k * P, t.deckY));
      deck.push(1);
      if (lower) bottom.push(2);
      else bottom.push(0);
      for (let k = 1; k < panels; k++) {
        const s = k / panels;
        const y = lower ? baseY : t.deckY + round20(dm * 4 * s * (1 - s));
        bottom.push(b.add(t.x0 + k * P, y));
      }
      bottom.push(lower ? 3 : 1);
      for (let k = 0; k < panels; k++) {
        b.beam(deck[k], deck[k + 1], 'road');
        b.beam(bottom[k], bottom[k + 1], chord);
      }
      for (let k = 1; k < panels; k++) b.beam(deck[k], bottom[k], vert);
      for (let k = 0; k < panels; k++) {
        const slopeRight = pattern === 'warren' ? k % 2 === 0 : pattern === 'pratt' ? k < panels / 2 : true;
        if (pattern === 'cross') { b.beam(deck[k], bottom[k + 1], diag); b.beam(deck[k + 1], bottom[k], diag); continue; }
        if (slopeRight) b.beam(deck[k], bottom[k + 1], diag); else b.beam(deck[k + 1], bottom[k], diag);
      }
      // piliers sur les îlots : de l'îlot au nœud bas (ou au nœud du tablier)
      const base = lower ? 4 : 2;
      (t.islands ?? []).forEach((x, i) => {
        const k = (x - t.x0) / P;
        b.beam(base + i, lower ? bottom[k] : deck[k], pier);
        if (!lower) b.beam(base + i, bottom[k], pier);
      });
      if (!b.valid) continue;
      const structure = b.structure();
      out.push({ structure, cost: structureCost(structure), why: `${panels} panneaux ${pattern} ${chord}/${diag}/${vert}${pier === 'steel' ? '' : '/' + pier}${lower ? '' : ' creux ' + dm}` });
    }
  }
  return out;
}

function stayCandidates(t: Template): Candidate[] {
  const spec = specOf(t);
  const out: Candidate[] = [];
  const gap = t.x1 - t.x0;
  const cables = (['cable', 'rope'] as MaterialId[]).filter((m) => t.materials.includes(m));
  if (!cables.length) cables.push('cable');
  for (let panels = 4; panels <= 14; panels++) {
    const P = gap / panels;
    if (!Number.isInteger(P) || P % 20 !== 0 || P > maxLen('road')) continue;
    for (const cable of cables) for (const hold of [false, true]) {
      const b = new Builder(spec.anchors);
      const deck = [0];
      for (let k = 1; k < panels; k++) deck.push(b.add(t.x0 + k * P, t.deckY));
      deck.push(1);
      for (let k = 0; k < panels; k++) b.beam(deck[k], deck[k + 1], 'road');
      const towers = spec.anchors.length - (spec.towers?.length ?? 0);
      const towerIndexes = (t.towers ?? []).map((_, i) => towers + i);
      for (let k = 1; k < panels; k++) {
        const x = t.x0 + k * P;
        // chaque nœud du tablier est tenu par son pylône le plus proche
        let best = 0, bestD = Infinity;
        t.towers!.forEach((tx, i) => { const d = Math.abs(tx - x); if (d < bestD) { bestD = d; best = i; } });
        // un hauban trop long ne se pose pas : ce nœud ne tient alors que par le tablier
        const tower = b.nodes[towerIndexes[best]];
        if (Math.hypot(tower.x - x, tower.y - t.deckY) <= maxLen(cable)) b.beam(towerIndexes[best], deck[k], cable);
      }
      // sous le tablier, un câble porteur tendu entre les deux rives retient les nœuds lorsqu'on demande plus de rigidité
      if (hold) {
        const bottom: number[] = [];
        const y = t.deckY + 60;
        for (let k = 1; k < panels; k++) bottom.push(b.add(t.x0 + k * P, y));
        for (let k = 1; k < panels; k++) b.beam(deck[k], bottom[k - 1], 'wood');
        for (let k = 0; k < bottom.length - 1; k++) b.beam(bottom[k], bottom[k + 1], 'wood');
        b.beam(0, bottom[0], 'wood'); b.beam(1, bottom[bottom.length - 1], 'wood');
      }
      if (!b.valid) continue;
      const structure = b.structure();
      out.push({ structure, cost: structureCost(structure), why: `${panels} panneaux ${cable}${hold ? ' + treillis bois' : ''}` });
    }
  }
  return out;
}

function suspensionCandidates(t: Template): Candidate[] {
  const spec = specOf(t);
  const out: Candidate[] = [];
  const gap = t.x1 - t.x0;
  const top = t.towerTop!;
  const towerLeft = spec.anchors.length - 2, towerRight = spec.anchors.length - 1;
  const hangers: MaterialId[] = (['cable', 'rope'] as MaterialId[]);
  for (let panels = 4; panels <= 12; panels++) {
    const P = gap / panels;
    if (!Number.isInteger(P) || P % 20 !== 0 || P > maxLen('road')) continue;
    for (const sag of [80, 100, 120, 140, 160]) for (const endDrop of [40, 60, 80]) for (const hanger of hangers) for (const stiff of [false, true]) {
      const b = new Builder(spec.anchors);
      const deck = [0], rope: number[] = [];
      for (let k = 1; k < panels; k++) deck.push(b.add(t.x0 + k * P, t.deckY));
      deck.push(1);
      for (let k = 0; k < panels; k++) b.beam(deck[k], deck[k + 1], 'road');
      for (let k = 1; k < panels; k++) {
        const u = (2 * k) / panels - 1;
        const y = round20(top + endDrop + (sag - endDrop) * (1 - u * u));
        rope.push(b.add(t.x0 + k * P, Math.min(y, t.deckY - 40)));
      }
      const chain = [towerLeft, ...rope, towerRight];
      for (let k = 0; k < chain.length - 1; k++) b.beam(chain[k], chain[k + 1], 'rope');
      for (let k = 1; k < panels; k++) b.beam(rope[k - 1], deck[k], hanger);
      if (stiff) for (let k = 1; k < panels - 1; k++) b.beam(deck[k], deck[k + 1], 'steel');
      if (!b.valid) continue;
      const structure = b.structure();
      out.push({ structure, cost: structureCost(structure), why: `${panels} panneaux, flèche ${sag}/${endDrop}, suspentes ${hanger}${stiff ? ' raidies' : ''}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Recherche

function evaluate(t: Template, structure: Structure): { ok: boolean; ratio: number; reason: string } {
  const spec = { ...specOf(t), budget: 9999 };
  const level = deriveLevel(spec);
  const sim = new BridgeSim(level, structure);
  let breaks = 0;
  for (let i = 0; i < 40 / FRAME_DT && sim.status === 'running'; i++) {
    sim.step();
    breaks += sim.events.splice(0).filter((event) => event.type === 'break').length;
  }
  const limit = t.maxRatio ?? 0.74; // sous 75 % : la troisième étoile reste atteignable
  if (sim.status !== 'won') return { ok: false, ratio: sim.maxRatio, reason: sim.status };
  if (breaks > 0) return { ok: false, ratio: sim.maxRatio, reason: 'poutres cassées' };
  if (sim.maxRatio > limit) return { ok: false, ratio: sim.maxRatio, reason: `contrainte ${sim.maxRatio.toFixed(2)}` };
  return { ok: true, ratio: sim.maxRatio, reason: '' };
}

function hitsShip(t: Template, structure: Structure): boolean {
  const spec = specOf(t);
  return (t.events ?? []).some((event) => {
    const outline = shipOutline(event.shipType, shipChannelX(spec, event), t.waterY);
    return structure.beams.some((beam) => segmentHitsConvex(structure.nodes[beam.a], structure.nodes[beam.b], outline));
  });
}

function solve(t: Template): { structure: Structure; cost: number; ratio: number; why: string; tried: number } | null {
  const candidates = (t.family === 'truss' ? trussCandidates(t) : t.family === 'stay' ? stayCandidates(t) : suspensionCandidates(t))
    .filter((c) => !hitsShip(t, c.structure))
    .sort((a, b) => a.cost - b.cost);
  let tried = 0;
  for (const c of candidates) {
    tried++;
    const r = evaluate(t, c.structure);
    if (r.ok) return { structure: c.structure, cost: c.cost, ratio: r.ratio, why: c.why, tried };
    if (process.env.DEBUG && tried <= 12) console.log(`   ${t.id} essai ${tried} : ${c.why} ${Math.round(c.cost)} € → ${r.reason} (${r.ratio.toFixed(2)})`);
  }
  if (process.env.DEBUG) console.log(`   ${t.id} : ${candidates.length} candidats`);
  return null;
}

// ---------------------------------------------------------------------------------------------

const only = process.argv.slice(2).map(Number).filter(Number.isFinite);
const nodes: Record<string, unknown>[] = [];
const solutions: Record<string, Structure> = {};
let failures = 0;
for (const t of TEMPLATES) {
  if (only.length && !only.includes(t.id)) continue;
  const result = solve(t);
  if (!result) { console.log(`✖ ${t.id} ${t.name} : aucun pont de référence trouvé`); failures++; continue; }
  const budget = Math.min(9990, Math.max(100, Math.ceil((result.cost * t.margin) / 10) * 10));
  const spec = { ...specOf(t), budget };
  const parsed = parseSpec({ ...spec, solution: result.structure });
  if ('error' in parsed) { console.log(`✖ ${t.id} ${t.name} : ${parsed.error}`); failures++; continue; }
  console.log(`✔ ${t.id} ${t.name} : ${Math.round(result.cost)} € → budget ${budget} € (contrainte ${result.ratio.toFixed(2)}, ${result.why}, ${result.tried} essais)`);
  solutions[String(t.id)] = result.structure;
  nodes.push({
    tag: 'bridge_level', id: t.id, label: String(t.id), name: t.name, hint: t.hint, budget, car: t.car,
    x0: t.x0, x1: t.x1, deckY: t.deckY, waterY: t.waterY, materials: t.materials.join(','),
    children: [
      ...spec.anchors.map((a) => ({ tag: 'anchor', ...a })),
      ...spec.towers.map((tower) => ({ tag: 'tower', ...tower })),
      ...spec.islands.map((island) => ({ tag: 'island', ...island })),
      ...(t.events ?? []).map((event) => ({ tag: 'event', ...event })),
    ],
  });
}
if (!only.length) {
  if (failures) { console.error(`${failures} niveau(x) sans solution : rien n'est écrit.`); process.exit(1); }
  const source = JSON.stringify(nodes, null, 2).replace(/"(name|hint)": ("(?:[^"\\]|\\.)*")/g, '"$1": _($2)') + '\n';
  writeFileSync('content/levels_campagne.mwl', source);
  writeFileSync('test/fixtures/campaign-solutions.json', JSON.stringify(solutions, null, 1) + '\n');
  console.log(`content/levels_campagne.mwl : ${nodes.length} niveaux ; test/fixtures/campaign-solutions.json`);
}
void CARS; void ISLAND_HALF;
