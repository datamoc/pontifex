// Données pures du jeu : matériaux, niveaux. Aucune dépendance au rendu.

import type { MaterialsId, VehiclesSprite } from './generated/catalog.ts';

export type MaterialId = MaterialsId;

export interface MaterialDef {
  id: MaterialId;
  name: string;
  /** € par mètre (1 m = 10 px) */
  cost: number;
  /** longueur maximale d'une poutre, en px */
  maxLen: number;
  color: number;
  /** raideur EA (force) : plus elle est grande, moins la poutre s'étire */
  stiffness: number;
  /** effort de rupture (compression, et traction si `tensionStrength` n'est pas donné) */
  strength: number;
  /** effort de rupture en traction, s'il diffère (la chaussée est bien moins résistante tendue que comprimée) */
  tensionStrength?: number;
  /** masse linéique (par px) */
  density: number;
  isRoad: boolean;
  /** un câble ne travaille qu'en traction */
  tensionOnly: boolean;
  key: string;
}

export { MATERIALS, CARS } from './generated/content.ts';
export const MATERIAL_ORDER: MaterialId[] = ['road', 'wood', 'steel', 'rope', 'cable', 'concrete', 'hydraulics'];

export interface VehicleDef {
  name: string;
  /** masse totale (répartie sur 2 roues) */
  mass: number;
  /** temps du 0 à 100 km/h (s) : il définit la puissance constante du moteur (voir physics.ts) */
  zeroTo100: number;
  width: number;
  height: number;
  /** planche de sprites utilisée (voir art.ts) */
  sprite: VehiclesSprite;
}

export interface Pt { x: number; y: number }

export type ShipType = 'small' | 'medium' | 'large';

/** Un navire descend le canal dans l'axe de la vue : on le voit de face, et son gabarit est la section de sa coque. */
export interface ShipDef {
  name: string;
  /** section de la coque vue de face : un rectangle, ou un triangle (voilure) ; tout ce qui y pénètre casse */
  profile: 'rect' | 'triangle';
  /** largeur du maître-bau (px) */
  beam: number;
  /** hauteur au-dessus de l'eau (px) */
  height: number;
  /** longueur de la coque, le long du canal (px) : elle fixe la durée du passage sous le pont */
  length: number;
  /** vitesse le long du canal (px/s) */
  speed: number;
}

/** enfoncement de la coque sous la ligne d'eau (px) */
export const SHIP_DRAFT = 10;
export const SHIPS: Record<ShipType, ShipDef> = {
  small: { name: 'Voilier', profile: 'triangle', beam: 90, height: 60, length: 80, speed: 60 },
  medium: { name: 'Cargo', profile: 'rect', beam: 135, height: 75, length: 120, speed: 48 },
  large: { name: 'Grand cargo', profile: 'rect', beam: 180, height: 90, length: 160, speed: 40 },
};

/** Événement programmé d'un niveau : un navire arrive à l'heure `time` (s) et passe sous le pont à l'abscisse `x` (milieu du canal par défaut). */
export interface LevelEvent { type: 'ship'; time: number; shipType: ShipType; x?: number }

export interface LevelDef {
  id: number;
  /** numéro affiché (« 1bis ») */
  label: string;
  /** zone du monde cadrée à l'écran (par défaut tout le monde 800×550) */
  view?: { x: number; y: number; w: number; h: number };
  name: string;
  hint: string;
  budget: number;
  vehicle: VehicleDef;
  /** points d'ancrage fixes */
  anchors: Pt[];
  /** hauteur de la route sur les falaises */
  deckY: number;
  /** bord de la falaise gauche / droite (x) : au-delà, le véhicule roule sur le sol */
  x0: number;
  x1: number;
  leftCliff: Pt[];
  rightCliff: Pt[];
  islands: Pt[][];
  /** matériaux disponibles dans ce niveau (introduction progressive) */
  materials: MaterialId[];
  /** pylônes dessinés (les points d'ancrage en haut sont dans `anchors`) */
  towers: { x: number; top: number; base: number }[];
  waterY: number;
  /** navires de passage, triés par `time` */
  events: LevelEvent[];
}

export const WORLD_W = 800;
export const WORLD_H = 550;
export const GRID = 20;

