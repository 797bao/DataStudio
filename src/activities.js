// Single source of truth for activity colors, display labels, and stack order.
// IDs match the keys written by the Apps Script sync (Sync.gs COLOR_TO_ACTIVITY values).

// labelColor: '#000' when the bar fill is light enough that white text
// would wash out, '#fff' otherwise. Hardcoded per the user's spec — no luma
// guesswork — so adjacent shades like Strength vs Side Projects come out
// readable every time.
export const ACTIVITIES = [
  { id: 'Work',         label: 'Work',          color: '#b45f06', labelColor: '#fff' },
  { id: 'Cardio',       label: 'Cardio',        color: '#cadcfd', labelColor: '#000' },
  { id: 'GameDev',      label: 'Game Dev',      color: '#f44336', labelColor: '#fff' },
  { id: 'Strength',     label: 'Strength',      color: '#69a84e', labelColor: '#fff' },
  { id: 'SideProjects', label: 'Side Projects', color: '#6fa8dc', labelColor: '#000' },
  { id: 'Stretch',      label: 'Stretch',       color: '#b4a4da', labelColor: '#000' },
  { id: 'MiscProjects', label: 'Misc Projects', color: '#d31779', labelColor: '#fff' },
  { id: 'Arts',         label: 'Arts',          color: '#cddc39', labelColor: '#000' },
  { id: 'Music',        label: 'Music',         color: '#8bffff', labelColor: '#000' },
  { id: 'JobHunt',      label: 'Career',        color: '#f5c6ff', labelColor: '#000' },
  { id: 'AI',           label: 'AI',            color: '#92d4c0', labelColor: '#000' },
  { id: 'School',       label: 'School',        color: '#ffad3f', labelColor: '#000' },
  // PE (#ff9900) is intentionally excluded from the stacked bar chart.
];

// PE is overlay-only in the source data — kept separate so it never sneaks
// into the stacked bar by default. Surfaced explicitly in the PE-only view
// and in the Gantt (where parallel activities are the whole point).
export const PE_ACTIVITY = { id: 'PE', label: 'PE', color: '#ff9900', labelColor: '#000' };

// Sleep (Withings, sleepLog) - opt-in overlay via the month view's Sleep
// box. Like PE it never counts toward Total / Avg / Ratio.
export const SLEEP_ACTIVITY = { id: 'Sleep', label: 'Sleep', color: '#ffd600', labelColor: '#fff', overlay: true };

export const ALL_ACTIVITIES = [...ACTIVITIES, PE_ACTIVITY, SLEEP_ACTIVITY];
export const ACTIVITY_BY_ID = Object.fromEntries(ALL_ACTIVITIES.map(a => [a.id, a]));

// Day-count goals ("20 cardio days this month"): consistency, not hours.
// A day counts once if anything is logged that day, however many sessions.
//   CardioDays   - cardio/<yyyy>/<mm>/<yyyymmdd>   (jogging, elliptical, ...;
//                  the same days that earn the Mana stat)
//   StrengthDays - workouts/<yyyy>/<mm>/<yyyymmdd> (any logged workout; the
//                  Power stat only counts Todoist "Strength" check-offs, which
//                  miss about half of the logged sessions)
// Stored next to the hour goals: goals/<yyyy-mm>/<id> = number of days.
export const DAY_GOALS = [
  { id: 'CardioDays',   label: 'Daily Cardio',   short: 'cardio',   source: 'cardio',   color: '#cadcfd', labelColor: '#000' },
  { id: 'StrengthDays', label: 'Daily Strength', short: 'strength', source: 'workouts', color: '#69a84e', labelColor: '#fff' },
];
export const DAY_GOAL_BY_ID = Object.fromEntries(DAY_GOALS.map(g => [g.id, g]));

// Activities to render in the default stacked bar (PE excluded).
export const STACK_ORDER = ACTIVITIES.map(a => a.id);

// School was retired starting 2024 — graduation. Year-scoped views drop
// it entirely so it doesn't clutter the legend, activity list, or stats.
// Pre-2024 views still include School so historical data renders correctly.
const SCHOOL_RETIRED_YEAR = 2024;

export function activitiesForYear(year) {
  if (typeof year === 'number' && year >= SCHOOL_RETIRED_YEAR) {
    return ACTIVITIES.filter(a => a.id !== 'School');
  }
  return ACTIVITIES;
}

export function stackOrderForYear(year) {
  if (typeof year === 'number' && year >= SCHOOL_RETIRED_YEAR) {
    return STACK_ORDER.filter(id => id !== 'School');
  }
  return STACK_ORDER;
}

// Owner of the database — must match the Firebase Auth UID used in security rules.
export const OWNER_UID = 'G6LOOmF0nfQl8IeMeLGIDzEptYj1';

// First month with any data ever logged. Years/months before this are not shown.
export const DATA_START_YEAR = 2020;
export const DATA_START_MONTH = 10; // October 2020 (1-indexed)
