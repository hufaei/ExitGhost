import type { SceneSource } from '../sim/scene';

// # structural wall, + erasable partition, . floor, c crowd zone, E exit.
// A manor full of hedges. Exit A is close, behind a vestibule door. Exit B is at the
// end of a long serpentine corridor, so nearly everyone queues for A.
export const maze: SceneSource = {
  id: 'maze',
  name: 'Haunted Maze',
  defaultGhosts: 300,
  exits: { A: { minCells: 2, maxCells: 8 }, B: { minCells: 2, maxCells: 8 } },
  noiseBand: 0.06,
  map: `
########EEEE####################################################
#............................................#.................#
#............................................#.................#
#............................................#.................#
#............................................#.................#
#............................................#.................#
#............................................#.................#
#++++++++..++++++++++++++++++++++++++++++++++#.................#
#cccccccccccccccccccccccccccccccccccccccccccc..................#
#cccccccccccccccccccccccccccccccccccccccccccc..................#
#cccccccccccccccccccccccccccccccccccccccccccc..................#
#cccccccccccccccccccccccccccccccccccccccccccc..................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#++++++++++++++++++++++++++++++cccccccccccccc#++++++++++++++...#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#...++++++++++++++#
#ccccccccccccc+++++++++++++++++++++++++++++++#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#++++++++++++++...#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#++++++++++++++++++++++++++++++cccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#...++++++++++++++#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
#cccccccccccccccccccccccccccccccccccccccccccc#.................#
####################################################EEEE########
`,
};
