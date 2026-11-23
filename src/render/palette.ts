// The Halloween palette. Every colour carries meaning:
// bone = structural wall, pumpkin/hedge = erasable wall, witch purple = your wall,
// witchfire green = exits and the open way out, blood red = a jam, ghost colour = how squeezed a spirit is.
export const BG = '#0d0a14';
export const BG_GLOW = '#1c1230';
export const FLOOR = 'rgba(24,16,40,0.88)';
export const GRID_MINOR = 'rgba(160,130,210,0.07)';
export const GRID_MAJOR = 'rgba(160,130,210,0.17)';
export const INK_STRUCTURAL = '#e9e1cd';
export const INK_USER = '#b98cff';
export const CROWD_EDGE = 'rgba(190,160,235,0.5)';
export const CROWD_FILL = 'rgba(150,110,210,0.05)';
export const PORTAL = '#5dff9a';
export const FLOW = 'rgba(125,255,200,0.30)';
export const FLOW_DENSE = 'rgba(125,255,200,0.07)';
export const CRIMSON = '255,64,88';
export const TEXT = '#efe6ff';
export const TEXT_DIM = '#a695c4';
export const WEB = 'rgba(235,225,255,0.28)';

/** Ghost colour ramp: calm ectoplasm, then candle yellow, pumpkin orange, and blood red as they are squeezed. */
export const GHOST_RAMP: [number, number, number][] = [
  [226, 255, 240],
  [232, 255, 214],
  [246, 250, 180],
  [255, 232, 150],
  [255, 200, 110],
  [255, 160, 70],
  [255, 118, 62],
  [255, 80, 70],
  [255, 52, 80],
];
