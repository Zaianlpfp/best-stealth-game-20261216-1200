// save.js — campaign progress, mission grades and settings in localStorage.
const SAVE_KEY = "velvet-hour-save-v1";

export function freshSave() {
  return {
    unlocked: 1,          // highest campaign mission index (1-based) the player may enter
    grades: {},           // missionId -> "S" | "A" | "B" | "C" | "D"
    bestTimes: {},        // missionId -> seconds
    ghostGrades: {},      // missionId -> grade earned in Ghost mode
    dailyBest: {},        // "YYYY-MM-DD" -> grade
    muted: false,
    seenTutorial: false,
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshSave();
    const parsed = JSON.parse(raw);
    return { ...freshSave(), ...parsed };
  } catch {
    return freshSave();
  }
}

export function storeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Private mode or a full quota: the game simply plays without persistence.
  }
}

const GRADE_RANK = { S: 5, A: 4, B: 3, C: 2, D: 1 };

export function betterGrade(a, b) {
  if (!a) return b;
  if (!b) return a;
  return GRADE_RANK[a] >= GRADE_RANK[b] ? a : b;
}

// Record a finished mission: unlock the next one, keep the best grade and time.
export function recordResult(save, mission, result) {
  const id = mission.id;
  save.grades[id] = betterGrade(save.grades[id], result.grade);
  if (result.ghost) save.ghostGrades[id] = betterGrade(save.ghostGrades[id], result.grade);
  if (!save.bestTimes[id] || result.time < save.bestTimes[id]) save.bestTimes[id] = result.time;
  if (mission.index >= save.unlocked) save.unlocked = Math.min(12, mission.index + 1);
  if (result.dailyKey) save.dailyBest[result.dailyKey] = betterGrade(save.dailyBest[result.dailyKey], result.grade);
  storeSave(save);
}

// Grade a run from its stats: par time, detections, takedowns and bodies found.
export function gradeRun(mission, stats) {
  let score = 1000;
  const over = Math.max(0, stats.time - mission.par);
  score -= Math.min(320, over * 2.2);
  score -= stats.detections * 130;
  score -= stats.alarms * 60;
  score -= stats.bodiesFound * 45;
  score -= stats.takedowns * 18;
  if (stats.detections === 0) score += 120;          // never seen
  if (stats.takedowns === 0) score += 60;            // touched no one
  if (stats.ghost) score += 80;
  const grade = score >= 1080 ? "S" : score >= 920 ? "A" : score >= 720 ? "B" : score >= 480 ? "C" : "D";
  return { score: Math.max(0, Math.round(score)), grade };
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
