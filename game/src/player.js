// player.js — the thief: movement stances, gadgets, takedowns, objectives, the hostage.
import { angleDiff, findPath, lightLevelAt, moveCircle, tileAt } from "./world.js";

export const GADGETS = [
  { id: "stone", name: "Stone", key: "1", hint: "Throw: guards investigate the clink" },
  { id: "smoke", name: "Smoke", key: "2", hint: "Throw: a cloud no eye can cross" },
  { id: "emp", name: "EMP", key: "3", hint: "Pulse: cameras and lasers die for 9s" },
  { id: "decoy", name: "Decoy", key: "4", hint: "Drop: it beeps, guards come running" },
];

export class Player {
  constructor(world, mission) {
    this.x = world.start.x; this.y = world.start.y;
    this.prevX = this.x; this.prevY = this.y;
    this.radius = 11;
    this.angle = -Math.PI / 2;
    this.sneaking = false;
    this.sprinting = false;
    this.moving = false;
    this.disguised = false;
    this.hasKeycard = false;
    this.caught = false;
    this.light = 0.3;
    this.inPlant = false;
    this.inWater = false;
    this.channeling = false;
    this.channelTarget = null;
    this.dragging = null;            // a downed guard being hauled into shadow
    this.gadgets = { ...mission.gadgets };
    this.selectedGadget = 0;
    this.stepT = 0;
    this.noiseT = 0;
    this.stepPhase = 0;
    this.sealedMsgT = 0;
  }

  update(G, dt) {
    const input = G.input;
    this.prevX = this.x; this.prevY = this.y;
    this.sealedMsgT = Math.max(0, this.sealedMsgT - dt);

    for (let i = 0; i < GADGETS.length; i++) {
      if (input.hit(GADGETS[i].key)) { this.selectedGadget = i; G.audio.uiClick(); }
    }
    if (input.hit("q")) this.selectedGadget = (this.selectedGadget + 1) % GADGETS.length;

    const move = input.moveVector();
    this.moving = move.x !== 0 || move.y !== 0;
    this.sneaking = input.down("shift", "c") && !this.dragging;
    this.sprinting = input.down(" ") && !this.sneaking && !this.dragging && this.moving;
    const tile = tileAt(G.world, this.x, this.y);
    this.inWater = tile === "~";
    this.inPlant = tile === "p";
    this.light = lightLevelAt(G.world, this.x, this.y);

    let speed = this.sneaking ? 84 : this.sprinting ? 234 : 152;
    if (this.inWater) speed *= 0.62;
    if (this.dragging) speed *= 0.46;
    if (this.channeling && this.moving) this.cancelChannel(G);
    if (this.moving && !this.caught) {
      const before = { x: this.x, y: this.y };
      moveCircle(G.world, this, move.x * speed * dt, move.y * speed * dt);
      const travelled = Math.hypot(this.x - before.x, this.y - before.y);
      this.stepPhase += travelled * 0.06;
      this.stepT -= dt;
      if (travelled > 0.1 && this.stepT <= 0) {
        this.stepT = this.sneaking ? 0.52 : this.sprinting ? 0.27 : 0.38;
        if (this.inWater) G.audio.splash(); else G.audio.step(this.sneaking, this.sprinting);
      }
      this.noiseT -= dt;
      if (travelled > 0.1 && this.noiseT <= 0) {
        this.noiseT = 0.34;
        const radius = (this.sneaking ? 11 : this.sprinting ? 152 : 54) + (this.inWater ? 46 : 0);
        G.emitNoise(this.x, this.y, radius);
      }
    }

    // Face the mouse: gadgets are aimed, takedowns are timed.
    const aim = G.screenToWorld(input.mouse.x, input.mouse.y);
    this.angle = Math.atan2(aim.y - this.y, aim.x - this.x);
    G.aimPoint = aim;

    if (this.dragging) {
      const body = this.dragging;
      const tx = this.x - Math.cos(this.angle) * 26;
      const ty = this.y - Math.sin(this.angle) * 26;
      body.x += (tx - body.x) * Math.min(1, dt * 7);
      body.y += (ty - body.y) * Math.min(1, dt * 7);
      if (input.hit("e")) { body.dragged = false; this.dragging = null; G.prompt = ""; }
    }

    this.pickUpKeycard(G);
    this.handleGadgetUse(G, aim);
    this.handleTakedown(G);
    this.handleInteract(G, dt);
    this.checkExit(G);
  }

