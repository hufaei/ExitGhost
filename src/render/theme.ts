/** How a venue dresses its erasable walls. Structural walls are always bone. */
export interface Theme {
  partition: string; // ink colour of erasable walls
  partitionFill: string;
  partitionName: string; // used in the UI text
  leafy: boolean; // draw hedge leaves instead of plain planks
}

const PLANKS: Theme = { partition: '#ff9a2e', partitionFill: 'rgba(255,154,46,0.15)', partitionName: 'orange planks', leafy: false };
const HEDGES: Theme = { partition: '#8fe05a', partitionFill: 'rgba(60,120,40,0.34)', partitionName: 'green hedges', leafy: true };

export function themeFor(sceneId: string): Theme {
  return sceneId === 'maze' ? HEDGES : PLANKS;
}
