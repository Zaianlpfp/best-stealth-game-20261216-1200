// ui.js — title, campaign map, briefing, pause, results and caught screens.
import { MISSIONS } from "./missions.js";
import { formatTime } from "./save.js";
import { VIEW_H, VIEW_W } from "./render.js";

export function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "";
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

export function button(G, ctx, x, y, w, h, label, action, opts = {}) {
  const hover = !opts.disabled
    && G.input.mouse.x >= x && G.input.mouse.x <= x + w
    && G.input.mouse.y >= y && G.input.mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? "rgba(30,34,54,0.75)" : hover ? "rgba(84,66,26,0.95)" : "rgba(16,19,38,0.88)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = opts.disabled ? "rgba(120,128,160,0.35)" : hover ? "#ffe9a8" : "rgba(201,162,75,0.65)";
  ctx.lineWidth = hover ? 2.2 : 1.3;
  ctx.stroke();
  ctx.fillStyle = opts.disabled ? "#6a7194" : "#f2e7c4";
  ctx.font = `bold ${opts.fontSize || 18}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText(label, x + w / 2, y + h / 2 + (opts.fontSize || 18) * 0.36);
  if (!opts.disabled) G.buttons.push({ x, y, w, h, action });
  return hover;
}

function dimBackdrop(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(5,6,16,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export function drawTitle(G, ctx) {
  dimBackdrop(ctx, 0.55);
  ctx.textAlign = "center";
  ctx.fillStyle = "#e8c96a";
  ctx.font = "600 21px Georgia, serif";
  ctx.fillText("T W E L V E   N I G H T S   O F   Q U I E T   T H E F T", VIEW_W / 2, 118);
  ctx.fillStyle = "#f5edd2";
  ctx.font = "bold 104px Georgia, serif";
  ctx.shadowColor = "rgba(232,201,106,0.45)";
  ctx.shadowBlur = 34;
  ctx.fillText("VELVET HOUR", VIEW_W / 2, 222);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#c9cede";
  ctx.font = "italic 20px Georgia, serif";
  ctx.fillText("Slip past the cones. Mind the cameras. Leave no one awake to remember you.", VIEW_W / 2, 262);

  const bx = VIEW_W / 2 - 190;
  button(G, ctx, bx, 302, 380, 54, `▶  Campaign — Mission ${Math.min(G.save.unlocked, 12)} of 12`, "campaign");
  const daily = G.dailyInfo;
  button(G, ctx, bx, 368, 380, 54, `☀  Daily Challenge — ${daily.mission.name}`, "daily");
  button(G, ctx, bx, 434, 380, 54, `👻  Ghost Mode: ${G.ghostMode ? "ON — seen = failed" : "OFF"}`, "ghost");
  button(G, ctx, bx, 500, 184, 50, "How to Play", "help");
  button(G, ctx, bx + 196, 500, 184, 50, G.audio.muted ? "🔇 Sound: Off" : "🔊 Sound: On", "mute");

  ctx.fillStyle = "#9aa3c7";
  ctx.font = "16.5px Georgia, serif";
  ctx.fillText("12 missions · vision cones · CCTV sweeps · laser tripwires · disguises · 4 gadgets · S-rank grades", VIEW_W / 2, 606);
  const grades = Object.values(G.save.grades);
  if (grades.length) {
    ctx.fillStyle = "#e8c96a";
    ctx.font = "15px Georgia, serif";
    ctx.fillText(`Campaign: ${grades.length}/12 missions cleared · ${grades.filter((g) => g === "S").length} S-ranks`, VIEW_W / 2, 636);
  }
  if (G.showHelp) drawHelp(G, ctx);
}

function drawHelp(G, ctx) {
  dimBackdrop(ctx, 0.82);
  const x = VIEW_W / 2 - 430, y = 74, w = 860, h = 572;
  ctx.fillStyle = "rgba(12,14,30,0.97)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(201,162,75,0.7)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#e8c96a";
  ctx.font = "bold 30px Georgia, serif";
  ctx.fillText("How to vanish", x + 42, y + 56);
  const lines = [
    ["WASD / Arrows", "Move. The mouse aims your gadgets."],
    ["Shift (hold)", "Sneak: silent, harder to see, crawl under laser beams."],
    ["Space (hold)", "Sprint: fast and loud. Guards hear you through walls, faintly."],
    ["1–4 + Click", "Stone (distract) · Smoke (blind) · EMP (kill cameras/lasers) · Decoy (lure)."],
    ["F", "Non-lethal takedown from behind. Then drag the body into shadow with E."],
    ["E (hold)", "Steal, hack, plant charges. E also frees hostages and takes uniforms."],
    ["Light meter", "Shadow is armour. Lamps, torches and open floor betray you."],
    ["The eye", "Fills as a watcher grows certain. Break line of sight to cool it down."],
    ["Alarm", "Spotted, filmed or tripped: the exit seals and patrols quicken. Hide."],
    ["Grades", "S-rank wants speed, silence and untouched guards. Ghost mode: seen = failed."],
  ];
  ctx.font = "16.5px Georgia, serif";
  lines.forEach(([key, text], i) => {
    const ly = y + 104 + i * 40;
    ctx.fillStyle = "#ffe9a8";
    ctx.font = "bold 16.5px Georgia, serif";
    ctx.fillText(key, x + 42, ly);
    ctx.fillStyle = "#dfe4f5";
    ctx.font = "16.5px Georgia, serif";
    ctx.fillText(text, x + 238, ly);
  });
  button(G, ctx, VIEW_W / 2 - 110, y + h - 66, 220, 48, "Back", "help");
}

export function drawCampaign(G, ctx) {
  dimBackdrop(ctx, 0.78);
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5edd2";
  ctx.font = "bold 44px Georgia, serif";
  ctx.fillText("The Twelve Nights", VIEW_W / 2, 76);
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "italic 17px Georgia, serif";
  ctx.fillText(G.ghostMode ? "Ghost mode is ON — one glimpse ends the night." : "Choose a night. Earn the grade. Leave no trace.", VIEW_W / 2, 106);

  // A winding path of twelve nodes across the city.
  const positions = MISSIONS.map((mission, i) => {
    const col = i % 6;
    const row = Math.floor(i / 6);
    const x = 150 + col * 196 + (row ? 40 : 0);
    const y = 238 + row * 252 + Math.sin(i * 1.4) * 26;
    return { mission, x: row ? VIEW_W - x + 40 : x, y };
  });
  ctx.strokeStyle = "rgba(201,162,75,0.4)";
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  positions.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.setLineDash([]);

  for (const { mission, x, y } of positions) {
    const unlocked = mission.index <= G.save.unlocked;
    const grade = G.save.grades[mission.id];
    const ghostGrade = G.save.ghostGrades[mission.id];
    const hover = unlocked && Math.hypot(G.input.mouse.x - x, G.input.mouse.y - y) < 44;
    ctx.fillStyle = unlocked ? (hover ? "#6b551f" : "#232842") : "#141830";
    ctx.beginPath();
    ctx.arc(x, y, hover ? 47 : 43, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = unlocked ? "#e8c96a" : "rgba(120,128,160,0.4)";
    ctx.lineWidth = hover ? 3 : 1.8;
    ctx.stroke();
    ctx.textAlign = "center";
    if (unlocked) {
      ctx.fillStyle = "#f5edd2";
      ctx.font = "bold 30px Georgia, serif";
      ctx.fillText(String(mission.index), x, y + 4);
      if (grade) {
        ctx.fillStyle = grade === "S" ? "#ffd23e" : "#9fe8b0";
        ctx.font = "bold 21px Georgia, serif";
        ctx.fillText(grade, x + 36, y - 30);
      }
      if (ghostGrade) {
        ctx.fillStyle = "#c9b8ff";
        ctx.font = "15px Georgia, serif";
        ctx.fillText("👻", x - 38, y - 28);
      }
      G.buttons.push({ x: x - 46, y: y - 46, w: 92, h: 92, action: `mission:${mission.id}` });
    } else {
      ctx.fillStyle = "#565e82";
      ctx.font = "26px Georgia, serif";
      ctx.fillText("✕", x, y + 10);
    }
    ctx.fillStyle = unlocked ? "#e8e2cc" : "#565e82";
    ctx.font = "bold 15.5px Georgia, serif";
    ctx.fillText(mission.name, x, y + 70);
    if (unlocked) {
      ctx.fillStyle = "#8b92b8";
      ctx.font = "12px Georgia, serif";
      ctx.fillText(`${mission.guards.length} guards · ${mission.cameras.length} cams · ${mission.lasers.length} lasers`, x, y + 90);
    }
  }

  button(G, ctx, 40, VIEW_H - 72, 170, 50, "← Title", "title");
  button(G, ctx, VIEW_W - 470, VIEW_H - 72, 200, 50, `👻 Ghost: ${G.ghostMode ? "ON" : "OFF"}`, "ghost");
  button(G, ctx, VIEW_W - 254, VIEW_H - 72, 214, 50, `☀ Daily: ${G.dailyInfo.mission.name.split(" ").slice(-1)[0]}`, "daily");
}

export function drawBriefing(G, ctx) {
  dimBackdrop(ctx, 0.8);
  const mission = G.briefingMission;
  const x = VIEW_W / 2 - 440, y = 64, w = 880, h = 592;
  ctx.fillStyle = "rgba(12,14,30,0.96)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(201,162,75,0.7)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "600 16px Georgia, serif";
  ctx.fillText(`NIGHT ${mission.index} OF 12 · ${mission.place.toUpperCase()}`, x + 46, y + 54);
  ctx.fillStyle = "#f5edd2";
  ctx.font = "bold 52px Georgia, serif";
  ctx.fillText(mission.name, x + 46, y + 112);
  ctx.fillStyle = "#d7dbee";
  ctx.font = "italic 19px Georgia, serif";
  wrapText(ctx, mission.brief, x + 46, y + 156, w - 92, 28);

  ctx.fillStyle = "#e8c96a";
  ctx.font = "bold 19px Georgia, serif";
  ctx.fillText("Objective", x + 46, y + 262);
  ctx.fillStyle = "#f2e7c4";
  ctx.font = "19px Georgia, serif";
  ctx.fillText(mission.objective, x + 46, y + 292);

  const facts = [
    [`${mission.guards.length}`, "guards on patrol"],
    [`${mission.cameras.length}`, "CCTV cameras"],
    [`${mission.lasers.length}`, "laser tripwires"],
    [formatTime(mission.par), "par time for S-rank"],
  ];
  facts.forEach(([big, small], i) => {
    const fx = x + 46 + i * 198;
    ctx.fillStyle = "#232842";
    ctx.beginPath();
    ctx.roundRect(fx, y + 322, 182, 86, 10);
    ctx.fill();
    ctx.fillStyle = "#ffe9a8";
    ctx.font = "bold 34px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(big, fx + 91, y + 364);
    ctx.fillStyle = "#9aa3c7";
    ctx.font = "13.5px Georgia, serif";
    ctx.fillText(small, fx + 91, y + 390);
    ctx.textAlign = "left";
  });

  const gadgetText = Object.entries(mission.gadgets)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${id} ×${n}`)
    .join("   ·   ");
  ctx.fillStyle = "#c9cede";
  ctx.font = "16.5px Georgia, serif";
  ctx.fillText(`Kit: ${gadgetText}`, x + 46, y + 446);
  const best = G.save.grades[mission.id];
  ctx.fillStyle = "#9aa3c7";
  ctx.fillText(
    best ? `Best grade ${best} · best time ${formatTime(G.save.bestTimes[mission.id] || 0)}` : "Never cleared. Tonight could be the night.",
    x + 46, y + 476,
  );
  if (G.ghostMode) {
    ctx.fillStyle = "#c9b8ff";
    ctx.fillText("👻 Ghost mode: a single full detection fails the mission.", x + 46, y + 504);
  }

  button(G, ctx, x + 46, y + h - 76, 200, 54, "← Map", "campaign");
  button(G, ctx, x + w - 300, y + h - 76, 254, 54, "Begin the Night ▶", "begin");
}