  pickUpKeycard(G) {
    if (tileAt(G.world, this.x, this.y) !== "k") return;
    const tx = Math.floor(this.x / 34), ty = Math.floor(this.y / 34);
    G.world.grid[ty][tx] = ".";
    this.hasKeycard = true;
    G.audio.keycard();
    G.addFloater(this.x, this.y - 30, "KEYCARD", "#a8e6ff");
  }

  handleGadgetUse(G, aim) {
    if (!G.input.mouse.clicked || this.caught) return;
    const gadget = GADGETS[this.selectedGadget];
    if ((this.gadgets[gadget.id] || 0) <= 0) {
      G.addFloater(this.x, this.y - 28, `No ${gadget.name.toLowerCase()} left`, "#ff9f43");
      G.audio.lockedBuzz();
      return;
    }
    const dx = aim.x - this.x, dy = aim.y - this.y;
    const dist = Math.hypot(dx, dy);
    const reach = Math.min(dist, gadget.id === "decoy" ? 90 : 305);
    const tx = this.x + (dist ? (dx / dist) * reach : 0);
    const ty = this.y + (dist ? (dy / dist) * reach : 0);
    this.gadgets[gadget.id] -= 1;
    if (gadget.id === "stone" || gadget.id === "smoke") {
      G.projectiles.push({ kind: gadget.id, x: this.x, y: this.y, tx, ty, t: 0, dur: 0.32 + reach / 900 });
      G.audio.throwStone();
    } else if (gadget.id === "emp") {
      G.audio.empZap();
      G.particles.push({ ring: true, x: this.x, y: this.y, r: 8, maxR: 178, life: 0.55, maxLife: 0.55, color: "#7fd4ff" });
      let hit = 0;
      for (const cam of G.cameras) if (Math.hypot(cam.x - this.x, cam.y - this.y) < 178) { cam.disabledT = 9; cam.awareness = 0; hit++; }
      for (const laser of G.lasers) {
        const mx = (laser.x1 + laser.x2) / 2, my = (laser.y1 + laser.y2) / 2;
        if (Math.hypot(mx - this.x, my - this.y) < 178) { laser.disabledT = 9; hit++; }
      }
      G.addFloater(this.x, this.y - 30, hit ? `EMP: ${hit} system${hit > 1 ? "s" : ""} down` : "EMP: nothing in range", "#7fd4ff");
      G.emitNoise(this.x, this.y, 60);
    } else if (gadget.id === "decoy") {
      G.decoys.push({ x: tx, y: ty, beeps: 3, t: 0.7 });
      G.addFloater(tx, ty - 18, "decoy armed", "#ffd23e");
    }
  }

  handleTakedown(G) {
    if (!G.input.hit("f") || this.caught) return;
    let best = null, bestDist = 46;
    for (const guard of G.guards) {
      if (guard.state === "down") continue;
      const d = Math.hypot(guard.x - this.x, guard.y - this.y);
      if (d < bestDist) { best = guard; bestDist = d; }
    }
    if (!best) return;
    const behind = angleDiff(best.angle, Math.atan2(this.y - best.y, this.x - best.x)) > 1.75;
    if (best.state === "alert" && !behind) {
      G.addFloater(this.x, this.y - 30, "He's facing you!", "#ff5252");
      return;
    }
    best.takeDown();
    G.stats.takedowns += 1;
    G.audio.takedown();
    G.emitNoise(best.x, best.y, 68);
    G.addFloater(best.x, best.y - 28, "Down. Drag with E", "#cfd4ea");
    for (let i = 0; i < 10; i++) {
      G.particles.push({
        x: best.x, y: best.y, vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90,
        life: 0.5, maxLife: 0.5, color: "#e8d9a0", size: 2.4,
      });
    }
  }

