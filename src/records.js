// The player's best results, kept separately for each street the game is raced
// on: the quickest race finished, the quickest lap and the highest drift combo.
// The coupe's paint is kept with them, since it is the player's own choice
// rather than the street's. They are kept in local storage so they survive a
// reload, and a browser that refuses storage keeps them for as long as the page
// is open.

import { TRACKS } from './track.js';

const KEY = 'rain-street-racer.records';

// The paints the coupe may be raced in, the red one being the paint it starts
// in. They are the colours of the swatches on the title screen.
export const PAINTS = [
  { name: 'Red', colour: 0xc8102e },
  { name: 'Orange', colour: 0xe8722a },
  { name: 'Yellow', colour: 0xf2c230 },
  { name: 'Green', colour: 0x2fa34a },
  { name: 'Blue', colour: 0x2f6fd6 },
  { name: 'Violet', colour: 0x8b5cf6 }
];

const FIRST_PAINT = PAINTS[0].colour;

// The levels the rivals can be raced at, slowest first. The middle one is the
// race the game has always run.
export const LEVELS = [
  { id: 'rookie', name: 'Rookie' },
  { id: 'pro', name: 'Pro' },
  { id: 'legend', name: 'Legend' }
];

const FIRST_LEVEL = LEVELS[1].id;

// The skies the game can be raced under: the rainy night it has always been
// raced in, and the daylight. The choice is kept with the bests.
export const SKIES = [
  { id: 'night', name: 'Night' },
  { id: 'day', name: 'Day' }
];

const FIRST_SKY = SKIES[0].id;

// What each finishing place pays, from a win down to last: every place below
// the win pays a little less.
const POINTS = [10, 6, 4, 3, 2, 1];

// How many finished races the Championship card lists.
const LOG_SIZE = 5;

// One saved value, which an older save may not have at all.
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// The bests of one street, and the points of its season, neither set yet.
function noBests() {
  return { time: null, lap: null, combo: null, points: 0 };
}

function bestsOf(saved) {
  return {
    time: number(saved.time),
    lap: number(saved.lap),
    combo: number(saved.combo),
    points: number(saved.points) ?? 0
  };
}

// The last few finished races, newest first, as they were saved: a save that
// holds a street the game does not have, or a value it cannot read, is dropped.
function racesOf(saved) {
  if (!Array.isArray(saved)) return [];
  const races = [];
  for (const race of saved) {
    if (!race || !TRACKS.some((track) => track.id === race.trackId)) continue;
    races.push({
      trackId: race.trackId,
      place: number(race.place) ?? 1,
      points: number(race.points) ?? 0,
      laps: number(race.laps) ?? 0
    });
    if (races.length === LOG_SIZE) break;
  }
  return races;
}

// Every street's bests, the coupe's paint, the rivals' level, the sky and the
// last few races, kept together under one key.
function load() {
  const all = { paint: null, level: null, sky: null, races: [] };
  for (const track of TRACKS) all[track.id] = noBests();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (!saved) return all;
    // The paint, the level, the sky and the last races are the player's own, so
    // they are kept beside the streets' bests.
    all.paint = number(saved.paint);
    all.level = typeof saved.level === 'string' ? saved.level : null;
    all.sky = typeof saved.sky === 'string' ? saved.sky : null;
    all.races = racesOf(saved.races);
    // A save from before the second street held one set of bests, driven on the
    // only street there was at the time.
    if ('time' in saved || 'lap' in saved || 'combo' in saved) {
      all[TRACKS[0].id] = bestsOf(saved);
      return all;
    }
    for (const track of TRACKS) {
      if (saved[track.id]) all[track.id] = bestsOf(saved[track.id]);
    }
  } catch {
    // A blocked store, or a value left by an older build: start over.
  }
  return all;
}

const records = load();

function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
  } catch {
    // Keep them in memory only.
  }
}

/// The paint the coupe is raced in.
export function getPaint() {
  return records.paint ?? FIRST_PAINT;
}

/// Picks the paint the coupe is raced in, and keeps it with the bests.
export function choosePaint(colour) {
  if (!PAINTS.some((paint) => paint.colour === colour)) return;
  records.paint = colour;
  store();
}

/// The level the rivals are raced at.
export function getLevel() {
  return records.level ?? FIRST_LEVEL;
}

/// Picks the level the rivals are raced at, and keeps it with the bests.
export function chooseLevel(id) {
  if (!LEVELS.some((level) => level.id === id)) return;
  records.level = id;
  store();
}

/// The sky the next race is run under.
export function getSky() {
  return records.sky ?? FIRST_SKY;
}

/// Picks the sky the next race is run under, and keeps it for next time.
export function chooseSky(id) {
  if (!SKIES.some((sky) => sky.id === id)) return;
  records.sky = id;
  store();
}

/// The bests of one street, as { time, lap, combo, points }, null where a best
/// has not been set, and the points of its season in points.
export function getRecords(trackId) {
  let bests = records[trackId];
  if (!bests) {
    bests = noBests();
    records[trackId] = bests;
  }
  return bests;
}

/// Records a finished race on one street, and says which of its bests it beat.
export function recordRace(trackId, time, combo) {
  const bests = getRecords(trackId);
  const beatTime = bests.time === null || time < bests.time;
  const beatCombo = bests.combo === null || combo > bests.combo;
  if (beatTime) bests.time = time;
  if (beatCombo) bests.combo = combo;
  if (beatTime || beatCombo) store();
  return { time: beatTime, combo: beatCombo };
}

/// Adds the points a finished race pays on one street for its place, and says
/// how many they were. The points are kept with that street's bests, so a run of
/// races builds toward a season, and the race joins the last few the Championship
/// card lists.
export function recordPoints(trackId, place, laps) {
  const bests = getRecords(trackId);
  const points = POINTS[Math.min(Math.max(place, 1), POINTS.length) - 1];
  bests.points += points;
  records.races.unshift({ trackId, place, points, laps });
  records.races.length = Math.min(records.races.length, LOG_SIZE);
  store();
  return points;
}

/// The last few finished races, newest first, as { trackId, place, points, laps }.
export function getRaces() {
  return records.races;
}

/// Records a completed lap on one street, and says whether it is that street's
/// quickest so far.
export function recordLap(trackId, lap) {
  const bests = getRecords(trackId);
  if (bests.lap !== null && lap >= bests.lap) return false;
  bests.lap = lap;
  store();
  return true;
}

/// Forgets one street's bests, and leaves the other street's as they are. The
/// points of its season are kept: they are the run of races, not a best.
export function clearRecords(trackId) {
  const kept = getRecords(trackId).points;
  records[trackId] = noBests();
  records[trackId].points = kept;
  store();
}

/// Seconds as m:ss.hh, for lap and race times.
export function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds - minutes * 60).toFixed(2).padStart(5, '0');
  return `${minutes}:${rest}`;
}

/// A drift multiplier as x1.5.
export function formatCombo(combo) {
  return `x${combo.toFixed(1)}`;
}
