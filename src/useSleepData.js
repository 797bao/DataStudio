import { useState, useEffect } from 'react';
import { ref, onValue, query, orderByKey, startAt, endAt } from 'firebase/database';
import { database } from './firebase';

// Withings sleep (sleepLog/<wake date>/<id>, written by the server-side
// Withings logger) turned into the same shapes the charts already use:
//   entries: { 'YYYY-MM-DD': [{ activity: 'Sleep', start: 'HH:MM', end: 'HH:MM', description }] }
//   totals:  { 'YYYY-MM-DD': hours asleep }
// Blocks are the actual asleep stretches (light/deep/REM; awake gaps left
// out), placed on the calendar day and clock time they happened, so a night
// that starts at 11 PM shows its first hour on the previous day.
const cache = new Map();       // ym -> raw sleepLog slice
const subscribers = new Map(); // ym -> Set<cb>
const fbUnsubs = new Map();

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function ensureListener(ym) {
  if (fbUnsubs.has(ym)) return;
  const [y, m] = ym.split('-').map(Number);
  // Wake dates from the 1st of this month through the 1st of next month
  // (a night ending on the 1st can start before midnight on the last day).
  const next = new Date(y, m, 1);
  const q = query(ref(database, 'sleepLog'), orderByKey(), startAt(`${ym}-01`), endAt(dateKey(next)));
  const unsub = onValue(q, (snap) => {
    cache.set(ym, snap.val() || {});
    const subs = subscribers.get(ym);
    if (subs) for (const cb of subs) cb();
  });
  fbUnsubs.set(ym, unsub);
}

// Asleep runs [startUnix, endUnix] for one session.
function asleepRuns(rec) {
  if (!Array.isArray(rec.stages) || !rec.stages.length) {
    return rec.start && rec.end ? [[rec.start, rec.end]] : [];
  }
  const runs = [];
  for (const [off, dur, state] of rec.stages) {
    if (state === 0) continue;
    const s = rec.start + off * 60;
    const e = s + dur * 60;
    const last = runs[runs.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else runs.push([s, e]);
  }
  return runs;
}

function buildMonth(ym, raw) {
  const entries = {};
  const totals = {};
  const add = (key, entry, hours) => {
    if (!key.startsWith(ym)) return;
    (entries[key] = entries[key] || []).push(entry);
    totals[key] = (totals[key] || 0) + hours;
  };
  for (const sessions of Object.values(raw)) {
    for (const rec of Object.values(sessions || {})) {
      const desc = `Night: ${Math.floor((rec.asleep || 0) / 60)}h ${(rec.asleep || 0) % 60}m asleep`
        + (rec.score ? ` · score ${rec.score}` : '');
      for (const [s, e] of asleepRuns(rec)) {
        // Split at local midnight so each piece sits in its own day column.
        let cur = new Date(s * 1000);
        const end = new Date(e * 1000);
        while (cur < end) {
          const midnight = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
          const pieceEnd = end < midnight ? end : midnight;
          const endStr = pieceEnd === midnight ? '24:00' : hhmm(pieceEnd);
          add(dateKey(cur), { activity: 'Sleep', start: hhmm(cur), end: endStr, description: desc },
            (pieceEnd - cur) / 3600000);
          cur = pieceEnd;
        }
      }
    }
  }
  return { entries, totals };
}

function snapshot(ym) {
  const raw = cache.get(ym);
  if (!raw) return { entries: {}, totals: {}, loaded: false };
  return { ...buildMonth(ym, raw), loaded: true };
}

/** Sleep for one YYYY-MM. Only subscribes while `enabled` (the Sleep box is ticked). */
export function useSleepData(ym, enabled) {
  const [state, setState] = useState(() => snapshot(ym));

  useEffect(() => {
    if (!enabled) return undefined;
    setState(snapshot(ym));
    const cb = () => setState(snapshot(ym));
    if (!subscribers.has(ym)) subscribers.set(ym, new Set());
    subscribers.get(ym).add(cb);
    ensureListener(ym);
    return () => { subscribers.get(ym)?.delete(cb); };
  }, [ym, enabled]);

  return state;
}
