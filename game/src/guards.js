// guards.js — patrol AI with vision cones and awareness, sweeping cameras, laser tripwires.
import { TILE } from "./missions.js";
import { angleDiff, angleLerp, findPath, lineOfSight, moveCircle, tileCenter } from "./world.js";

export class Guard {
  constructor(def, index, speedBonus = 0) {
    this.index = index;
    this.waypoints = def.path.map(([tx, ty]) => tileCenter(tx, ty));
    const start = this.waypoints[0];
    this.x = start.x; this.y = start.y;
    this.radius = 11;
    this.isGuard = true;
    this.angle = Math.PI / 2;
    this.state = "patrol";            // patrol | suspicious | alert | search | return | down
    this.awareness = 0;               // 0 calm .. 1 spotted
    this.wpIndex = 1 % this.waypoints.length;
    this.path = [];
    this.waitT = 0;
    this.lookPhase = index * 1.7;
    this.lastKnown = null;            // {x, y, t} where the player was last seen
    this.investigate = null;          // {x, y, body?} point of interest
    this.searchT = 0;
    this.loseT = 0;
    this.flashlight = !!def.flashlight;
    this.speedBonus = speedBonus;
    this.stepPhase = Math.random() * 6;
    this.bodyReported = false;
    this.dragged = false;
    this.repathT = 0;
  }

  get viewRange() { return (this.flashlight ? 252 : 202) + (this.state === "alert" ? 34 : 0); }
  get viewHalfAngle() { return 0.68; }

  speedFor(state) {
    const base = { patrol: 60, suspicious: 80, alert: 156, search: 90, return: 84 }[state] || 60;
    return base * (1 + this.speedBonus);
  }

  // How fast this guard's awareness fills right now (0 = cannot see the player).
  sightRate(G) {
    const p = G.player;
    if (this.state === "down" || p.caught) return 0;
    const dx = p.x - this.x, dy = p.y - this.y;
    const dist = Math.hypot(dx, dy);
    const range = this.viewRange;
    if (dist > range) return 0;
    const toPlayer = Math.atan2(dy, dx);
    const inCone = angleDiff(toPlayer, this.angle) < this.viewHalfAngle;
    const peripheral = dist < 44;                       // touch-range: felt, not seen
    if (!inCone && !peripheral) return 0;
    if (!lineOfSight(G.world, this.x, this.y, p.x, p.y, p.sneaking)) return 0;
    if (segmentBlockedBySmoke(G, this.x, this.y, p.x, p.y)) return 0;
    let rate = 1.55 * (1 - (dist / range) * 0.62);
    rate *= 0.30 + 0.95 * p.light;                      // shadow is armour
    if (p.inPlant) rate *= 0.30;
    if (p.sneaking) rate *= 0.45;
    if (p.sprinting) rate *= 1.55;
    if (p.disguised && dist > 50 && !p.sprinting && !p.channeling) rate *= 0.10;
    if (peripheral && !inCone) rate *= 1.6;
    if (this.flashlight && inCone) rate *= 1.35;        // the torch burns shadow away
    return rate;
  }

  hearNoise(G, noise) {
    if (this.state === "down") return;
    const dist = Math.hypot(noise.x - this.x, noise.y - this.y);
    const muffled = lineOfSight(G.world, this.x, this.y, noise.x, noise.y) ? 1 : 0.55;
    if (dist > noise.radius * muffled) return;
    if (this.state === "alert") {
      this.lastKnown = { x: noise.x, y: noise.y, t: G.time };
      return;
    }
    this.investigate = { x: noise.x, y: noise.y };
    if (this.state === "patrol" || this.state === "return") {
      this.state = "suspicious";
      this.awareness = Math.max(this.awareness, 0.38);
      G.audio.suspicious();
      G.addFloater(this.x, this.y - 26, "?", "#ffd23e");
    }
    this.path = findPath(G.world, this.x, this.y, noise.x, noise.y);
  }

