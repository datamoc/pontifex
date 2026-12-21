// Generated from MWL tables - do not edit by hand.
import { typedRows } from '@datamoc/mwg/mwl';
import type { MwlContentCatalog } from '@datamoc/mwg/mwl';

export const MaterialsIdValues = ["cable","concrete","hydraulics","road","rope","steel","wood"] as const;
export type MaterialsId = typeof MaterialsIdValues[number];

const MaterialsColumns = [{ name: "id", type: "string" }, { name: "name", type: "string" }, { name: "cost", type: "number" }, { name: "maxLen", type: "number" }, { name: "color", type: "number" }, { name: "stiffness", type: "number" }, { name: "strength", type: "number" }, { name: "tensionStrength", type: "number" }, { name: "density", type: "number" }, { name: "isRoad", type: "boolean" }, { name: "tensionOnly", type: "boolean" }, { name: "key", type: "string" }] as const;
export interface MaterialsRow {
	id?: string;
	name?: string;
	cost?: number;
	maxLen?: number;
	color?: number;
	stiffness?: number;
	strength?: number;
	tensionStrength?: number;
	density?: number;
	isRoad?: boolean;
	tensionOnly?: boolean;
	key?: string;
}

/** Typed rows of the `materials` table. */
export function materialsRows(catalog: Pick<MwlContentCatalog, 'tables'>): MaterialsRow[] {
	const table = catalog.tables.find((entry) => entry.id === "materials");
	return typedRows({ columns: MaterialsColumns, rows: table?.rows ?? [] });
}

export const VehiclesIdValues = ["bike","boat","bus","citadine","jeep1","jeep2","train"] as const;
export type VehiclesId = typeof VehiclesIdValues[number];

export const VehiclesSpriteValues = ["bike","boat","bus","citadine","jeep1","jeep2","train"] as const;
export type VehiclesSprite = typeof VehiclesSpriteValues[number];

const VehiclesColumns = [{ name: "id", type: "string" }, { name: "name", type: "string" }, { name: "sprite", type: "string" }, { name: "mass", type: "number" }, { name: "zeroTo100", type: "number" }, { name: "width", type: "number" }, { name: "height", type: "number" }] as const;
export interface VehiclesRow {
	id?: string;
	name?: string;
	sprite?: string;
	mass?: number;
	zeroTo100?: number;
	width?: number;
	height?: number;
}

/** Typed rows of the `vehicles` table. */
export function vehiclesRows(catalog: Pick<MwlContentCatalog, 'tables'>): VehiclesRow[] {
	const table = catalog.tables.find((entry) => entry.id === "vehicles");
	return typedRows({ columns: VehiclesColumns, rows: table?.rows ?? [] });
}
