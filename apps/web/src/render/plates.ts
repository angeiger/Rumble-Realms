/** Where the rendered plate of an arena lies on the screen. Pure geometry, no Pixi. */
import { GRID_COLS, GRID_ROWS } from '@rumble-realms/engine';
import type { ArenaPlate } from './artManifest.ts';
import type { FieldLayout } from './layout.ts';

export interface PlateBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The field lies exactly in the middle of the plate, so its grid falls onto that of the layout. */
export function plateBox(
  plate: Pick<ArenaPlate, 'cols' | 'rows'>,
  { left, top, cell }: Pick<FieldLayout, 'left' | 'top' | 'cell'>,
): PlateBox {
  return {
    left: left - ((plate.cols - GRID_COLS) / 2) * cell,
    top: top - ((plate.rows - GRID_ROWS) / 2) * cell,
    width: plate.cols * cell,
    height: plate.rows * cell,
  };
}

export function hexColor(color: string): number {
  return Number.parseInt(color.slice(1), 16);
}
