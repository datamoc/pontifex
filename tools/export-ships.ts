// Écrit la vue de face de chaque navire en SVG, depuis la géométrie du jeu (`src/ship-art.ts`) :
// `npm run gen:ships` met à jour assets/common/ship_<type>_front.svg. Le test `ships` vérifie qu'ils restent à jour.
import { writeFileSync } from 'node:fs';
import { SHIPS, type ShipType } from '../src/data.ts';
import { shipSvg } from '../src/ship-art.ts';

for (const type of Object.keys(SHIPS) as ShipType[]) {
  const file = `assets/common/ship_${type}_front.svg`;
  writeFileSync(file, shipSvg(type));
  const { name, beam, height } = SHIPS[type];
  console.log(`${file} : ${name} ${beam / 10} × ${height / 10} m`);
}
