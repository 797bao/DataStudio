import { useState, useEffect } from 'react';
import { ref, onValue } from 'firebase/database';
import { database } from './firebase';

// Which days of a month a stat was checked off: entries in stats/<stat>/Date
// ({ date: 'yyyy-mm-dd', status: '+' | '-' | '0', ... }) whose status is '+'.
// Feeds the day-count goals (DAY_GOALS in activities.js): Mana for cardio,
// Power for strength. One listener per stat covers every month, so flipping
// months is instant.
const SOURCES = ['Mana', 'Power'];
const cache = new Map();       // stat -> ['yyyy-mm-dd', ...] checked off, sorted
const subscribers = new Set(); // callbacks, run on any stat change
const fbUnsubs = new Map();

function ensureListener(stat) {
  if (fbUnsubs.has(stat)) return;
  const unsub = onValue(ref(database, `stats/${stat}/Date`), (snap) => {
    const val = snap.val() || [];
    const list = Array.isArray(val) ? val : Object.values(val);
    const days = [...new Set(list
      .filter((e) => e && e.status === '+' && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
      .map((e) => e.date))].sort();
    cache.set(stat, days);
    for (const cb of subscribers) cb();
  });
  fbUnsubs.set(stat, unsub);
}

function snapshot(year, month) {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  const out = { loaded: true };
  for (const stat of SOURCES) {
    const days = cache.get(stat);
    if (!days) out.loaded = false;
    out[stat] = (days || []).filter((d) => d.startsWith(prefix));
  }
  return out;
}

/**
 * Returns { Mana: ['yyyy-mm-dd'...], Power: [...], loaded } for one month.
 * Each list holds distinct checked-off days, so its length is the day count.
 */
export function useLoggedDays(year, month) {
  const [state, setState] = useState(() => snapshot(year, month));

  useEffect(() => {
    setState(snapshot(year, month));
    const cb = () => setState(snapshot(year, month));
    subscribers.add(cb);
    SOURCES.forEach(ensureListener);
    return () => { subscribers.delete(cb); };
  }, [year, month]);

  return state;
}
