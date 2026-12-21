// Géométrie du navire vu de face : une seule description, lue par le rendu Pixi (`art.ts`) et par l'export SVG
// (`tools/export-ships.ts`), pour qu'un dessin exporté ne puisse pas diverger de celui affiché dans le jeu.
// Repère : origine au milieu de la ligne d'eau, y négatif vers le haut (comme le reste du monde), 10 px = 1 m.
import { SHIPS, SHIP_DRAFT, type ShipType } from './data.ts';

export interface ShipPoint { x: number; y: number }
/** Couleur du jeu (0xRRGGBB) et opacité éventuelle. */
export interface ShipPaint { color: number; alpha?: number }
export interface ShipEdge { width: number; color: number }

export type ShipPart = { fill: ShipPaint; stroke?: ShipEdge } & (
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'poly'; points: readonly ShipPoint[] }
);

/**
 * Les formes du navire, dans l'ordre de dessin : voile, mât et coque pour le voilier ; coque, pavois, château,
 * hublots et containers pour les cargos. Tout ce qui descend sous la ligne d'eau fait `SHIP_DRAFT`.
 */
export function shipParts(type: ShipType): ShipPart[] {
  const { beam: b, height: h, profile } = SHIPS[type];
  if (profile === 'triangle') {
    const hullTop = -h * 0.2;
    return [
      {
        kind: 'poly',
        points: [{ x: 0, y: -h }, { x: b / 2, y: hullTop }, { x: -b / 2, y: hullTop }],
        fill: { color: 0xf8fafc },
        stroke: { width: 1.5, color: 0x94a3b8 },
      },
      { kind: 'rect', x: -1, y: -h - 4, w: 2, h: h + 4, fill: { color: 0x475569 } },
      {
        kind: 'rect',
        x: -b * 0.3,
        y: hullTop,
        w: b * 0.6,
        h: -hullTop + SHIP_DRAFT,
        fill: { color: 0x1e3a8a },
        stroke: { width: 1, color: 0x0f172a },
      },
    ];
  }
  const hullTop = -h * 0.45;
  const parts: ShipPart[] = [
    {
      kind: 'rect',
      x: -b / 2,
      y: hullTop,
      w: b,
      h: -hullTop + SHIP_DRAFT,
      fill: { color: 0x9a3412 },
      stroke: { width: 1.5, color: 0x431407 },
    },
    { kind: 'rect', x: -b / 2, y: hullTop, w: b, h: 4, fill: { color: 0x1f2937 } },
    {
      kind: 'rect',
      x: -b * 0.17,
      y: -h,
      w: b * 0.34,
      h: h + hullTop,
      fill: { color: 0xf1f5f9 },
      stroke: { width: 1, color: 0x64748b },
    },
  ];
  for (let i = 0; i < 3; i++) {
    parts.push({ kind: 'rect', x: -b * 0.12 + i * b * 0.09, y: -h * 0.9, w: b * 0.05, h: h * 0.14, fill: { color: 0x0ea5e9 } });
  }
  const containers = [0x2563eb, 0xdc2626, 0x16a34a];
  for (const side of [-1, 1]) {
    parts.push({
      kind: 'rect',
      x: side < 0 ? -b / 2 + 3 : b * 0.17 + 3,
      y: hullTop - h * 0.3,
      w: b * 0.3,
      h: h * 0.3,
      fill: { color: containers[side < 0 ? 0 : 1] },
    });
  }
  parts.push({ kind: 'rect', x: -b / 2, y: -2, w: b, h: 3, fill: { color: 0xffffff, alpha: 0.55 } });
  if (b > 100) parts.push({ kind: 'rect', x: -b * 0.4, y: hullTop - h * 0.6, w: b * 0.22, h: h * 0.3, fill: { color: containers[2] } });
  return parts;
}

/** Boîte englobante du dessin, traits compris, avec une marge de 2 px pour le SVG. */
export function shipBounds(type: ShipType): { x: number; y: number; w: number; h: number } {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const part of shipParts(type)) {
    const edge = (part.stroke?.width ?? 0) / 2;
    const xs = part.kind === 'rect' ? [part.x, part.x + part.w] : part.points.map((p) => p.x);
    const ys = part.kind === 'rect' ? [part.y, part.y + part.h] : part.points.map((p) => p.y);
    left = Math.min(left, ...xs) - edge;
    right = Math.max(right, ...xs) + edge;
    top = Math.min(top, ...ys) - edge;
    bottom = Math.max(bottom, ...ys) + edge;
  }
  const margin = 2;
  return {
    x: Math.round((left - margin) * 100) / 100,
    y: Math.round((top - margin) * 100) / 100,
    w: Math.round((right - left + 2 * margin) * 100) / 100,
    h: Math.round((bottom - top + 2 * margin) * 100) / 100,
  };
}

const num = (value: number): string => String(Math.round(value * 100) / 100);
const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** Le même dessin en SVG autonome (1 unité = 1 px du jeu ; la ligne d'eau est à y = 0). */
export function shipSvg(type: ShipType): string {
  const def = SHIPS[type];
  const box = shipBounds(type);
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(box.x)} ${num(box.y)} ${num(box.w)} ${num(box.h)}" width="${num(box.w)}" height="${num(box.h)}">`,
    `  <title>${def.name} vu de face — gabarit ${num(def.beam / 10)} × ${num(def.height / 10)} m, ligne d'eau à y = 0</title>`,
    '  <!-- généré par npm run gen:ships depuis src/ship-art.ts : ne pas éditer à la main -->',
  ];
  for (const part of shipParts(type)) {
    const paint = `fill="${hex(part.fill.color)}"${part.fill.alpha === undefined ? '' : ` fill-opacity="${num(part.fill.alpha)}"`}`;
    const edge = part.stroke ? ` stroke="${hex(part.stroke.color)}" stroke-width="${num(part.stroke.width)}"` : '';
    const geometry = part.kind === 'rect'
      ? `<rect x="${num(part.x)}" y="${num(part.y)}" width="${num(part.w)}" height="${num(part.h)}"`
      : `<polygon points="${part.points.map((p) => `${num(p.x)},${num(p.y)}`).join(' ')}"`;
    lines.push(`  ${geometry} ${paint}${edge}/>`);
  }
  lines.push('</svg>');
  return `${lines.join('\n')}\n`;
}
