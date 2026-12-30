import {
  PLAYER_RADIUS,
  SPRINT_SPEED,
  WALK_SPEED,
  resolveCircleCollisions,
} from './houseMap.ts';
import { getHouseSurfaceY } from './houseFloors.ts';
import { resolveCircleCollisionsForMap, type MapDefinition } from './maps/index.ts';

export const GROUND_ACCEL = 26;
export const GROUND_DECEL = 20;
export const AIR_ACCEL = 9.5;
export const AIR_DECEL = 2.0;
export const GRAVITY = 22;
export const JUMP_VELOCITY = 6.9;
export const COYOTE_TIME = 0.12; // 120ms after leaving ground
export const JUMP_BUFFER_TIME = 0.12; // 120ms before landing
export const MAX_JUMP_HEIGHT = 1.2; // Keeps player safely below door headers (2.45m)

export interface PlayerKinematics {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  moving: boolean;
  sprinting: boolean;
}

export interface MoveInput {
  moveX: number; // -1..1 right/left relative to yaw
  moveZ: number; // -1..1 forward/back relative to yaw
  yaw: number;
  sprint: boolean;
  jumpPressed: boolean; // edge-triggered or held jump request
}

export function stepPlayerPhysics(
  state: PlayerKinematics,
  input: MoveInput,
  dt: number,
  openDoors: Record<string, boolean>,
  map?: MapDefinition,
): boolean {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));

  // Normalize movement vector
  let mx = Number.isFinite(input.moveX) ? Math.max(-1, Math.min(1, input.moveX)) : 0;
  let mz = Number.isFinite(input.moveZ) ? Math.max(-1, Math.min(1, input.moveZ)) : 0;
  const mag = Math.hypot(mx, mz);
  if (mag > 1) {
    mx /= mag;
    mz /= mag;
  }

  const maxSpeed = input.sprint ? SPRINT_SPEED : WALK_SPEED;
  const fx = -Math.sin(input.yaw);
  const fz = -Math.cos(input.yaw);
  const rx = Math.cos(input.yaw);
  const rz = -Math.sin(input.yaw);

  const targetVx = (fx * mz + rx * mx) * maxSpeed;
  const targetVz = (fz * mz + rz * mx) * maxSpeed;

  // Frame-rate independent exponential smoothing for gradual accel/decel
  const hasInput = mag > 0.01;
  const rate = state.grounded
    ? hasInput
      ? GROUND_ACCEL
      : GROUND_DECEL
    : hasInput
      ? AIR_ACCEL
      : AIR_DECEL;
  const blend = 1 - Math.exp(-rate * clampedDt);

  state.vx += (targetVx - state.vx) * blend;
  state.vz += (targetVz - state.vz) * blend;

  // Snap tiny residual velocity to zero so idle settles crisply
  if (!hasInput && Math.hypot(state.vx, state.vz) < 0.04) {
    state.vx = 0;
    state.vz = 0;
  }

  // Coyote time & jump buffer
  if (state.grounded) {
    state.coyoteTimer = COYOTE_TIME;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - clampedDt);
  }

  if (input.jumpPressed) {
    state.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - clampedDt);
  }

  let jumped = false;
  if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    state.vy = JUMP_VELOCITY;
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    jumped = true;
  }

  // Horizontal integration + collision resolution (floor-aware on House)
  const prevX = state.x;
  const prevZ = state.z;
  const nextX = state.x + state.vx * clampedDt;
  const nextZ = state.z + state.vz * clampedDt;
  const resolved = map
    ? resolveCircleCollisionsForMap(map, nextX, nextZ, PLAYER_RADIUS, openDoors, state.y)
    : resolveCircleCollisions(nextX, nextZ, PLAYER_RADIUS, openDoors);

  // If pushed back sharply by a wall, bleed velocity along that axis so sliding feels smooth
  const dx = resolved.x - prevX;
  const dz = resolved.z - prevZ;
  if (Math.abs(nextX - resolved.x) > 0.001) {
    state.vx = dx / clampedDt;
  }
  if (Math.abs(nextZ - resolved.z) > 0.001) {
    state.vz = dz / clampedDt;
  }

  state.x = resolved.x;
  state.z = resolved.z;

  // Vertical motion (gravity + continuous multi-floor & stair ramp landing)
  const surfaceY = map?.id === 'house' ? getHouseSurfaceY(state.x, state.z, state.y) : 0;
  if (!state.grounded || state.vy > 0) {
    state.vy -= GRAVITY * clampedDt;
    state.y += state.vy * clampedDt;
    const maxY = surfaceY + MAX_JUMP_HEIGHT;
    if (state.y >= maxY) {
      state.y = maxY;
      if (state.vy > 0) state.vy = 0;
    }
    if (state.y <= surfaceY) {
      state.y = surfaceY;
      state.vy = 0;
      state.grounded = true;
    }
  } else {
    // Stay glued smoothly to ramps/stairs when walking up or down
    state.y = surfaceY;
    state.vy = 0;
  }

  const horizSpeed = Math.hypot(state.vx, state.vz);
  state.moving = horizSpeed > 0.25;
  state.sprinting = state.moving && horizSpeed > WALK_SPEED + 0.55;

  return jumped;
}