  becomeAlert(G) {
    const fresh = this.state !== "alert" && this.state !== "search";
    this.state = "alert";
    this.awareness = 1;
    this.loseT = 0;
    this.lastKnown = { x: G.player.x, y: G.player.y, t: G.time };
    if (fresh) {
      G.stats.detections += 1;
      G.audio.spotted();
      G.addFloater(this.x, this.y - 28, "!", "#ff5252");
      G.raiseAlarm(this.x, this.y, "guard");
      if (G.ghostMode) G.failGhost();
    }
  }

  update(G, dt) {
    if (this.state === "down") return;
    const p = G.player;
    const rate = this.sightRate(G);
    if (rate > 0) {
      this.awareness = Math.min(1, this.awareness + rate * dt);
      this.lastKnown = { x: p.x, y: p.y, t: G.time };
      this.loseT = 0;
      if (this.awareness >= 1 && this.state !== "alert") this.becomeAlert(G);
      else if (this.awareness >= 0.35 && (this.state === "patrol" || this.state === "return")) {
        this.state = "suspicious";
        this.investigate = { x: p.x, y: p.y };
        this.path = findPath(G.world, this.x, this.y, p.x, p.y);
        G.audio.suspicious();
        G.addFloater(this.x, this.y - 26, "?", "#ffd23e");
      }
    } else {
      const decay = this.state === "alert" ? 0.05 : this.state === "search" ? 0.10 : 0.24;
      this.awareness = Math.max(0, this.awareness - decay * dt);
      if (this.state === "alert") {
        this.loseT += dt;
        if (this.loseT > 2.6) {
          this.state = "search";
          this.searchT = 7;
          this.investigate = this.lastKnown ? { ...this.lastKnown } : { x: this.x, y: this.y };
          this.path = findPath(G.world, this.x, this.y, this.investigate.x, this.investigate.y);
        }
      }
    }

    this.noticeBodies(G);
    this.move(G, dt, rate > 0);

    if (this.state === "alert" && Math.hypot(p.x - this.x, p.y - this.y) < 30 && !p.caught) {
      G.caughtBy(this);
    }
  }

  // A colleague face-down in the cone is never ignored.
  noticeBodies(G) {
    if (this.state === "alert") return;
    for (const other of G.guards) {
      if (other === this || other.state !== "down" || other.bodyReported || other.dragged) continue;
      const dist = Math.hypot(other.x - this.x, other.y - this.y);
      if (dist > this.viewRange) continue;
      const toBody = Math.atan2(other.y - this.y, other.x - this.x);
      if (angleDiff(toBody, this.angle) > this.viewHalfAngle) continue;
      if (!lineOfSight(G.world, this.x, this.y, other.x, other.y)) continue;
      other.bodyReported = true;
      G.stats.bodiesFound += 1;
      this.state = "suspicious";
      this.awareness = Math.max(this.awareness, 0.6);
      this.investigate = { x: other.x, y: other.y, body: other };
      this.path = findPath(G.world, this.x, this.y, other.x, other.y);
      G.addFloater(this.x, this.y - 26, "Man down!", "#ff9f43");
      G.raiseAlarm(other.x, other.y, "body");
    }
  }