  nearestInteractable(G) {
    let best = null, bestDist = 52;
    const consider = (kind, x, y, ref) => {
      const d = Math.hypot(x - this.x, y - this.y);
      if (d < bestDist) { bestDist = d; best = { kind, x, y, ref }; }
    };
    for (const obj of G.world.objectives) {
      if (obj.done) continue;
      if (obj.kind === "rescue" && obj.freed) continue;
      consider(obj.kind, obj.x, obj.y, obj);
    }
    for (const guard of G.guards) {
      if (guard.state === "down" && !this.dragging) consider("drag", guard.x, guard.y, guard);
    }
    // Uniform rack tiles.
    const ptx = Math.floor(this.x / 34), pty = Math.floor(this.y / 34);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (G.world.grid[pty + dy]?.[ptx + dx] === "U" && !this.disguised) {
        consider("uniform", (ptx + dx) * 34 + 17, (pty + dy) * 34 + 17, null);
      }
    }
    return best;
  }

  handleInteract(G, dt) {
    const near = this.nearestInteractable(G);
    const labels = {
      steal: "Hold E — steal", hack: "Hold E — hack", sabotage: "Hold E — plant charge",
      rescue: "E — cut her loose", drag: "E — drag body", uniform: "E — take the uniform",
    };
    G.prompt = near && !this.dragging ? labels[near.kind] : "";
    if (!near) { this.cancelChannel(G); return; }

    if (near.kind === "drag" && G.input.hit("e")) {
      this.dragging = near.ref;
      near.ref.dragged = true;
      G.audio.bodyDrag();
      return;
    }
    if (near.kind === "uniform" && G.input.hit("e")) {
      this.disguised = true;
      G.audio.pickup();
      G.addFloater(this.x, this.y - 32, "DISGUISED — walk, don't run", "#9fe8b0");
      return;
    }
    if (near.kind === "rescue" && G.input.hit("e")) {
      near.ref.freed = true;
      G.hostage = { x: near.ref.x, y: near.ref.y, angle: 0, path: [], repathT: 0, stepPhase: 0, radius: 10 };
      G.audio.pickup();
      G.addFloater(near.x, near.y - 32, "\"About time. Lead on.\"", "#f2c14e");
      return;
    }
    if (["steal", "hack", "sabotage"].includes(near.kind)) {
      const obj = near.ref;
      if (G.input.down("e")) {
        this.channeling = true;
        this.channelTarget = obj;
        const need = obj.kind === "steal" ? 0.55 : obj.kind === "hack" ? 3.0 : 2.4;
        obj.progress = (obj.progress || 0) + dt / need;
        if (obj.kind === "hack" && Math.random() < dt * 7) G.audio.hackTick();
        if (obj.progress >= 1) this.finishObjective(G, obj);
      } else if (this.channelTarget === obj) {
        this.cancelChannel(G);
      }
    }
  }

  cancelChannel(G) {
    if (this.channelTarget && !this.channelTarget.done) this.channelTarget.progress = 0;
    this.channeling = false;
    this.channelTarget = null;
  }

  finishObjective(G, obj) {
    obj.done = true;
    obj.progress = 1;
    this.channeling = false;
    this.channelTarget = null;
    if (obj.kind === "steal") {
      G.audio.pickup();
      G.addFloater(obj.x, obj.y - 34, "IN THE BAG", "#e8c96a");
    } else if (obj.kind === "hack") {
      G.audio.hackDone();
      G.addFloater(obj.x, obj.y - 34, "HACKED", "#7fd4ff");
    } else if (obj.kind === "sabotage") {
      G.audio.sabotageBoom();
      G.emitNoise(obj.x, obj.y, 230);
      G.addFloater(obj.x, obj.y - 34, "CHARGE BLOWN", "#ffb35c");
      for (let i = 0; i < 26; i++) {
        G.particles.push({
          x: obj.x, y: obj.y, vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
          life: 0.7, maxLife: 0.7, color: i % 2 ? "#ffb35c" : "#ffd23e", size: 3,
        });
      }
    }
    if (G.objectivesDone()) G.addFloater(this.x, this.y - 44, "Now vanish — reach the exit", "#9fe8b0");
  }

  checkExit(G) {
    const onExit = G.world.exits.some((e) => Math.hypot(e.x - this.x, e.y - this.y) < 30);
    if (!onExit || this.caught) return;
    if (!G.objectivesDone()) {
      if (this.sealedMsgT <= 0) {
        this.sealedMsgT = 2.4;
        G.addFloater(this.x, this.y - 34, "Not yet — finish the job first", "#ff9f43");
      }
      return;
    }
    if (G.alarmT > 0) {
      if (this.sealedMsgT <= 0) {
        this.sealedMsgT = 2.4;
        G.addFloater(this.x, this.y - 34, `Exit sealed — alarm ${Math.ceil(G.alarmT)}s`, "#ff5252");
      }
      return;
    }
    if (G.hostage) {
      const hd = Math.hypot(G.hostage.x - this.x, G.hostage.y - this.y);
      if (hd > 95) {
        if (this.sealedMsgT <= 0) {
          this.sealedMsgT = 2.4;
          G.addFloater(this.x, this.y - 34, "Wait for her!", "#ff9f43");
        }
        return;
      }
    }
    G.completeMission();
  }
}

