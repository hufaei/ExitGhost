// All simulation constants. Units are in the names or comments.
// Values marked "tune" were adjusted in task 9 and are frozen here.

export const CELL_M = 0.5; // navigation cell edge (m)
export const DENSITY_CELL_CELLS = 2; // density cell edge in navigation cells (1 m)
export const DENSITY_CELL_AREA_M2 = 1.0;
export const MIN_DENSITY_AREA_M2 = 0.5; // floor area never counted below this
export const DENSITY_SMOOTHING_S = 1.0;

export const DT_S = 0.02; // fixed step (s)
export const TIMEOUT_STEPS = 15000; // 300 s

export const GHOST_RADIUS_M = 0.25;
export const SPAWN_MIN_GAP_M = 0.6;
export const SPAWN_WALL_CLEARANCE_M = 0.3;
export const SPAWN_MAX_ATTEMPTS_PER_GHOST = 50;

export const SPEED_MEAN = 1.3; // preferred speed (m/s)
export const SPEED_SD = 0.15;
export const SPEED_MIN = 1.0;
export const SPEED_MAX = 1.6;
export const MAX_SPEED = 2.0; // hard cap (m/s)

export const RELAX_TIME_S = 0.5; // tune
export const GHOST_A = 2.0; // m/s^2, tune
export const GHOST_B = 0.3; // m, tune
export const CONTACT_K = 1000; // s^-2, body contact, tune
export const NEIGHBOUR_CUTOFF_M = 1.5;
export const HASH_BUCKET_M = 1.5;

export const WALL_A = 5.0; // m/s^2, tune
export const WALL_B = 0.2; // m, tune
export const WALL_WINDOW_CELLS = 3; // wall search radius in cells (1.5 m scan, force cut at WALL_CUTOFF_M)
export const WALL_CUTOFF_M = 1.0;
export const WALL_COST_PENALTY = 2.0; // flow-field cost factor next to walls

export const VORTEX_DENSITY = 2.5; // ghosts/m^2, drawing threshold
export const SEVERE_DENSITY = 4.0; // ghosts/m^2
export const SEVERE_SPEED = 0.3; // m/s, also the "waiting" threshold

export const ALLOWED_GHOST_COUNTS = [200, 300, 400] as const;
