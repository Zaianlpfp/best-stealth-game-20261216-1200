// main.js — VELVET HOUR: screens, the game loop, alarms, tutorial and screenshot staging.
import { AudioEngine } from "./audio.js";
import { Camera, Guard, Laser } from "./guards.js";
import { Input } from "./input.js";
import { MISSIONS, TILE, dailyMission, missionById } from "./missions.js";
import { Player, updateDoors, updateGadgets, updateHostage } from "./player.js";
import { VIEW_H, VIEW_W, drawMission } from "./render.js";
import { gradeRun, loadSave, recordResult, storeSave } from "./save.js";
import { drawBriefing, drawCampaign, drawCaught, drawPause, drawResults, drawTitle } from "./ui.js";
import { parseWorld } from "./world.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);

const G = {
  screen: "title",               // title | campaign | briefing | play | pause | results | caught
  input: new Input(canvas),
  audio: new AudioEngine(),
  save: loadSave(),
  ghostMode: false,
  showHelp: false,
  buttons: [],
  time: 0,
  screenT: 0,
  dailyInfo: dailyMission(),
  dailyKey: null,
  briefingMission: MISSIONS[0],
  mission: MISSIONS[0],
  world: null, player: null, guards: [], cameras: [], lasers: [],
  smokes: [], projectiles: [], decoys: [], particles: [], floaters: [],
  hostage: null,
  cam: { x: 0, y: 0 },
  aimPoint: { x: 0, y: 0 },
  prompt: "",
  tutorialText: "",
  tutorialStep: 0,
  alarmT: 0,
  alarmBellT: 0,
  maxAwareness: 0,
  stats: { time: 0, detections: 0, alarms: 0, takedowns: 0, bodiesFound: 0 },
  result: null,
  caughtReason: "guard",
  shotMode: params.has("shot"),
};
G.audio.setMuted(G.save.muted);

G.screenToWorld = (sx, sy) => ({ x: sx + G.cam.x, y: sy + G.cam.y });
G.addFloater = (x, y, text, color) => {
  G.floaters.push({ x, y, text, color, life: 1.7, maxLife: 1.7 });
};
G.emitNoise = (x, y, radius) => {
  for (const guard of G.guards) guard.hearNoise(G, { x, y, radius });
};
G.objectivesDone = () => G.world.objectives.every(
  (o) => o.done || (o.kind === "rescue" && o.freed),
);
G.raiseAlarm = (x, y, source) => {
  if (G.alarmT <= 0) G.stats.alarms += 1;
  G.alarmT = Math.max(G.alarmT, 15);
  if (G.time - G.alarmBellT > 4) {
    G.alarmBellT = G.time;
    G.audio.alarmBell();
  }
  if (source === "laser" || source === "body") {
    for (const guard of G.guards) {
      if (guard.state === "patrol" || guard.state === "return") {
        guard.state = "suspicious";
        guard.awareness = Math.max(guard.awareness, 0.5);
        guard.investigate = { x, y };
        guard.path = [];
      }
    }
  }
};
G.caughtBy = () => {
  if (G.screen !== "play") return;
  G.player.caught = true;
  G.caughtReason = "guard";
  G.audio.caught();
  setScreen("caught");
};
G.failGhost = () => {
  if (G.screen !== "play") return;
  G.player.caught = true;
  G.caughtReason = "ghost";
  G.audio.caught();
  setScreen("caught");
};
G.completeMission = () => {
  if (G.screen !== "play") return;
  const graded = gradeRun(G.mission, { ...G.stats, ghost: G.ghostMode });
  G.result = { ...graded, ...G.stats, ghost: G.ghostMode, dailyKey: G.dailyKey };
  if (!G.shotMode) {
    recordResult(G.save, G.mission, G.result);
    if (G.mission.index === 1) { G.save.seenTutorial = true; storeSave(G.save); }
  }
  G.audio.missionClear();
  G.audio.gradeSting(graded.grade);
  setScreen("results");
};

function setScreen(screen) {
  G.screen = screen;
  G.screenT = 0;
  G.buttons = [];
}

