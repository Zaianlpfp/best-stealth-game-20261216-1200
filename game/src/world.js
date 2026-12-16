// world.js — tile grid, collision, line of sight, pathfinding and light levels.
import { TILE } from "./missions.js";

export const SOLID = new Set(["#", "C", "B", "t", "g"]);       // blocks feet
export const TALL = new Set(["#", "B"]);                        // blocks eyes at any stance
export const LOW_COVER = new Set(["C", "t"]);                   // blocks eyes only vs a sneaking player

export function tileCenter(tx, ty) {
  return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
}

// Parse a mission definition into a playable world with entity spawn points.
export function parseWorld(mission) {
  const rows = mission.map;
  const h = rows.length;
  const w = rows[0].length;
  const world = {
    mission, w, h,
    grid: rows.map((r) => [...r]),
    start: { x: TILE * 1.5, y: TILE * 1.5 },
    exits: [], objectives: [], lamps: [], doors: new Map(),
    widthPx: w * TILE, heightPx: h * TILE,
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = world.grid[y][x];
      const p = tileCenter(x, y);
      if (c === "P") { world.start = p; world.grid[y][x] = ","; }
      else if (c === "X") world.exits.push({ tx: x, ty: y, ...p });
      else if (c === "O") world.objectives.push({ kind: "steal", tx: x, ty: y, ...p, done: false });
      else if (c === "T") world.objectives.push({ kind: "hack", tx: x, ty: y, ...p, done: false, progress: 0 });
      else if (c === "S") world.objectives.push({ kind: "sabotage", tx: x, ty: y, ...p, done: false, progress: 0 });
      else if (c === "H") world.objectives.push({ kind: "rescue", tx: x, ty: y, ...p, done: false, freed: false });
      else if (c === "o") world.lamps.push({ tx: x, ty: y, ...p, radius: 150 });
      else if (c === "D" || c === "K") {
        world.doors.set(`${x},${y}`, { tx: x, ty: y, locked: c === "K", open: 0, ...p });
      }
    }
  }
  return world;
}

export function tileAt(world, px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return "#";
  return world.grid[ty][tx];
}

export function isSolidAt(world, px, py, forGuard = false) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return true;
  const c = world.grid[ty][tx];
  if (SOLID.has(c)) return true;
  if (c === "D" || c === "K") {
    const door = world.doors.get(`${tx},${ty}`);
    return !door || door.open < 0.55;
  }
  return false;
}

// Move a circle through the grid, axis by axis so it slides along walls.
export function moveCircle(world, body, dx, dy) {
  const r = body.radius;
  const tryAxis = (nx, ny) => {
    const pts = [
      [nx - r, ny - r], [nx + r, ny - r], [nx - r, ny + r], [nx + r, ny + r],
      [nx, ny - r], [nx, ny + r], [nx - r, ny], [nx + r, ny],
    ];
    return !pts.some(([px, py]) => isSolidAt(world, px, py, body.isGuard));
  };
  if (tryAxis(body.x + dx, body.y)) body.x += dx;
  if (tryAxis(body.x, body.y + dy)) body.y += dy;
}

// Does the segment a->b cross a tile that blocks sight? Low cover only hides a sneaking target.
export function lineOfSight(world, ax, ay, bx, by, targetSneaking = false) {
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(dist / 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
    const c = tileAt(world, x, y);
    if (TALL.has(c)) return false;
    if (targetSneaking && LOW_COVER.has(c)) return false;
    if (c === "D" || c === "K") {
      const door = world.doors.get(`${Math.floor(x / TILE)},${Math.floor(y / TILE)}`);
      if (!door || door.open < 0.55) return false;
    }
  }
  return true;
}

// How lit is a point? 0 = pitch shadow, 1 = standing under a lamp.
export function lightLevelAt(world, px, py) {
  let light = 0.34;
  const c = tileAt(world, px, py);
  if (c === ",") light = 0.08;
  if (c === "p") light = Math.min(light, 0.16);
  for (const lamp of world.lamps) {
    const d = Math.hypot(px - lamp.x, py - lamp.y);
    if (d < lamp.radius) light = Math.max(light, 1 - (d / lamp.radius) * 0.75);
  }
  return Math.min(1, light);
}

// A* over tiles for guard patrols, investigations and chases. Returns pixel waypoints.
export function findPath(world, fromX, fromY, toX, toY) {
  const sx = Math.floor(fromX / TILE), sy = Math.floor(fromY / TILE);
  let gx = Math.floor(toX / TILE), gy = Math.floor(toY / TILE);
  const passable = (x, y) => {
    if (x < 0 || y < 0 || x >= world.w || y >= world.h) return false;
    const c = world.grid[y][x];
    if (SOLID.has(c)) return false;
    if (c === "K") { const d = world.doors.get(`${x},${y}`); return d && d.open >= 0.55; }
    return true;
  };
  if (!passable(gx, gy)) {
    // Aim for the nearest passable neighbour of a blocked goal (e.g. the player's tile).
    let found = null;
    for (let r = 1; r <= 2 && !found; r++) {
      for (let dy = -r; dy <= r && !found; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (passable(gx + dx, gy + dy)) { found = [gx + dx, gy + dy]; break; }
        }
      }
    }
    if (!found) return [];
    [gx, gy] = found;
  }
  const key = (x, y) => y * world.w + x;
  const open = [{ x: sx, y: sy, g: 0, f: 0, parent: null }];
  const seen = new Map([[key(sx, sy), open[0]]]);
  const heuristic = (x, y) => Math.abs(x - gx) + Math.abs(y - gy);
  let guard = 0;
  while (open.length && guard++ < 4000) {
    let bestI = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bestI].f) bestI = i;
    const cur = open.splice(bestI, 1)[0];
    if (cur.x === gx && cur.y === gy) {
      const path = [];
      for (let n = cur; n; n = n.parent) path.push(tileCenter(n.x, n.y));
      return path.reverse().slice(1);
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!passable(nx, ny)) continue;
      const g = cur.g + 1;
      const existing = seen.get(key(nx, ny));
      if (existing && existing.g <= g) continue;
      const node = { x: nx, y: ny, g, f: g + heuristic(nx, ny), parent: cur };
      seen.set(key(nx, ny), node);
      open.push(node);
    }
  }
  return [];
}

export function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, t);
}

export function angleDiff(a, b) {
  let d = Math.abs((a - b) % (Math.PI * 2));
  return d > Math.PI ? Math.PI * 2 - d : d;
}

// Seeded RNG for the daily challenge and screenshot staging.
export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
