// render.js — the night itself: tiled rooms, vision cones clipped by walls, lamplight, HUD.
import { TILE } from "./missions.js";
import { GADGETS } from "./player.js";
import { formatTime } from "./save.js";

export const VIEW_W = 1280;
export const VIEW_H = 720;

let darkness = null;

export function drawMission(ctx, G, opts = {}) {
  const { world, cam } = G;
  ctx.fillStyle = "#05060d";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawFloor(ctx, G);
  drawLasers(ctx, G);
  drawPropsAndWalls(ctx, G);
  drawObjectives(ctx, G);
  drawGadgetEffects(ctx, G);
  drawCharacters(ctx, G);
  drawParticles(ctx, G);
  ctx.restore();
  drawLighting(ctx, G);
  // Vision cones glow through the dark: they are the most important thing on screen.
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawCones(ctx, G);
  drawFloaters(ctx, G);
  ctx.restore();
  if (opts.hud !== false) drawHud(ctx, G);
}

function tileVisible(G, tx, ty) {
  const x = tx * TILE - G.cam.x, y = ty * TILE - G.cam.y;
  return x > -TILE && y > -TILE && x < VIEW_W + TILE && y < VIEW_H + TILE;
}

function drawFloor(ctx, G) {
  const { world } = G;
  const pal = world.mission.palette;
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      if (!tileVisible(G, tx, ty)) continue;
      const c = world.grid[ty][tx];
      const x = tx * TILE, y = ty * TILE;
      ctx.fillStyle = (tx + ty) % 2 ? pal.floor : pal.floorAlt;
      ctx.fillRect(x, y, TILE, TILE);
      if (c === ",") {
        ctx.fillStyle = "rgba(3,5,16,0.55)";
        ctx.fillRect(x, y, TILE, TILE);
      } else if (c === "~") {
        ctx.fillStyle = "rgba(38,90,120,0.55)";
        ctx.fillRect(x, y, TILE, TILE);
        ctx.strokeStyle = "rgba(160,220,255,0.35)";
        ctx.lineWidth = 1.4;
        const wob = Math.sin(G.time * 2 + tx * 1.3 + ty) * 3;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 12 + wob);
        ctx.quadraticCurveTo(x + 17, y + 7 + wob, x + 29, y + 12 + wob);
        ctx.stroke();
      } else if (c === "X") {
        const sealed = G.alarmT > 0 || !G.objectivesDone();
        ctx.fillStyle = sealed ? "rgba(120,40,40,0.5)" : "rgba(40,160,90,0.55)";
        ctx.fillRect(x, y, TILE, TILE);
        ctx.strokeStyle = sealed ? "#ff7a6b" : "#7dffb0";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
        ctx.fillStyle = sealed ? "#ffb3a7" : "#c9ffe0";
        ctx.font = "bold 10px Georgia, serif";
        ctx.textAlign = "center";
        ctx.fillText("EXIT", x + TILE / 2, y + TILE / 2 + 3.5);
      }
      // A whisper of grout so rooms read as architecture, not graph paper.
      ctx.strokeStyle = "rgba(0,0,0,0.16)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
    }
  }
  // Rugs in the grand rooms: a soft accent wash under the central halls.
  ctx.fillStyle = pal.rug + "55";
  const rugW = world.widthPx * 0.42, rugH = world.heightPx * 0.34;
  ctx.beginPath();
  ctx.roundRect(world.widthPx / 2 - rugW / 2, world.heightPx / 2 - rugH / 2, rugW, rugH, 26);
  ctx.fill();
  ctx.strokeStyle = pal.accent + "44";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawPropsAndWalls(ctx, G) {
  const { world } = G;
  const pal = world.mission.palette;
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      if (!tileVisible(G, tx, ty)) continue;
      const c = world.grid[ty][tx];
      const x = tx * TILE, y = ty * TILE;
      if (c === "#") {
        ctx.fillStyle = pal.wall;
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "rgba(255,255,255,0.10)";
        ctx.fillRect(x, y, TILE, 5);
        ctx.fillStyle = pal.wallFace;
        ctx.fillRect(x, y + TILE - 9, TILE, 9);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(x, y + TILE - 2, TILE, 2);
      } else if (c === "C") {
        ctx.fillStyle = "#6e5233";
        ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
        ctx.fillStyle = "#82643f";
        ctx.fillRect(x + 6, y + 6, TILE - 12, TILE - 12);
        ctx.strokeStyle = "#4c3822";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
        ctx.beginPath();
        ctx.moveTo(x + 3, y + 3); ctx.lineTo(x + TILE - 3, y + TILE - 3);
        ctx.moveTo(x + TILE - 3, y + 3); ctx.lineTo(x + 3, y + TILE - 3);
        ctx.stroke();
      } else if (c === "B") {
        ctx.fillStyle = "#3d2c20";
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
        const spines = ["#8a4a3a", "#3a5a8a", "#c9a24b", "#4a7a52", "#7a4a7a", "#b8b0a0"];
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = spines[(tx * 7 + ty * 3 + i) % spines.length];
          ctx.fillRect(x + 5 + i * 4.4, y + 6, 3.4, TILE - 12);
        }
      } else if (c === "t") {
        ctx.fillStyle = "#5a4230";
        ctx.beginPath();
        ctx.roundRect(x + 1, y + 5, TILE - 2, TILE - 10, 4);
        ctx.fill();
        ctx.fillStyle = "#71563e";
        ctx.beginPath();
        ctx.roundRect(x + 4, y + 8, TILE - 8, TILE - 16, 3);
        ctx.fill();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(x + TILE / 2, y + TILE / 2, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (c === "p") {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + tx;
          const px = x + TILE / 2 + Math.cos(a) * 8;
          const py = y + TILE / 2 + Math.sin(a) * 8;
          ctx.fillStyle = i % 2 ? "#2e6b3e" : "#3a8550";
          ctx.beginPath();
          ctx.arc(px, py, 8.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#48a05e";
        ctx.beginPath();
        ctx.arc(x + TILE / 2, y + TILE / 2, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (c === "g") {
        ctx.fillStyle = "rgba(150,220,255,0.20)";
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = "rgba(190,235,255,0.75)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = "rgba(255,255,255,0.5)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + 7, y + TILE - 8);
        ctx.lineTo(x + TILE - 12, y + 7);
        ctx.stroke();
      } else if (c === "D" || c === "K") {
        const door = world.doors.get(`${tx},${ty}`);
        const open = door ? door.open : 0;
        ctx.fillStyle = pal.wallFace;
        ctx.fillRect(x, y, TILE, TILE);
        const slide = open * (TILE - 7);
        ctx.fillStyle = c === "K" ? "#4a3a52" : "#5d4a36";
        ctx.fillRect(x + 2 + slide, y + 3, TILE - 4 - slide, TILE - 6);
        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.fillRect(x + 2 + slide, y + 3, TILE - 4 - slide, 4);
        ctx.fillStyle = c === "K" ? (G.player.hasKeycard ? "#7dffb0" : "#ff5252") : "#e8c96a";
        ctx.beginPath();
        ctx.arc(x + TILE - 8, y + TILE / 2, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (c === "o") {
        ctx.fillStyle = "#22263a";
        ctx.beginPath();
        ctx.arc(x + TILE / 2, y + TILE / 2, 4.5, 0, Math.PI * 2);
        ctx.fill();
        const glow = ctx.createRadialGradient(x + 17, y + 17, 1, x + 17, y + 17, 17);
        glow.addColorStop(0, "rgba(255,226,150,0.95)");
        glow.addColorStop(1, "rgba(255,226,150,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x + 17, y + 17, 17, 0, Math.PI * 2);
        ctx.fill();
      } else if (c === "U") {
        ctx.fillStyle = "#2c3550";
        ctx.fillRect(x + 6, y + 4, TILE - 12, TILE - 8);
        ctx.fillStyle = "#43538a";
        ctx.fillRect(x + 9, y + 8, TILE - 18, 12);
        ctx.fillStyle = "#e8c96a";
        ctx.fillRect(x + 9, y + 20, TILE - 18, 2.5);
        if (!G.player.disguised) {
          ctx.fillStyle = "#cfd4ea";
          ctx.font = "bold 9px Georgia, serif";
          ctx.textAlign = "center";
          ctx.fillText("UNIFORM", x + 17, y + TILE - 1);
        }
      } else if (c === "k") {
        const bob = Math.sin(G.time * 3.4) * 2;
        ctx.save();
        ctx.translate(x + 17, y + 17 + bob);
        ctx.rotate(-0.4);
        ctx.fillStyle = "#a8e6ff";
        ctx.beginPath();
        ctx.roundRect(-9, -6, 18, 12, 2.5);
        ctx.fill();
        ctx.fillStyle = "#1d3a52";
        ctx.fillRect(-9, -2, 18, 3);
        ctx.restore();
      }
    }
  }
}

// One vision cone, ray-marched so walls bite chunks out of it.
function conePath(ctx, G, x, y, angle, halfAngle, range) {
  const rays = 26;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i <= rays; i++) {
    const a = angle - halfAngle + (i / rays) * halfAngle * 2;
    let d = range;
    for (let step = 12; step < range; step += 11) {
      const px = x + Math.cos(a) * step, py = y + Math.sin(a) * step;
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      const c = G.world.grid[ty]?.[tx];
      if (c === "#" || c === "B") { d = step; break; }
      if (c === "D" || c === "K") {
        const door = G.world.doors.get(`${tx},${ty}`);
        if (!door || door.open < 0.55) { d = step; break; }
      }
    }
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

function drawCones(ctx, G) {
  for (const cam of G.cameras) {
    if (cam.disabledT > 0) continue;
    const heat = cam.awareness;
    conePath(ctx, G, cam.x, cam.y, cam.angle, cam.viewHalfAngle, cam.viewRange);
    ctx.fillStyle = heat > 0.55 ? "rgba(255,82,82,0.26)" : heat > 0.1 ? "rgba(255,170,60,0.22)" : "rgba(120,200,255,0.15)";
    ctx.fill();
    ctx.strokeStyle = "rgba(160,220,255,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  for (const guard of G.guards) {
    if (guard.state === "down") continue;
    const heat = guard.state === "alert" ? 1 : guard.awareness;
    conePath(ctx, G, guard.x, guard.y, guard.angle, guard.viewHalfAngle, guard.viewRange);
    const grad = ctx.createRadialGradient(guard.x, guard.y, 8, guard.x, guard.y, guard.viewRange);
    if (guard.state === "alert") {
      grad.addColorStop(0, "rgba(255,70,60,0.40)");
      grad.addColorStop(1, "rgba(255,70,60,0.10)");
    } else if (heat > 0.3) {
      grad.addColorStop(0, "rgba(255,160,50,0.36)");
      grad.addColorStop(1, "rgba(255,160,50,0.08)");
    } else {
      grad.addColorStop(0, guard.flashlight ? "rgba(255,240,190,0.34)" : "rgba(255,214,110,0.26)");
      grad.addColorStop(1, "rgba(255,214,110,0.05)");
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = guard.state === "alert" ? "rgba(255,110,100,0.55)" : "rgba(255,224,150,0.32)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawLasers(ctx, G) {
  for (const laser of G.lasers) {
    const on = laser.isOn(G.time);
    for (const [ex, ey] of [[laser.x1, laser.y1], [laser.x2, laser.y2]]) {
      ctx.fillStyle = "#2a2f45";
      ctx.beginPath();
      ctx.arc(ex, ey, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = on ? "#ff5252" : "#5a3a3a";
      ctx.beginPath();
      ctx.arc(ex, ey, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    if (on) {
      ctx.strokeStyle = "rgba(255,60,60,0.30)";
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(laser.x1, laser.y1); ctx.lineTo(laser.x2, laser.y2); ctx.stroke();
      ctx.strokeStyle = "#ff6b6b";
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(laser.x1, laser.y1); ctx.lineTo(laser.x2, laser.y2); ctx.stroke();
    } else if (laser.disabledT <= 0) {
      ctx.strokeStyle = "rgba(255,107,107,0.20)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.moveTo(laser.x1, laser.y1); ctx.lineTo(laser.x2, laser.y2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const cam of G.cameras) {
    ctx.fillStyle = "#232842";
    ctx.beginPath();
    ctx.arc(cam.x, cam.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#4a5588";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const lensX = cam.x + Math.cos(cam.angle) * 7;
    const lensY = cam.y + Math.sin(cam.angle) * 7;
    ctx.fillStyle = cam.disabledT > 0 ? "#3a4055" : cam.awareness > 0.1 ? "#ff5252" : "#7fd4ff";
    ctx.beginPath();
    ctx.arc(lensX, lensY, 3.6, 0, Math.PI * 2);
    ctx.fill();
    if (cam.disabledT > 0) {
      ctx.fillStyle = "#8b92b8";
      ctx.font = "bold 10px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(`EMP ${Math.ceil(cam.disabledT)}`, cam.x, cam.y - 14);
    } else if (cam.awareness > 0.03) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(cam.x - 15, cam.y - 20, 30, 5);
      ctx.fillStyle = cam.awareness > 0.55 ? "#ff5252" : "#ffb35c";
      ctx.fillRect(cam.x - 15, cam.y - 20, 30 * cam.awareness, 5);
    }
  }
}

function drawObjectives(ctx, G) {
  for (const obj of G.world.objectives) {
    const pulse = 0.5 + Math.sin(G.time * 3.2) * 0.5;
    if (!obj.done) {
      const glow = ctx.createRadialGradient(obj.x, obj.y, 2, obj.x, obj.y, 34);
      glow.addColorStop(0, `rgba(232,201,106,${0.30 + pulse * 0.22})`);
      glow.addColorStop(1, "rgba(232,201,106,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(obj.x, obj.y, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    if (obj.kind === "steal") {
      ctx.fillStyle = "#3a3350";
      ctx.fillRect(obj.x - 11, obj.y + 4, 22, 10);
      if (!obj.done) {
        ctx.fillStyle = "#e8c96a";
        ctx.beginPath();
        ctx.moveTo(obj.x, obj.y - 14);
        ctx.lineTo(obj.x + 8, obj.y - 3);
        ctx.lineTo(obj.x, obj.y + 5);
        ctx.lineTo(obj.x - 8, obj.y - 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fff3c9";
        ctx.beginPath();
        ctx.moveTo(obj.x, obj.y - 14);
        ctx.lineTo(obj.x + 8, obj.y - 3);
        ctx.lineTo(obj.x - 8, obj.y - 3);
        ctx.closePath();
        ctx.fill();
      }
    } else if (obj.kind === "hack") {
      ctx.fillStyle = "#1d2438";
      ctx.beginPath();
      ctx.roundRect(obj.x - 14, obj.y - 12, 28, 24, 3);
      ctx.fill();
      ctx.fillStyle = obj.done ? "#2e7a4a" : "#123a52";
      ctx.fillRect(obj.x - 11, obj.y - 9, 22, 15);
      ctx.fillStyle = obj.done ? "#b8ffd0" : "#7fd4ff";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(obj.done ? "DONE" : "TAP", obj.x, obj.y + 1);
      if (!obj.done && obj.progress > 0) drawProgressRing(ctx, obj, "#7fd4ff");
    } else if (obj.kind === "sabotage") {
      ctx.fillStyle = obj.done ? "#33302c" : "#4a4038";
      ctx.beginPath();
      ctx.roundRect(obj.x - 13, obj.y - 13, 26, 26, 3);
      ctx.fill();
      ctx.strokeStyle = obj.done ? "#555" : "#ffb35c";
      ctx.lineWidth = 2;
      ctx.strokeRect(obj.x - 13, obj.y - 13, 26, 26);
      ctx.fillStyle = obj.done ? "#777" : "#ffd23e";
      ctx.font = "bold 13px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("⚡", obj.x, obj.y + 5);
      if (!obj.done && obj.progress > 0) drawProgressRing(ctx, obj, "#ffb35c");
    } else if (obj.kind === "rescue" && !obj.freed) {
      drawFigure(ctx, obj.x, obj.y, -Math.PI / 2, {
        coat: "#a03a5c", trim: "#f2c14e", skin: "#e8b48c", stepPhase: 0, still: true,
      });
      ctx.strokeStyle = "#c9b8a0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(obj.x, obj.y + 2, 10, 0.4, Math.PI - 0.4);
      ctx.stroke();
      ctx.fillStyle = "#f2c14e";
      ctx.font = "bold 11px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("!", obj.x, obj.y - 22 - pulse * 3);
    }
    if (obj.kind === "steal" && !obj.done && obj.progress > 0) drawProgressRing(ctx, obj, "#e8c96a");
  }
}

function drawProgressRing(ctx, obj, color) {
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(obj.x, obj.y, 21, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.arc(obj.x, obj.y, 21, -Math.PI / 2, -Math.PI / 2 + obj.progress * Math.PI * 2);
  ctx.stroke();
}

// A little top-down person: coat, shoulders, head, swinging feet, facing tick.
function drawFigure(ctx, x, y, angle, { coat, trim, skin, stepPhase, sneaking, down }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.beginPath();
  ctx.ellipse(2, 5, 13, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  if (down) {
    ctx.rotate(angle);
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.roundRect(-16, -8, 30, 16, 8);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(17, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#cfd4ea";
    ctx.font = "bold 11px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("z", 24, -8);
    ctx.restore();
    return;
  }
  ctx.rotate(angle);
  const squash = sneaking ? 0.86 : 1;
  ctx.scale(1, squash);
  const swing = Math.sin(stepPhase) * 6;
  ctx.fillStyle = "#171a2a";
  ctx.beginPath();
  ctx.arc(-6, -6 + swing * 0.5, 4.4, 0, Math.PI * 2);
  ctx.arc(-6, 6 - swing * 0.5, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 11, -0.9, 0.9);
  ctx.stroke();
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.arc(2, -11, 5, 0, Math.PI * 2);
  ctx.arc(2, 11, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(3, 0, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCharacters(ctx, G) {
  for (const guard of G.guards) {
    drawFigure(ctx, guard.x, guard.y, guard.angle, {
      coat: guard.state === "alert" ? "#7a2e35" : "#2e4470",
      trim: guard.state === "alert" ? "#ff8a7a" : "#c9a24b",
      skin: "#d9a678",
      stepPhase: guard.stepPhase,
      down: guard.state === "down",
    });
    // Cap brim so facing reads at a glance.
    if (guard.state !== "down") {
      ctx.fillStyle = "#1c2c4e";
      ctx.beginPath();
      ctx.arc(guard.x + Math.cos(guard.angle) * 8, guard.y + Math.sin(guard.angle) * 8, 5.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (guard.state !== "down" && guard.awareness > 0.03 && guard.state !== "alert") {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(guard.x - 15, guard.y - 24, 30, 5);
      ctx.fillStyle = guard.awareness > 0.6 ? "#ff5252" : "#ffb35c";
      ctx.fillRect(guard.x - 15, guard.y - 24, 30 * guard.awareness, 5);
    }
  }
  if (G.hostage) {
    drawFigure(ctx, G.hostage.x, G.hostage.y, G.hostage.angle, {
      coat: "#a03a5c", trim: "#f2c14e", skin: "#e8b48c", stepPhase: G.hostage.stepPhase,
    });
  }
  const p = G.player;
  drawFigure(ctx, p.x, p.y, p.angle, {
    coat: p.disguised ? "#2e4470" : "#241d3d",
    trim: p.disguised ? "#c9a24b" : "#e8c96a",
    skin: "#e8b48c",
    stepPhase: p.stepPhase,
    sneaking: p.sneaking,
  });
  // Hood point + a gold ring so the thief is never lost in the dark.
  ctx.strokeStyle = "rgba(232,201,106,0.85)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 15.5, 0, Math.PI * 2);
  ctx.stroke();
  if (p.disguised) {
    ctx.fillStyle = "#1c2c4e";
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(p.angle) * 8, p.y + Math.sin(p.angle) * 8, 5.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGadgetEffects(ctx, G) {
  const p = G.player;
  const gadget = GADGETS[p.selectedGadget];
  if ((p.gadgets[gadget.id] || 0) > 0 && !p.caught) {
    if (gadget.id === "stone" || gadget.id === "smoke" || gadget.id === "decoy") {
      const aim = G.aimPoint || p;
      const dx = aim.x - p.x, dy = aim.y - p.y;
      const dist = Math.hypot(dx, dy);
      const reach = Math.min(dist, gadget.id === "decoy" ? 90 : 305);
      const tx = p.x + (dist ? (dx / dist) * reach : 0);
      const ty = p.y + (dist ? (dy / dist) * reach : 0);
      ctx.strokeStyle = "rgba(232,217,160,0.5)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(232,217,160,0.9)";
      ctx.beginPath();
      ctx.arc(tx, ty, gadget.id === "smoke" ? 76 : 9, 0, Math.PI * 2);
      ctx.stroke();
    } else if (gadget.id === "emp") {
      ctx.strokeStyle = "rgba(127,212,255,0.35)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 178, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const proj of G.projectiles) {
    const lift = Math.sin(Math.min(1, proj.t) * Math.PI) * 22;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(proj.x, proj.y + 3, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = proj.kind === "stone" ? "#c9c2b4" : "#8b92b8";
    ctx.beginPath();
    ctx.arc(proj.x, proj.y - lift, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const decoy of G.decoys) {
    ctx.fillStyle = "#3a3f5c";
    ctx.beginPath();
    ctx.roundRect(decoy.x - 7, decoy.y - 7, 14, 14, 3);
    ctx.fill();
    ctx.fillStyle = Math.sin(G.time * 10) > 0 ? "#ffd23e" : "#8a6d1f";
    ctx.beginPath();
    ctx.arc(decoy.x, decoy.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const smoke of G.smokes) {
    const alpha = Math.min(0.62, smoke.life / smoke.maxLife * 0.85);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + G.time * 0.24;
      const r = smoke.radius * (0.34 + (i % 3) * 0.24);
      const px = smoke.x + Math.cos(a) * r * 0.62;
      const py = smoke.y + Math.sin(a) * r * 0.62;
      const grad = ctx.createRadialGradient(px, py, 2, px, py, r);
      grad.addColorStop(0, `rgba(196,202,222,${alpha})`);
      grad.addColorStop(1, "rgba(196,202,222,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParticles(ctx, G) {
  for (const part of G.particles) {
    const t = part.life / part.maxLife;
    if (part.ring) {
      ctx.strokeStyle = part.color;
      ctx.globalAlpha = t * 0.8;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.r + (part.maxR - part.r) * (1 - t), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = t;
      ctx.fillStyle = part.color;
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.size || 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function drawFloaters(ctx, G) {
  ctx.textAlign = "center";
  for (const floater of G.floaters) {
    const t = floater.life / floater.maxLife;
    ctx.globalAlpha = Math.min(1, t * 2);
    ctx.font = "bold 15px Georgia, serif";
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillText(floater.text, floater.x + 1, floater.y + 1);
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, floater.x, floater.y);
    ctx.globalAlpha = 1;
  }
}

// Darkness with holes punched for lamps, torches, the exit and the thief's own senses.
function drawLighting(ctx, G) {
  if (!darkness) {
    darkness = document.createElement("canvas");
    darkness.width = VIEW_W;
    darkness.height = VIEW_H;
  }
  const dctx = darkness.getContext("2d");
  dctx.globalCompositeOperation = "source-over";
  dctx.clearRect(0, 0, VIEW_W, VIEW_H);
  dctx.fillStyle = `rgba(4,6,18,${G.world.mission.ambient * 0.52})`;
  dctx.fillRect(0, 0, VIEW_W, VIEW_H);
  dctx.globalCompositeOperation = "destination-out";
  const punch = (wx, wy, radius, strength) => {
    const x = wx - G.cam.x, y = wy - G.cam.y;
    if (x < -radius || y < -radius || x > VIEW_W + radius || y > VIEW_H + radius) return;
    const grad = dctx.createRadialGradient(x, y, 4, x, y, radius);
    grad.addColorStop(0, `rgba(0,0,0,${strength})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    dctx.fillStyle = grad;
    dctx.beginPath();
    dctx.arc(x, y, radius, 0, Math.PI * 2);
    dctx.fill();
  };
  for (const lamp of G.world.lamps) punch(lamp.x, lamp.y, lamp.radius * 1.25, 0.96);
  for (const exit of G.world.exits) punch(exit.x, exit.y, 92, 0.75);
  for (const obj of G.world.objectives) if (!obj.done) punch(obj.x, obj.y, 74, 0.6);
  for (const guard of G.guards) {
    if (guard.state === "down") continue;
    punch(guard.x, guard.y, 64, 0.55);
    if (guard.flashlight) {
      punch(guard.x + Math.cos(guard.angle) * 130, guard.y + Math.sin(guard.angle) * 130, 150, 0.85);
    }
  }
  punch(G.player.x, G.player.y, 146, 0.82);
  ctx.drawImage(darkness, 0, 0);
  // A cold vignette to finish the frame.
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = "rgba(10,12,26,0.9)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(201,162,75,0.45)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawHud(ctx, G) {
  const mission = G.world.mission;
  // Objective panel, top-left.
  panel(ctx, 14, 14, 392, 86);
  ctx.textAlign = "left";
  ctx.fillStyle = "#e8c96a";
  ctx.font = "bold 17px Georgia, serif";
  const modeTag = G.ghostMode ? " · GHOST" : G.dailyKey ? " · DAILY" : "";
  ctx.fillText(`${mission.index}. ${mission.name}${modeTag}`, 28, 40);
  ctx.fillStyle = "#dfe4f5";
  ctx.font = "14.5px Georgia, serif";
  ctx.fillText(G.objectivesDone() ? "Objective complete — reach the EXIT" : mission.objective, 28, 63);
  const done = G.world.objectives.filter((o) => o.done || (o.kind === "rescue" && o.freed)).length;
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "13px Georgia, serif";
  ctx.fillText(`Objectives ${done}/${G.world.objectives.length}   ·   Time ${formatTime(G.stats.time)} / par ${formatTime(mission.par)}   ·   Seen ${G.stats.detections}×`, 28, 85);

  drawMinimap(ctx, G);
  drawGadgetBar(ctx, G);
  drawStatus(ctx, G);

  if (G.alarmT > 0) {
    const flash = Math.sin(G.time * 6) > -0.2;
    ctx.fillStyle = flash ? "rgba(140,26,26,0.88)" : "rgba(90,16,16,0.88)";
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - 215, 14, 430, 40, 9);
    ctx.fill();
    ctx.fillStyle = "#ffe3de";
    ctx.font = "bold 19px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`⚠ ALARM — EXIT SEALED ${Math.ceil(G.alarmT)}s`, VIEW_W / 2, 41);
  }

  // The eye: how close the nearest watcher is to certainty.
  const heat = G.maxAwareness;
  if (heat > 0.03) {
    const cx = VIEW_W / 2, cy = G.alarmT > 0 ? 86 : 52;
    ctx.fillStyle = "rgba(10,12,26,0.7)";
    ctx.beginPath();
    ctx.ellipse(cx, cy, 44, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = heat > 0.65 ? "#ff5252" : "#ffb35c";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 40, 17, 0, Math.PI, Math.PI + heat * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 40, 17, 0, 0, heat * Math.PI);
    ctx.stroke();
    ctx.fillStyle = heat > 0.65 ? "#ff5252" : "#ffd23e";
    ctx.beginPath();
    ctx.arc(cx, cy, 6 + heat * 4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (G.prompt) {
    ctx.font = "bold 17px Georgia, serif";
    const w = ctx.measureText(G.prompt).width + 34;
    panel(ctx, VIEW_W / 2 - w / 2, VIEW_H - 118, w, 36);
    ctx.fillStyle = "#f2e7c4";
    ctx.textAlign = "center";
    ctx.fillText(G.prompt, VIEW_W / 2, VIEW_H - 94);
  }

  if (G.tutorialText) {
    panel(ctx, VIEW_W / 2 - 330, VIEW_H - 172, 660, 42);
    ctx.fillStyle = "#dfe4f5";
    ctx.font = "15.5px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(G.tutorialText, VIEW_W / 2, VIEW_H - 145);
  }
}

function drawMinimap(ctx, G) {
  const { world } = G;
  const scale = Math.min(196 / world.w, 150 / world.h);
  const w = world.w * scale, h = world.h * scale;
  const x0 = VIEW_W - w - 14, y0 = 14;
  panel(ctx, x0 - 8, y0 - 8, w + 16, h + 30);
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "bold 10.5px Georgia, serif";
  ctx.textAlign = "left";
  ctx.fillText("FLOOR PLAN", x0, y0 + h + 17);
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      const c = world.grid[ty][tx];
      if (c === "#") ctx.fillStyle = "#454e75";
      else if (c === "X") ctx.fillStyle = G.objectivesDone() ? "#3ddc84" : "#8a4a4a";
      else if (c === ",") ctx.fillStyle = "#141830";
      else ctx.fillStyle = "#232842";
      ctx.fillRect(x0 + tx * scale, y0 + ty * scale, scale + 0.5, scale + 0.5);
    }
  }
  const dot = (wx, wy, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x0 + (wx / TILE) * scale, y0 + (wy / TILE) * scale, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const obj of world.objectives) if (!obj.done) dot(obj.x, obj.y, "#e8c96a", 3.2);
  for (const guard of G.guards) {
    if (guard.state === "down") dot(guard.x, guard.y, "#5a6078", 2.4);
    else dot(guard.x, guard.y, guard.state === "alert" ? "#ff5252" : guard.awareness > 0.3 ? "#ffb35c" : "#8fb7ff", 2.8);
  }
  if (G.hostage) dot(G.hostage.x, G.hostage.y, "#f28bb4", 3);
  dot(G.player.x, G.player.y, "#ffffff", 3.6);
  ctx.strokeStyle = "#e8c96a";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x0 + (G.player.x / TILE) * scale, y0 + (G.player.y / TILE) * scale, 5.4, 0, Math.PI * 2);
  ctx.stroke();
}

function drawGadgetBar(ctx, G) {
  const p = G.player;
  const slotW = 118, slotH = 62;
  const x0 = 14, y0 = VIEW_H - slotH - 14;
  GADGETS.forEach((gadget, i) => {
    const x = x0 + i * (slotW + 8);
    const selected = i === p.selectedGadget;
    const count = p.gadgets[gadget.id] || 0;
    ctx.fillStyle = selected ? "rgba(58,48,20,0.92)" : "rgba(10,12,26,0.78)";
    ctx.beginPath();
    ctx.roundRect(x, y0, slotW, slotH, 9);
    ctx.fill();
    ctx.strokeStyle = selected ? "#e8c96a" : "rgba(140,150,190,0.4)";
    ctx.lineWidth = selected ? 2.2 : 1.1;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = selected ? "#ffe9a8" : "#cfd4ea";
    ctx.font = "bold 15px Georgia, serif";
    ctx.fillText(`${gadget.key} ${gadget.name}`, x + 10, y0 + 22);
    ctx.fillStyle = count > 0 ? "#9fe8b0" : "#ff8a7a";
    ctx.font = "bold 16px Georgia, serif";
    ctx.fillText(`× ${count}`, x + 10, y0 + 46);
    if (selected) {
      ctx.fillStyle = "#b9c0dd";
      ctx.font = "11px Georgia, serif";
      ctx.fillText(gadget.hint.split(":")[0] + " — click", x + 44, y0 + 46);
    }
  });
}

function drawStatus(ctx, G) {
  const p = G.player;
  const w = 252, h = 86;
  const x0 = VIEW_W - w - 14, y0 = VIEW_H - h - 14;
  panel(ctx, x0, y0, w, h);
  ctx.textAlign = "left";
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "bold 11px Georgia, serif";
  ctx.fillText("LIGHT ON YOU", x0 + 14, y0 + 22);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x0 + 14, y0 + 29, w - 28, 10);
  const grad = ctx.createLinearGradient(x0 + 14, 0, x0 + w - 14, 0);
  grad.addColorStop(0, "#3a4a8a");
  grad.addColorStop(0.55, "#c9a24b");
  grad.addColorStop(1, "#ffe9a8");
  ctx.fillStyle = grad;
  ctx.fillRect(x0 + 14, y0 + 29, (w - 28) * p.light, 10);
  ctx.fillStyle = "#dfe4f5";
  ctx.font = "14px Georgia, serif";
  const stance = p.dragging ? "Dragging a body" : p.sneaking ? "Sneaking — silent" : p.sprinting ? "SPRINTING — loud!" : p.inPlant ? "Hidden in foliage" : "Walking";
  ctx.fillText(stance, x0 + 14, y0 + 60);
  const tags = [];
  if (p.disguised) tags.push("disguised");
  if (p.hasKeycard) tags.push("keycard");
  if (G.audio.muted) tags.push("muted (M)");
  ctx.fillStyle = "#9fe8b0";
  ctx.font = "13px Georgia, serif";
  ctx.fillText(tags.join("   "), x0 + 14, y0 + 79);
}