// Thrown stones and smoke, dropped decoys, drifting smoke clouds.
export function updateGadgets(G, dt) {
  for (const proj of G.projectiles) {
    proj.t += dt / proj.dur;
    proj.x += (proj.tx - proj.x) * Math.min(1, dt * 9);
    proj.y += (proj.ty - proj.y) * Math.min(1, dt * 9);
    if (proj.t >= 1 && !proj.landed) {
      proj.landed = true;
      if (proj.kind === "stone") {
        G.audio.stoneLand();
        G.emitNoise(proj.tx, proj.ty, 176);
        G.particles.push({ ring: true, x: proj.tx, y: proj.ty, r: 4, maxR: 46, life: 0.4, maxLife: 0.4, color: "#ffd23e" });
      } else {
        G.audio.smokePop();
        G.smokes.push({ x: proj.tx, y: proj.ty, radius: 76, life: 6.5, maxLife: 6.5 });
      }
    }
  }
  G.projectiles = G.projectiles.filter((p) => !p.landed);
  for (const smoke of G.smokes) smoke.life -= dt;
  G.smokes = G.smokes.filter((s) => s.life > 0);
  for (const decoy of G.decoys) {
    decoy.t -= dt;
    if (decoy.t <= 0 && decoy.beeps > 0) {
      decoy.beeps -= 1;
      decoy.t = 1.15;
      G.audio.decoyBeep();
      G.emitNoise(decoy.x, decoy.y, 196);
      G.particles.push({ ring: true, x: decoy.x, y: decoy.y, r: 4, maxR: 60, life: 0.45, maxLife: 0.45, color: "#ffd23e" });
    }
  }
  G.decoys = G.decoys.filter((d) => d.beeps > 0);
}

// The freed hostage follows at a respectful, terrified distance.
export function updateHostage(G, dt) {
  const h = G.hostage;
  if (!h) return;
  const p = G.player;
  const dist = Math.hypot(p.x - h.x, p.y - h.y);
  if (dist < 44) return;
  h.repathT -= dt;
  if (h.repathT <= 0) {
    h.repathT = 0.5;
    h.path = findPath(G.world, h.x, h.y, p.x, p.y);
  }
  let target = h.path[0];
  if (target && Math.hypot(target.x - h.x, target.y - h.y) < 10) { h.path.shift(); target = h.path[0]; }
  if (!target) target = p;
  const dx = target.x - h.x, dy = target.y - h.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = p.sneaking ? 88 : 146;
  h.angle = Math.atan2(dy, dx);
  const before = { x: h.x, y: h.y };
  moveCircle(G.world, h, (dx / d) * speed * dt, (dy / d) * speed * dt);
  h.stepPhase += Math.hypot(h.x - before.x, h.y - before.y) * 0.06;
}

// Doors sigh open for staff and thieves alike; keycard doors want the card.
export function updateDoors(G, dt) {
  for (const door of G.world.doors.values()) {
    let wantOpen = false;
    const near = (body, r) => Math.hypot(body.x - door.x, body.y - door.y) < r;
    if (!door.locked || G.player.hasKeycard) {
      if (near(G.player, 46)) wantOpen = true;
      if (G.hostage && near(G.hostage, 46)) wantOpen = true;
    }
    for (const guard of G.guards) {
      if (guard.state !== "down" && near(guard, 46)) wantOpen = true;
    }
    const before = door.open;
    door.open = Math.max(0, Math.min(1, door.open + (wantOpen ? dt * 2.6 : -dt * 1.8)));
    if (before < 0.1 && door.open >= 0.1) G.audio.doorOpen();
    if (door.locked && !G.player.hasKeycard && near(G.player, 40) && G.time - (door.buzzT || 0) > 1.6) {
      door.buzzT = G.time;
      G.audio.lockedBuzz();
      G.addFloater(door.x, door.y - 26, "Keycard required", "#ff9f43");
    }
  }
}
