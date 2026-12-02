import { createRaster } from './ascii-mesh';
import { stillPose, type DisplayMode, type Pose } from './ascii-model';

// Sparse punctuation gives way to the heavier strokes of the casting.
const glyphs = [' ', '.', "'", ':', '/', '=', 'H', 'M'] as const;
const threshold = [
  12, 4, 14, 6,
  0, 8, 2, 10,
  15, 7, 13, 5,
  3, 11, 1, 9,
];
const DITHER_LEVELS = 4;

export function sizeAsciiCanvas(width: number, height: number, devicePixelRatio: number, mobile: boolean) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;

  const columns = Math.min(mobile ? 56 : 96, Math.max(16, Math.floor(width / (mobile ? 7.8 : 8.3))));
  const rows = Math.floor(columns / 2);
  const dpr = Math.min(2, Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1);
  const tileWidth = Math.max(1, Math.floor(Math.min(width * dpr, 1440) / columns));
  const tileHeight = Math.max(1, Math.floor(Math.min(height * dpr, 1040) / rows));
  return { columns, rows, tileWidth, tileHeight, fps: mobile ? 20 : 24 };
}

export type DisplaySize = NonNullable<ReturnType<typeof sizeAsciiCanvas>>;

function asciiLevel(light: number) {
  return Math.min(glyphs.length - 1, Math.round(light * (glyphs.length - 1)));
}

function ditherLevel(light: number, column: number, row: number) {
  const value = light * DITHER_LEVELS;
  const cutoff = (threshold[(row & 3) * 4 + (column & 3)] + 0.5) / 16;
  return Math.min(DITHER_LEVELS, Math.floor(value + cutoff));
}

function staticImage(mode: DisplayMode) {
  const raster = createRaster(44, 22);
  raster.render(stillPose('idle'));

  return Array.from({ length: raster.rows }, (_, row) => {
    let line = '';
    for (let column = 0; column < raster.columns; column++) {
      const cell = row * raster.columns + column;
      const light = raster.depth[cell] ? raster.light[cell] : 0;
      line += mode === 'ascii' ? glyphs[asciiLevel(light)] : [' ', '·', '▪', '▪', '■'][ditherLevel(light, column, row)];
    }
    return line;
  }).join('\n');
}

export const staticImages = { ascii: staticImage('ascii'), dither: staticImage('dither') };

export type Ink = { blue: string; ivory: string; orange: string };

const bodyMix = [0, 0, 0, 0, 0, 0.32, 0.71, 1];
const bodyOpacity = [0, 0.57, 0.75, 0.90, 1, 1, 1, 1];
const ditherMix = [0, 0, 0.16, 0.55, 1];
const atlasRows = 7;
const asciiColumns = glyphs.length - 1;
const atlasColumns = asciiColumns + DITHER_LEVELS;

export function createDisplay(context: CanvasRenderingContext2D, size: DisplaySize, ink: Ink) {
  const { columns, rows, tileWidth, tileHeight } = size;
  const canvas = context.canvas;
  const atlas = canvas.ownerDocument.createElement('canvas');
  atlas.width = tileWidth * atlasColumns;
  atlas.height = tileHeight * atlasRows;
  const atlasContext = atlas.getContext('2d');
  if (!atlasContext) return null;
  const sprites = atlasContext;

  const gap = Math.round(tileWidth * 0.17);
  const dot = Math.max(1, Math.min(tileWidth, tileHeight) - gap);
  sprites.font = Math.max(1, Math.floor(Math.min(tileWidth / 0.61, tileHeight * 0.98))) + 'px ui-monospace, monospace';
  sprites.textAlign = 'center';
  sprites.textBaseline = 'middle';

  function sprite(column: number, row: number, blend: number, alpha: number, accent: string, glyph?: string) {
    const x = (column + 0.5) * tileWidth;
    const y = (row + 0.5) * tileHeight;
    const percent = Math.round(blend * 100);
    const color = percent === 0 ? ink.blue : percent === 100 ? accent
      : 'color-mix(in srgb, ' + ink.blue + ' ' + (100 - percent) + '%, ' + accent + ')';
    sprites.fillStyle = color;
    sprites.globalAlpha = alpha;
    if (glyph) sprites.fillText(glyph, x, y);
    else sprites.fillRect(Math.floor(x - dot / 2), Math.floor(y - dot / 2), dot, dot);
  }

  for (let row = 0; row < atlasRows; row++) {
    const accent = row > 3 ? ink.orange : ink.ivory;
    const accentMix = row > 3 ? (row - 3) / 3 : 0.22 + (row - 1) * 0.39;
    for (let level = 1; level < glyphs.length; level++) {
      const blend = row ? accentMix : bodyMix[level];
      sprite(level - 1, row, blend, row ? 1 : bodyOpacity[level], accent, glyphs[level]);
    }
    for (let level = 1; level <= DITHER_LEVELS; level++) {
      sprite(asciiColumns + level - 1, row, row ? accentMix : ditherMix[level], level === 1 ? 0.55 : 1, accent);
    }
  }
  const grid = createRaster(columns, rows, tileWidth / tileHeight);
  canvas.width = columns * tileWidth;
  canvas.height = rows * tileHeight;

  return {
    draw(pose: Pose, mode: DisplayMode) {
      grid.render(pose);
      context.clearRect(0, 0, canvas.width, canvas.height);
      const ascii = mode === 'ascii';
      const ivory = Math.round(pose.ivory * 2);
      const warmth = Math.round(pose.warmth * 3);
      const opticRow = warmth ? 3 + warmth : 1 + ivory;
      for (let row = 0, y = 0, cell = 0; row < rows; row++, y += tileHeight) {
        for (let column = 0, x = 0; column < columns; column++, x += tileWidth, cell++) {
          if (!grid.depth[cell]) continue;
          const light = grid.light[cell];
          const level = ascii ? asciiLevel(light) : ditherLevel(light, column, row);
          if (!level) continue;
          const sourceX = ((ascii ? 0 : asciiColumns) + level - 1) * tileWidth;
          const sourceY = grid.optics[cell] ? opticRow * tileHeight : 0;
          context.drawImage(atlas, sourceX, sourceY, tileWidth, tileHeight, x, y, tileWidth, tileHeight);
        }
      }
    },
  };
}
