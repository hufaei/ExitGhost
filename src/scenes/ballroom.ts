import type { SceneSource } from '../sim/scene';

// # structural wall, + erasable partition, . floor, c crowd zone, E exit.
// Six parlours (north and south) open into the hall; the hall funnels through the
// grand door in the east wall into a foyer and the single exit.
export const ballroom: SceneSource = {
  id: 'ballroom',
  name: 'Masquerade Ballroom',
  defaultGhosts: 200,
  exits: { A: { minCells: 2, maxCells: 8 } },
  noiseBand: 0.08,
  map: `
################################################################
#...............#..............#...............+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#+++++++..+++++++++++++..+++++++++++++..++++++++...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.cccccccccccc##cccccccccccccc##ccccccccccccccc+...............#
#.cccccccccccc##cccccccccccccc##ccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............E
#.ccccccccccccccccccccccccccccccccccccccccccccc................E
#.ccccccccccccccccccccccccccccccccccccccccccccc................E
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............E
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.cccccccccccc##cccccccccccccc##ccccccccccccccc+...............#
#.cccccccccccc##cccccccccccccc##ccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#.ccccccccccccccccccccccccccccccccccccccccccccc+...............#
#+++++++..+++++++++++++..+++++++++++++..++++++++...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#.cccccccccccccc#cccccccccccccc#ccccccccccccccc+...............#
#...............#..............#...............+...............#
################################################################
`,
};