  move(G, dt, seesPlayer) {
    const p = G.player;
    let target = null;
    let speed = this.speedFor(this.state) * (G.alarmT > 0 ? 1.14 : 1);

    if (this.state === "alert") {
      const goal = seesPlayer ? p : (this.lastKnown || p);
      this.repathT -= dt;
      if (seesPlayer && lineOfSight(G.world, this.x, this.y, p.x, p.y)) {
        target = p; this.path = [];
      } else if (this.repathT <= 0) {
        this.repathT = 0.45;
        this.path = findPath(G.world, this.x, this.y, goal.x, goal.y);
      }
    } else if (this.state === "suspicious" || this.state === "search") {
      if (!this.path.length && this.investigate) {
        const d = Math.hypot(this.investigate.x - this.x, this.investigate.y - this.y);
        if (d > 26) this.path = findPath(G.world, this.x, this.y, this.investigate.x, this.investigate.y);
        else {
          // Arrived: scan the room, then give up and go back to the route.
          this.angle += Math.sin(G.time * 1.6 + this.lookPhase) * dt * 1.9;
          if (this.state === "search") {
            this.searchT -= dt;
            if (this.searchT <= 0) this.beginReturn(G);
          } else if (this.awareness < 0.12) this.beginReturn(G);
          return;
        }
      }
    } else if (this.state === "return") {
      if (!this.path.length) { this.state = "patrol"; this.waitT = 0.4; }
    } else if (this.state === "patrol") {
      if (this.waitT > 0) {
        this.waitT -= dt;
        this.angle += Math.sin(G.time * 0.9 + this.lookPhase) * dt * 0.85;
        return;
      }
      if (!this.path.length) {
        const wp = this.waypoints[this.wpIndex];
        if (Math.hypot(wp.x - this.x, wp.y - this.y) < 14) {
          this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
          this.waitT = 1.1 + ((this.index * 37 + this.wpIndex * 13) % 10) / 7;
          return;
        }
        this.path = findPath(G.world, this.x, this.y, wp.x, wp.y);
        if (!this.path.length) { this.wpIndex = (this.wpIndex + 1) % this.waypoints.length; return; }
      }
    }

    if (!target && this.path.length) {
      target = this.path[0];
      if (Math.hypot(target.x - this.x, target.y - this.y) < 10) {
        this.path.shift();
        target = this.path[0] || null;
      }
    }
    if (!target) return;

    const dx = target.x - this.x, dy = target.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return;
    const desired = Math.atan2(dy, dx);
    this.angle = angleLerp(this.angle, desired, dt * (this.state === "alert" ? 7 : 4.2));
    const step = Math.min(dist, speed * dt);
    const before = { x: this.x, y: this.y };
    moveCircle(G.world, this, Math.cos(desired) * step, Math.sin(desired) * step);
    this.stepPhase += Math.hypot(this.x - before.x, this.y - before.y) * 0.055;
    if (Math.hypot(this.x - before.x, this.y - before.y) < step * 0.25 && this.state !== "alert") {
      this.path = [];   // wedged on a corner: replan next frame
    }
  }

