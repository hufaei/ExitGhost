import { parseScene, type Scene, type SceneSource } from '../sim/scene';
import { ballroom } from './ballroom';
import { maze } from './maze';

export const SCENE_SOURCES: SceneSource[] = [ballroom, maze];

function load(src: SceneSource): Scene {
  const r = parseScene(src);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

/** Parsed preset scenes, in picker order. Throws at load time if a preset is invalid. */
export const SCENES: Scene[] = SCENE_SOURCES.map(load);

export function sceneById(id: string): Scene | undefined {
  return SCENES.find((s) => s.id === id);
}
