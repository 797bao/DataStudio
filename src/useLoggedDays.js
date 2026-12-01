import { useState, useEffect } from 'react';
import { ref, onValue } from 'firebase/database';
import { database } from './firebase';

// Which days of a month have anything in a day-keyed log:
//   cardio/<yyyy>/<mm>/<yyyymmdd>, workouts/<yyyy>/<mm>/<yyyymmdd>
// Feeds the day-count goals (DAY_GOALS in activities.js). Module-level cache +
// listeners, like the other Firebase hooks, so flipping months is instant.
const SOURCES = ['cardio', 'workouts'];
const cache = new Map();       // `${source}/${yyyy}/${mm}` -> ['yyyymmdd', ...]
const subscribers = new Map(); // same key -> Set<cb>
const fbUnsubs = new Map();

function ensureListener(path) {
  if (fbUnsubs.has(path)) return;
  const unsub = onValue(ref(database, path), (snap) => {
    const val = snap.val() || {};
    const days = Object.keys(val).filter((k) => val[k] && /^\d{8}$/.test(k)).sort();
    cache.set(path, days);
    const subs = subscribers.get(path);
    if (subs) for (const cb of subs) cb();
  });
  fbUnsubs.set(path, unsub);
}

const pathsFor = (year, month) =>
  SOURCES.map((s) => `${s}/${year}/${String(month).padStart(2, '0')}`);

function snapshot(year, month) {
  const out = { loaded: true };
  pathsFor(year, month).forEach((p, i) => {
    const days = cache.get(p);
    if (!days) out.loaded = false;
    out[SOURCES[i]] = days || [];
  });
  return out;
}

/**
 * Returns { cardio: ['yyyymmdd'...], workouts: [...], loaded } for one month.
 * Each list holds distinct days, so its length is the day count.
 */
export function useLoggedDays(year, month) {
  const [state, setState] = useState(() => snapshot(year, month));

  useEffect(() => {
    setState(snapshot(year, month));
    const cb = () => setState(snapshot(year, month));
    const paths = pathsFor(year, month);
    for (const p of paths) {
      if (!subscribers.has(p)) subscribers.set(p, new Set());
      subscribers.get(p).add(cb);
      ensureListener(p);
    }
    return () => { for (const p of paths) subscribers.get(p)?.delete(cb); };
  }, [year, month]);

  return state;
}
