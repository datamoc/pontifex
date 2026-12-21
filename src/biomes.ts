/** Ambiances visuelles : aucune incidence sur la physique du scénario. */
export interface Biome {
  id: string;
  name: string;
  scenery: readonly string[];
  animals: readonly string[];
  flyingBirds: readonly string[];
  sky: [string, string, string];
  rock: number;
  ground: number;
}

export const BIOMES: readonly Biome[] = [
  {
    id: 'euro_country', name: 'Campagne',
    scenery: ['oak', 'poplar', 'hedge', 'farmhouse', 'haystack'],
    animals: ['euro_country/sheep', 'euro_country/cow'],
    flyingBirds: ['common/bird_swallow'],
    sky: ['#2f7fc4', '#8cc8ec', '#d6eef8'], rock: 0x6b5a48, ground: 0x4d7c0f,
  },
  {
    id: 'euro_city', name: 'Ville',
    scenery: ['haussmann', 'half_timbered', 'canal_house', 'gas_lamp', 'bench', 'kiosk'],
    animals: ['euro_city/pigeon'],
    flyingBirds: ['euro_city/gull'],
    sky: ['#647da1', '#b2c9de', '#e5edf4'], rock: 0x78716c, ground: 0x94a3b8,
  },
  {
    id: 'mountain', name: 'Montagne',
    scenery: ['spruce_tall', 'spruce_snow', 'chalet', 'boulder', 'meadow_tuft'],
    animals: ['mountain/ibex', 'mountain/marmot'],
    flyingBirds: ['mountain/eagle'],
    sky: ['#3776b6', '#aed8f0', '#f0f9ff'], rock: 0x64748b, ground: 0xcbd5e1,
  },
  {
    id: 'desert', name: 'Désert',
    scenery: ['saguaro', 'date_palm', 'adobe_house', 'agave', 'dry_shrub', 'prickly_pear'],
    animals: ['desert/camel', 'desert/lizard', 'desert/vulture'],
    flyingBirds: [],
    sky: ['#498fbd', '#edcc9b', '#fff1cf'], rock: 0xb77945, ground: 0xe9c46a,
  },
  {
    id: 'arctic', name: 'Arctique',
    scenery: ['igloo', 'ice_blocks'],
    animals: ['arctic/penguin'],
    flyingBirds: [],
    sky: ['#497da0', '#b3deef', '#effaff'], rock: 0x94b8cb, ground: 0xf0f9ff,
  },
  {
    id: 'tropical', name: 'Tropical',
    scenery: ['palm_coconut', 'bamboo', 'giant_fern', 'palm_hut'],
    animals: ['tropical/toucan'],
    flyingBirds: [],
    sky: ['#168aad', '#76d7dc', '#d9f7dc'], rock: 0x647348, ground: 0x15803d,
  },
  {
    id: 'harbour', name: 'Port',
    scenery: ['port_crane', 'container_pile', 'warehouse', 'silo', 'radio_mast'],
    animals: ['common/bird_seagull_perched'],
    flyingBirds: ['euro_city/gull'],
    sky: ['#58758b', '#a9bfcc', '#e1e8ed'], rock: 0x6b7280, ground: 0x9ca3af,
  },
  {
    id: 'volcanic', name: 'Volcanique',
    scenery: ['basalt_columns', 'lava_rock', 'smoking_vent'],
    animals: [],
    flyingBirds: ['common/bird_crow'],
    sky: ['#392e48', '#98665d', '#edb590'], rock: 0x44403c, ground: 0x78716c,
  },
  {
    id: 'cyberpunk', name: 'Cyberpunk',
    scenery: ['neon_tower', 'pagoda_tech', 'street_lamp', 'vending_machine', 'container_stack'],
    animals: [],
    flyingBirds: ['cyberpunk/robo_bird'],
    sky: ['#171331', '#3c285b', '#835273'], rock: 0x334155, ground: 0x64748b,
  },
];

/** Nombre de scénarios consécutifs qui partagent la même ambiance. */
export const SCENARIOS_PER_BIOME = 3;

/**
 * Un biome tiré au hasard par groupe de scénarios consécutifs, puis mémorisé : revenir à un scénario du groupe
 * retrouve le même décor. Deux groupes ne partagent un biome qu'une fois les neuf épuisés.
 */
export class GroupBiomes {
  private readonly chosen = new Map<number, Biome>();

  forLevel(index: number, rng: () => number = Math.random): Biome {
    const group = Math.floor(index / SCENARIOS_PER_BIOME);
    let biome = this.chosen.get(group);
    if (!biome) {
      const used = new Set(this.chosen.values());
      const free = BIOMES.filter((candidate) => !used.has(candidate));
      const pool = free.length ? free : BIOMES;
      biome = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
      this.chosen.set(group, biome);
    }
    return biome;
  }

  /** Oublie les tirages : le prochain scénario de chaque groupe retire au sort. */
  clear(): void {
    this.chosen.clear();
  }
}

export const BIOME_FILES = [...new Set(BIOMES.flatMap((biome) => [
  ...biome.scenery.map((name) => `${biome.id}/${name}.svg`),
  ...['bg_far', 'bg_mid', 'bg_near'].map((name) => `${biome.id}/${name}.svg`),
  ...biome.flyingBirds.map((name) => `${name}.svg`),
  ...biome.animals.map((name) => `${name}.svg`),
]))];