function startMission(mission, opts = {}) {
  G.mission = mission;
  G.dailyKey = opts.dailyKey || null;
  G.world = parseWorld(mission);
  G.player = new Player(G.world, mission);
  const speedBonus = opts.speedBonus || 0;
  G.guards = mission.guards.map((def, i) => new Guard(def, i, speedBonus));
  for (let i = 0; i < (opts.extraGuards || 0); i++) {
    const def = mission.guards[i % mission.guards.length];
    const reversed = { ...def, path: [...def.path].reverse() };
    G.guards.push(new Guard(reversed, G.guards.length, speedBonus + 0.04));
  }
  G.cameras = mission.cameras.map((def, i) => new Camera(def, i));
  G.lasers = mission.lasers.map((def) => new Laser(def));
  G.smokes = []; G.projectiles = []; G.decoys = []; G.particles = []; G.floaters = [];
  G.hostage = null;
  G.alarmT = 0;
  G.maxAwareness = 0;
  G.stats = { time: 0, detections: 0, alarms: 0, takedowns: 0, bodiesFound: 0 };
  G.tutorialStep = 0;
  G.tutorialText = "";
  G.audio.setMissionKey(mission.keyRoot);
  snapCamera();
  setScreen("play");
}

// The title backdrop: the finale vault, patrolled, with the thief already inside.
function loadDemoBackdrop() {
  const mission = MISSIONS[11];
  G.mission = mission;
  G.world = parseWorld(mission);
  G.player = new Player(G.world, mission);
  G.player.x = 17.5 * TILE; G.player.y = 10.5 * TILE;
  G.player.sneaking = true;
  G.player.angle = -0.6;
  G.guards = mission.guards.map((def, i) => new Guard(def, i));
  G.cameras = mission.cameras.map((def, i) => new Camera(def, i));
  G.lasers = mission.lasers.map((def) => new Laser(def));
  G.smokes = []; G.projectiles = []; G.decoys = []; G.particles = []; G.floaters = [];
  G.hostage = null;
  G.alarmT = 0;
  G.stats = { time: 0, detections: 0, alarms: 0, takedowns: 0, bodiesFound: 0 };
  G.audio.setMissionKey(mission.keyRoot);
  snapCamera();
}

function snapCamera() {
  G.cam.x = clampCam(G.player.x - VIEW_W / 2, G.world.widthPx - VIEW_W);
  G.cam.y = clampCam(G.player.y - VIEW_H / 2, G.world.heightPx - VIEW_H);
}

function clampCam(value, max) {
  if (max <= 0) return max / 2;
  return Math.max(0, Math.min(max, value));
}

function updateCamera(dt) {
  const tx = clampCam(G.player.x - VIEW_W / 2, G.world.widthPx - VIEW_W);
  const ty = clampCam(G.player.y - VIEW_H / 2, G.world.heightPx - VIEW_H);
  const k = Math.min(1, dt * 5);
  G.cam.x += (tx - G.cam.x) * k;
  G.cam.y += (ty - G.cam.y) * k;
}

const TUTORIAL = [
  "WASD to move. The gold ring is you; the pale wedges are guard vision.",
  "Hold Shift to sneak — slower, silent, and shadow hides you (watch the light meter).",
  "Press 1 and click to throw a stone. Guards investigate the clink.",
  "Reach the Sunfall Vase in the north-east gallery. Hold E to steal it.",
  "Now reach the green EXIT. Unseen is worth more than fast.",
];

function updateTutorial() {
  if (G.mission.index !== 1 || G.dailyKey) { G.tutorialText = ""; return; }
  const p = G.player;
  if (G.tutorialStep === 0 && G.stats.time > 2.2) G.tutorialStep = 1;
  else if (G.tutorialStep === 1 && p.sneaking && G.stats.time > 5) G.tutorialStep = 2;
  else if (G.tutorialStep === 2 && p.gadgets.stone < G.mission.gadgets.stone) G.tutorialStep = 3;
  else if (G.tutorialStep === 3 && G.objectivesDone()) G.tutorialStep = 4;
  G.tutorialText = TUTORIAL[G.tutorialStep] || "";
}

