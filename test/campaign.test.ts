// La campagne (ids 10 à 36, content/levels_campagne.mwl) : chaque niveau a un pont de référence qui le gagne dans
// le budget et que l'éditeur permettrait de construire. Les ponts sont dans test/fixtures/campaign-solutions.json
// (npm run campaign les recalcule) : ils n'embarquent pas dans la page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BridgeSim, FRAME_DT, structureCost, type Structure } from '../src/physics.ts';
import { BUILTIN_SPECS } from '../src/levels.ts';
import { deriveLevel, isSolid, isInsideWorld, parseSpec } from '../src/level.ts';
import { MATERIALS } from '../src/data.ts';
import { rateAttempt } from '../src/progress.ts';
import { shipChannelX, shipOutline, segmentHitsConvex } from '../src/ship.ts';
import { SCENARIOS_PER_BIOME } from '../src/biomes.ts';

const solutions = JSON.parse(readFileSync(new URL('./fixtures/campaign-solutions.json', import.meta.url), 'utf8')) as Record<string, Structure>;
const campaign = BUILTIN_SPECS.filter((spec) => spec.id >= 10);

function play(spec: (typeof campaign)[number], structure: Structure) {
  const sim = new BridgeSim(deriveLevel(spec), structure);
  let breaks = 0;
  for (let i = 0; i < 40 / FRAME_DT && sim.status === 'running'; i++) {
    sim.step();
    breaks += sim.events.splice(0).filter((event) => event.type === 'break').length;
  }
  return { status: sim.status, maxRatio: sim.maxRatio, breaks };
}

test('la campagne suit les neuf premiers niveaux : 27 niveaux en chapitres de trois, ids 10 à 36', () => {
  assert.equal(campaign.length, 27);
  assert.deepEqual(campaign.map((spec) => spec.id), Array.from({ length: 27 }, (_, i) => 10 + i));
  assert.deepEqual(BUILTIN_SPECS.slice(0, 9).map((spec) => spec.id), [1, 8, 2, 3, 4, 5, 6, 7, 9], 'les neuf premiers niveaux ne changent pas');
  assert.equal(BUILTIN_SPECS.length % SCENARIOS_PER_BIOME, 0, 'les groupes de biomes tombent juste');
  assert.equal(new Set(BUILTIN_SPECS.map((spec) => spec.id)).size, BUILTIN_SPECS.length);
  for (const spec of BUILTIN_SPECS) assert.ok(spec.id < 301 || spec.id > 310, 'les ids 301-310 ont porté des étoiles : on ne les réutilise pas');
});

for (const spec of campaign) {
  test(`campagne ${spec.id} « ${spec.name} » : le pont de référence gagne dans le budget, et il est constructible`, () => {
    const solution = solutions[String(spec.id)];
    assert.ok(solution, 'pont de référence manquant : npm run campaign');
    const level = deriveLevel(spec);

    const result = play(spec, solution);
    assert.equal(result.status, 'won');
    assert.equal(result.breaks, 0, 'aucune poutre cassée');
    const cost = structureCost(solution);
    const rating = rateAttempt({ won: true, cost, budget: spec.budget, maxRatio: result.maxRatio });
    assert.ok(cost <= spec.budget, `${Math.round(cost)} € dans ${spec.budget} €`);
    assert.ok(rating.budgetOk, 'au moins la deuxième étoile est atteignable : 20 % du budget reste');

    // règles de l'éditeur : un pont que le jeu ne laisserait pas construire n'est pas une solution
    const anchors = level.anchors;
    anchors.forEach((anchor, i) => assert.deepEqual([solution.nodes[i].x, solution.nodes[i].y, solution.nodes[i].fixed], [anchor.x, anchor.y, true], 'les ancrages ouvrent la structure'));
    assert.ok(solution.nodes.length <= 200 && solution.beams.length <= 400);
    solution.nodes.slice(anchors.length).forEach((node) => {
      assert.ok(!node.fixed);
      assert.ok(node.x % 20 === 0 && node.y % 20 === 0, `nœud (${node.x}, ${node.y}) sur la grille`);
      assert.ok(isInsideWorld(level, node), `nœud (${node.x}, ${node.y}) dans le monde`);
      assert.ok(!isSolid(level, node), `nœud (${node.x}, ${node.y}) hors de la roche`);
    });
    const seen = new Set<string>();
    for (const beam of solution.beams) {
      assert.ok(spec.materials.includes(beam.mat), `${beam.mat} n’est pas disponible`);
      const a = solution.nodes[beam.a], b = solution.nodes[beam.b];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= MATERIALS[beam.mat].maxLen + 1e-9, `poutre ${beam.mat} trop longue`);
      const key = [beam.a, beam.b].sort((x, y) => x - y).join('-');
      assert.ok(!seen.has(key), 'poutre en double');
      seen.add(key);
    }

    // le niveau lui-même se laisse importer tel quel, et son gabarit laisse un passage à la référence
    assert.ok('spec' in parseSpec({ ...spec, solution }), 'le niveau et sa solution passent la validation');
    for (const event of spec.events ?? []) {
      const outline = shipOutline(event.shipType, shipChannelX(spec, event), spec.waterY);
      assert.ok(!solution.beams.some((beam) => segmentHitsConvex(solution.nodes[beam.a], solution.nodes[beam.b], outline)), 'la référence évite le gabarit');
    }
  });
}

test('la difficulté monte : la marge de budget (budget / pont de référence) se resserre de chapitre en chapitre', () => {
  const margins = campaign.map((spec) => spec.budget / structureCost(solutions[String(spec.id)]));
  const chapters = Array.from({ length: 9 }, (_, i) => margins.slice(i * 3, i * 3 + 3).reduce((a, b) => a + b, 0) / 3);
  assert.ok(chapters[0] > chapters[8] + 0.4, `${chapters[0].toFixed(2)} → ${chapters[8].toFixed(2)}`);
  for (let i = 1; i < chapters.length; i++) assert.ok(chapters[i] <= chapters[i - 1] + 0.1, `chapitre ${i + 1} : ${chapters[i].toFixed(2)} après ${chapters[i - 1].toFixed(2)}`);
  assert.ok(Math.min(...margins) >= 1.25, 'toujours de quoi décrocher la deuxième étoile avec la référence');
});

test('les chapitres introduisent une idée chacun : navires, îlots, haubans et suspension', () => {
  const has = (from: number, to: number, test: (spec: (typeof campaign)[number]) => boolean) => campaign.filter((spec) => spec.id >= from && spec.id <= to).some(test);
  assert.ok(has(16, 18, (spec) => spec.islands.length > 0), 'chapitre 3 : îlots');
  assert.ok(has(19, 21, (spec) => (spec.events?.length ?? 0) > 0), 'chapitre 4 : navires');
  assert.ok(has(22, 24, (spec) => spec.towers.length > 0 && spec.materials.includes('cable')), 'chapitre 5 : haubans');
  assert.ok(has(25, 27, (spec) => spec.materials.includes('rope')), 'chapitre 6 : suspension');
  assert.ok(has(31, 33, (spec) => spec.islands.length > 0 && (spec.events?.length ?? 0) > 0), 'chapitre 8 : navires et îlots');
});