export function drawPause(G, ctx) {
  dimBackdrop(ctx, 0.72);
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5edd2";
  ctx.font = "bold 52px Georgia, serif";
  ctx.fillText("Holding Breath", VIEW_W / 2, 210);
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "italic 18px Georgia, serif";
  ctx.fillText("The guards wait. They are good at that.", VIEW_W / 2, 246);
  const bx = VIEW_W / 2 - 170;
  button(G, ctx, bx, 292, 340, 54, "▶  Resume", "resume");
  button(G, ctx, bx, 358, 340, 54, "↻  Restart Mission", "restart");
  button(G, ctx, bx, 424, 340, 54, "Campaign Map", "campaign");
  button(G, ctx, bx, 490, 340, 54, G.audio.muted ? "🔇 Sound: Off" : "🔊 Sound: On", "mute");
}

export function drawResults(G, ctx) {
  dimBackdrop(ctx, 0.76);
  const { result, mission } = G;
  ctx.textAlign = "center";
  ctx.fillStyle = "#9fe8b0";
  ctx.font = "600 20px Georgia, serif";
  ctx.fillText("N I G H T   C O M P L E T E", VIEW_W / 2, 104);
  ctx.fillStyle = "#f5edd2";
  ctx.font = "bold 46px Georgia, serif";
  ctx.fillText(mission.name, VIEW_W / 2, 156);

  const pop = Math.min(1, G.screenT * 2.2);
  const size = 150 * (0.6 + pop * 0.4);
  ctx.fillStyle = result.grade === "S" ? "#ffd23e" : "#e8e2cc";
  ctx.font = `bold ${size}px Georgia, serif`;
  ctx.shadowColor = "rgba(255,210,62,0.55)";
  ctx.shadowBlur = result.grade === "S" ? 42 : 12;
  ctx.fillText(result.grade, VIEW_W / 2, 330);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "17px Georgia, serif";
  ctx.fillText(`Score ${result.score}`, VIEW_W / 2, 366);

  const rows = [
    ["Time", `${formatTime(result.time)}  (par ${formatTime(mission.par)})`],
    ["Times seen", result.detections === 0 ? "Never — a ghost story" : `${result.detections}×`],
    ["Alarms raised", `${result.alarms}`],
    ["Guards put to sleep", result.takedowns === 0 ? "None — untouched" : `${result.takedowns}`],
    ["Bodies discovered", `${result.bodiesFound}`],
  ];
  ctx.font = "18px Georgia, serif";
  rows.forEach(([label, value], i) => {
    const ry = 414 + i * 34;
    ctx.textAlign = "right";
    ctx.fillStyle = "#9aa3c7";
    ctx.fillText(label, VIEW_W / 2 - 24, ry);
    ctx.textAlign = "left";
    ctx.fillStyle = "#f2e7c4";
    ctx.fillText(value, VIEW_W / 2 + 24, ry);
  });

  const bx = VIEW_W / 2 - 330;
  if (mission.index < 12) button(G, ctx, bx, 604, 210, 54, "Next Night ▶", "next");
  else button(G, ctx, bx, 604, 210, 54, "Campaign Map", "campaign");
  button(G, ctx, bx + 226, 604, 208, 54, "↻ Replay", "restart");
  button(G, ctx, bx + 450, 604, 210, 54, "Map", "campaign");
}

export function drawCaught(G, ctx) {
  dimBackdrop(ctx, 0.78);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ff8a7a";
  ctx.font = "bold 88px Georgia, serif";
  ctx.shadowColor = "rgba(255,82,82,0.5)";
  ctx.shadowBlur = 36;
  ctx.fillText(G.caughtReason === "ghost" ? "SEEN" : "CAUGHT", VIEW_W / 2, 252);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#d7dbee";
  ctx.font = "italic 20px Georgia, serif";
  ctx.fillText(
    G.caughtReason === "ghost"
      ? "Ghost mode allows no witnesses. The night resets."
      : "A hand on your collar. The velvet hour ends early — this time.",
    VIEW_W / 2, 302,
  );
  const bx = VIEW_W / 2 - 240;
  button(G, ctx, bx, 368, 230, 56, "↻ Try Again", "restart");
  button(G, ctx, bx + 250, 368, 230, 56, "Map", "campaign");
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "15.5px Georgia, serif";
  ctx.fillText("Tip: shadow, smoke and patience. Sprinting is a confession.", VIEW_W / 2, 478);
}