function updatePlay(dt) {
  G.time += dt;
  G.stats.time += dt;
  G.alarmT = Math.max(0, G.alarmT - dt);
  G.player.update(G, dt);
  for (const guard of G.guards) guard.update(G, dt);
  for (const cam of G.cameras) cam.update(G, dt);
  for (const laser of G.lasers) laser.update(G, dt);
  updateGadgets(G, dt);
  updateHostage(G, dt);
  updateDoors(G, dt);
  updateCamera(dt);
  updateTutorial();
  G.maxAwareness = Math.max(
    0,
    ...G.guards.map((g) => (g.state === "alert" ? 1 : g.awareness)),
    ...G.cameras.map((c) => c.awareness),
  );
  G.audio.alertLevel = G.alarmT > 0 ? Math.max(0.65, G.maxAwareness) : G.maxAwareness;
  for (const floater of G.floaters) { floater.life -= dt; floater.y -= dt * 22; }
  G.floaters = G.floaters.filter((f) => f.life > 0);
  for (const part of G.particles) {
    part.life -= dt;
    if (!part.ring) { part.x += part.vx * dt; part.y += part.vy * dt; part.vx *= 0.92; part.vy *= 0.92; }
  }
  G.particles = G.particles.filter((p) => p.life > 0);
}

function updateDemo(dt) {
  G.time += dt;
  for (const guard of G.guards) {
    guard.awareness = 0;
    if (guard.state !== "patrol") { guard.state = "patrol"; guard.path = []; }
    guard.update(G, dt);
    guard.awareness = 0;
  }
  for (const cam of G.cameras) { cam.awareness = 0; cam.update(G, dt); cam.awareness = 0; }
  G.player.light = 0.2;
  updateDoors(G, dt);
}

function handleAction(action) {
  G.audio.ensureStarted();
  if (action === "campaign") { G.audio.uiClick(); setScreen("campaign"); }
  else if (action === "title") { G.audio.uiBack(); loadDemoBackdrop(); setScreen("title"); }
  else if (action === "daily") {
    G.audio.uiClick();
    startMission(G.dailyInfo.mission, {
      dailyKey: G.dailyInfo.key,
      extraGuards: G.dailyInfo.extraGuards,
      speedBonus: G.dailyInfo.speedBonus,
    });
    G.addFloater(G.player.x, G.player.y - 40, `Daily Challenge ${G.dailyInfo.key}`, "#e8c96a");
  }
  else if (action === "ghost") { G.ghostMode = !G.ghostMode; G.audio.uiClick(); }
  else if (action === "help") { G.showHelp = !G.showHelp; G.audio.uiClick(); }
  else if (action === "mute") toggleMute();
  else if (action.startsWith("mission:")) {
    G.briefingMission = missionById(action.slice(8));
    G.audio.uiClick();
    setScreen("briefing");
  }
  else if (action === "begin") { G.audio.uiClick(); startMission(G.briefingMission); }
  else if (action === "resume") { G.audio.uiClick(); setScreen("play"); }
  else if (action === "restart") {
    G.audio.uiClick();
    if (G.dailyKey) {
      startMission(G.mission, { dailyKey: G.dailyKey, extraGuards: G.dailyInfo.extraGuards, speedBonus: G.dailyInfo.speedBonus });
    } else startMission(G.mission);
  }
  else if (action === "next") {
    G.audio.uiClick();
    const next = MISSIONS[G.mission.index] || MISSIONS[0];
    G.briefingMission = next;
    setScreen("briefing");
  }
}

function toggleMute() {
  G.audio.setMuted(!G.audio.muted);
  G.save.muted = G.audio.muted;
  storeSave(G.save);
}