  beginReturn(G) {
    this.state = "return";
    this.investigate = null;
    let best = 0, bestDist = Infinity;
    this.waypoints.forEach((wp, i) => {
      const d = Math.hypot(wp.x - this.x, wp.y - this.y);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    this.wpIndex = best;
    const wp = this.waypoints[best];
    this.path = findPath(G.world, this.x, this.y, wp.x, wp.y);
  }

  takeDown() {
    this.state = "down";
    this.awareness = 0;
    this.path = [];
  }
}

export class Camera {
  constructor(def, index) {
    const c = tileCenter(def.x, def.y);
    this.index = index;
    this.x = c.x; this.y = c.y;
    this.baseAngle = (def.angle * Math.PI) / 180;
    this.sweep = ((def.sweep ?? 55) * Math.PI) / 180;
    this.speed = def.speed ?? 0.5;
    this.phase = index * 2.1;
    this.angle = this.baseAngle;
    this.awareness = 0;
    this.disabledT = 0;
    this.cooldownT = 0;
    this.viewRange = 218;
    this.viewHalfAngle = 0.52;
  }

  update(G, dt) {
    this.disabledT = Math.max(0, this.disabledT - dt);
    this.cooldownT = Math.max(0, this.cooldownT - dt);
    this.angle = this.baseAngle + Math.sin(G.time * this.speed * 1.7 + this.phase) * this.sweep;
    const p = G.player;
    let rate = 0;
    if (this.disabledT <= 0 && !p.caught) {
      const dist = Math.hypot(p.x - this.x, p.y - this.y);
      const toPlayer = Math.atan2(p.y - this.y, p.x - this.x);
      if (dist < this.viewRange && angleDiff(toPlayer, this.angle) < this.viewHalfAngle
        && lineOfSight(G.world, this.x, this.y, p.x, p.y, p.sneaking)
        && !segmentBlockedBySmoke(G, this.x, this.y, p.x, p.y)) {
        rate = 1.15 * (1 - (dist / this.viewRange) * 0.5) * (0.35 + 0.85 * p.light);
        if (p.sneaking) rate *= 0.5;
        if (p.disguised && dist > 60) rate *= 0.25;
      }
    }
    if (rate > 0) {
      this.awareness = Math.min(1, this.awareness + rate * dt);
      if (this.awareness >= 1 && this.cooldownT <= 0) {
        this.awareness = 0.35;
        this.cooldownT = 6;
        G.stats.detections += 1;
        G.audio.spotted();
        G.addFloater(this.x, this.y - 24, "CAMERA!", "#ff5252");
        G.raiseAlarm(p.x, p.y, "camera");
        for (const guard of G.guards) {
          if (guard.state === "patrol" || guard.state === "return" || guard.state === "suspicious") {
            guard.state = "suspicious";
            guard.awareness = Math.max(guard.awareness, 0.55);
            guard.investigate = { x: p.x, y: p.y };
            guard.path = findPath(G.world, guard.x, guard.y, p.x, p.y);
          }
        }
        if (G.ghostMode) G.failGhost();
      }
    } else {
      this.awareness = Math.max(0, this.awareness - 0.16 * dt);
    }
  }
}

export class Laser {
  constructor(def) {
    const a = tileCenter(def.x1, def.y1);
    const b = tileCenter(def.x2, def.y2);
    this.x1 = a.x; this.y1 = a.y; this.x2 = b.x; this.y2 = b.y;
    this.blink = def.blink || 0;      // seconds per on/off cycle; 0 = always on
    this.phase = (def.x1 * 7 + def.y1 * 3) % 10 / 10;
    this.disabledT = 0;
    this.cooldownT = 0;
  }

  isOn(time) {
    if (this.disabledT > 0) return false;
    if (!this.blink) return true;
    return ((time / this.blink) + this.phase) % 1 < 0.62;
  }

  update(G, dt) {
    this.disabledT = Math.max(0, this.disabledT - dt);
    this.cooldownT = Math.max(0, this.cooldownT - dt);
    const p = G.player;
    if (!this.isOn(G.time) || this.cooldownT > 0 || p.caught) return;
    if (p.sneaking) return;           // crawl beneath the beam
    if (segmentsCross(p.prevX, p.prevY, p.x, p.y, this.x1, this.y1, this.x2, this.y2)) {
      this.cooldownT = 5;
      G.stats.detections += 1;
      G.audio.laserTrip();
      G.addFloater(p.x, p.y - 30, "TRIPWIRE!", "#ff5252");
      G.raiseAlarm(p.x, p.y, "laser");
      if (G.ghostMode) G.failGhost();
    }
  }
}

export function segmentBlockedBySmoke(G, ax, ay, bx, by) {
  for (const smoke of G.smokes) {
    if (pointSegmentDistance(smoke.x, smoke.y, ax, ay, bx, by) < smoke.radius * 0.82) return true;
  }
  return false;
}

export function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = direction(cx, cy, dx, dy, ax, ay);
  const d2 = direction(cx, cy, dx, dy, bx, by);
  const d3 = direction(ax, ay, bx, by, cx, cy);
  const d4 = direction(ax, ay, bx, by, dx, dy);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function direction(ax, ay, bx, by, cx, cy) {
  return (cx - ax) * (by - ay) - (bx - ax) * (cy - ay);
}

export { TILE };