function handleInput() {
  const input = G.input;
  if (input.anyGesture) G.audio.ensureStarted();
  if (input.hit("m")) toggleMute();
  if (G.screen === "play" && (input.hit("p") || input.hit("escape"))) setScreen("pause");
  else if (G.screen === "pause" && (input.hit("p") || input.hit("escape"))) setScreen("play");
  else if (G.screen === "title" && input.hit("enter")) handleAction("campaign");
  else if (G.screen === "briefing" && input.hit("enter")) handleAction("begin");
  else if (G.screen === "results" && input.hit("enter")) handleAction(G.mission.index < 12 ? "next" : "campaign");
  else if (G.screen === "caught" && input.hit("enter")) handleAction("restart");
  if (input.mouse.clicked && G.screen !== "play") {
    const { x, y } = input.mouse;
    const hit = [...G.buttons].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) handleAction(hit.action);
  }
}

function draw() {
  G.buttons = [];
  if (G.screen === "play" || G.screen === "pause" || G.screen === "results" || G.screen === "caught") {
    drawMission(ctx, G);
    if (G.screen === "pause") drawPause(G, ctx);
    if (G.screen === "results") drawResults(G, ctx);
    if (G.screen === "caught") drawCaught(G, ctx);
  } else {
    drawMission(ctx, G, { hud: false });
    if (G.screen === "title") drawTitle(G, ctx);
    if (G.screen === "campaign") drawCampaign(G, ctx);
    if (G.screen === "briefing") drawBriefing(G, ctx);
  }
}

// Screenshot staging: ?shot=1..4 renders a real, deterministic moment of the game.
function stageShot(which) {
  if (which === "1") {
    startMission(missionById("ivory-vault"));
    G.player.x = 15.5 * TILE; G.player.y = 13.4 * TILE;
    G.player.sneaking = true;
    G.player.angle = -0.5;
    G.aimPoint = { x: G.player.x + 190, y: G.player.y - 90 };
    simulate(2.6);
    G.player.sneaking = true;
    G.tutorialText = "";
  } else if (which === "2") {
    startMission(missionById("velvet-vault"));
    G.player.x = 21.6 * TILE; G.player.y = 12.6 * TILE;
    G.player.disguised = true;
    G.player.hasKeycard = true;
    G.player.angle = -0.35;
    G.aimPoint = { x: G.player.x + 210, y: G.player.y - 70 };
    simulate(3.4);
    G.player.disguised = true;
    G.tutorialText = "";
  } else if (which === "3") {
    loadDemoBackdrop();
    G.save = { ...G.save, unlocked: 12, grades: { "gilded-atrium": "S", "night-freight": "A", "glasshouse": "S", "substation-nine": "B", "hotel-aurelia": "A", "sunken-archive": "S", "cold-storage": "A", "observatory-hill": "B" }, ghostGrades: { "gilded-atrium": "S", "glasshouse": "A" } };
    setScreen("campaign");
    simulateDemo(2.2);
  } else {
    loadDemoBackdrop();
    setScreen("title");
    simulateDemo(3.0);
  }
  snapCamera();
}

function simulate(seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    updatePlay(1 / 60);
    // Staging only: the moment must stay tense, never terminal.
    G.screen = "play";
    G.player.caught = false;
    G.alarmT = 0;
    G.stats.detections = 0;
    G.stats.alarms = 0;
    for (const guard of G.guards) {
      if (guard.state === "alert" || guard.state === "search") guard.state = "suspicious";
      guard.awareness = Math.min(guard.awareness, 0.55);
    }
    for (const cam of G.cameras) cam.awareness = Math.min(cam.awareness, 0.4);
  }
  G.stats.time = Math.max(G.stats.time, 47);
  G.tutorialText = "";
  G.prompt = "";
}

function simulateDemo(seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) updateDemo(1 / 60);
}

if (G.shotMode) stageShot(params.get("shot"));
else loadDemoBackdrop();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  G.screenT += dt;
  if (!G.shotMode) {
    handleInput();
    if (G.screen === "play") updatePlay(dt);
    else if (G.screen === "title" || G.screen === "campaign" || G.screen === "briefing") updateDemo(dt);
    G.audio.update(dt);
  }
  draw();
  G.input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__velvet = G;
