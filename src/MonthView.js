import React, { useState, useEffect, useMemo } from 'react';
import {
  ACTIVITY_BY_ID,
  DAY_GOALS,
  DAY_GOAL_BY_ID,
  PE_ACTIVITY,
  SLEEP_ACTIVITY,
  DATA_START_YEAR,
  DATA_START_MONTH,
  activitiesForYear,
  stackOrderForYear,
} from './activities';
import { useMonthData } from './useMonthData';
import { useEntriesData } from './useEntriesData';
import { useGoals } from './useGoals';
import { useLoggedDays } from './useLoggedDays';
import { useSleepData } from './useSleepData';
import StackedBarChart from './StackedBarChart';
import GanttChart from './GanttChart';
import MonthYearPicker from './MonthYearPicker';
import { useIsMobile } from './useIsMobile';
import './MonthView.css';

function MonthView({ year, month, onChangeView }) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const isMobile = useIsMobile();

  // School was retired in 2024 — for views in 2024+ these helpers
  // drop School from the activity list and stack order, so it won't
  // appear in chart legends, the panel filter, or the TOTAL stat.
  // Pre-2024 views still see it (historical data is preserved).
  const ACTIVITIES = useMemo(() => activitiesForYear(year), [year]);
  const STACK_ORDER = useMemo(() => stackOrderForYear(year), [year]);

  const [search, setSearch] = useState('');
  const [view, setView] = useState('bar'); // 'bar' | 'gantt' | 'pe'
  // Tracked activities only — PE is *not* in here by default; it's toggled
  // separately on the Gantt view via showPe (avoids the orange/School clash).
  const [visible, setVisible] = useState(() => new Set(STACK_ORDER));
  // Day-range filter from drag-on-bar; null = whole month.
  const [selectedRange, setSelectedRange] = useState(null);
  // Gantt drag-select result: { totals, dayCount } for exactly the selected
  // day x time area, or null. Only drives the panel while on the Gantt view.
  const [ganttSel, setGanttSel] = useState(null);
  // Gantt-only PE overlay toggle. Default off — School is also orange.
  const [showPe, setShowPe] = useState(false);
  // Sleep box (top right): adds Withings sleep to the bars, the Gantt
  // (yellow hatch) and the panel. Off = no sign of sleep anywhere.
  const [showSleep, setShowSleep] = useState(false);
  const withSleep = (ids) => new Set(showSleep ? [...ids, 'Sleep'] : ids);
  const toggleSleep = () => {
    const on = !showSleep;
    setShowSleep(on);
    setVisible((prev) => {
      const next = new Set(prev);
      if (on) next.add('Sleep'); else next.delete('Sleep');
      return next.size ? next : new Set(STACK_ORDER);
    });
  };

  const ym = `${year}-${String(month).padStart(2, '0')}`;
  const daysInMonth = new Date(year, month, 0).getDate();

  // Cached, persistent subscriptions
  const { data: activityTotals, loaded: totalsLoaded } = useMonthData(ym);
  const { data: activityEntries, loaded: entriesLoaded } = useEntriesData(ym);
  const sleep = useSleepData(ym, showSleep);
  // Sleep folded into the same per-day shapes the charts and totals use.
  const dailyTotals = useMemo(() => {
    if (!showSleep) return activityTotals;
    const out = { ...activityTotals };
    for (const [d, hrs] of Object.entries(sleep.totals)) out[d] = { ...(out[d] || {}), Sleep: hrs };
    return out;
  }, [activityTotals, sleep, showSleep]);
  const entriesByDate = useMemo(() => {
    if (!showSleep) return activityEntries;
    const out = { ...activityEntries };
    for (const [d, list] of Object.entries(sleep.entries)) {
      const cur = out[d] ? (Array.isArray(out[d]) ? out[d] : Object.values(out[d])) : [];
      out[d] = [...cur, ...list];
    }
    return out;
  }, [activityEntries, sleep, showSleep]);
  const { goals, setGoal, removeGoal } = useGoals(ym);
  // Days with a cardio / workout logged, for the day-count goals
  const loggedDays = useLoggedDays(year, month);
  // Loading state matches whichever view is active
  const loading = view === 'gantt' ? !entriesLoaded : !totalsLoaded;

  // Reset filter + day-range when month changes
  useEffect(() => {
    setVisible(withSleep(STACK_ORDER));
    setSelectedRange(null);
    setShowPe(false);
  }, [year, month]);

  // Per-view data presence. Each view shows "No data" independently:
  //   bar  → any non-PE activity > 0
  //   pe   → any PE > 0
  //   gantt → any entry exists
  const hasBarData = useMemo(() => {
    for (const day of Object.values(dailyTotals)) {
      if (!day) continue;
      for (const [act, hrs] of Object.entries(day)) {
        if (act !== 'PE' && act !== 'Sleep' && hrs > 0) return true;
      }
    }
    return false;
  }, [dailyTotals]);

  const hasPeData = useMemo(() => {
    for (const day of Object.values(dailyTotals)) {
      if (day && day.PE > 0) return true;
    }
    return false;
  }, [dailyTotals]);

  const hasGanttData = useMemo(() => {
    for (const dayEntries of Object.values(entriesByDate)) {
      if (Array.isArray(dayEntries) ? dayEntries.length > 0 : (dayEntries && Object.keys(dayEntries).length > 0)) {
        return true;
      }
    }
    return false;
  }, [entriesByDate]);

  // Goal-progress view always uses the whole-month totals — drag-selecting
  // a day range shouldn't change whether you "hit" your monthly goal.
  const monthlyTotalsFull = useMemo(() => {
    const totals = {};
    for (const day of Object.values(dailyTotals)) {
      if (!day) continue;
      for (const [act, hrs] of Object.entries(day)) {
        totals[act] = (totals[act] || 0) + hrs;
      }
    }
    return totals;
  }, [dailyTotals]);

  // Per-activity monthly totals — restricted to the selected day-range when active.
  const monthlyTotals = useMemo(() => {
    if (view === 'gantt' && ganttSel) return ganttSel.totals;
    const totals = {};
    for (const dateKey of Object.keys(dailyTotals)) {
      if (selectedRange) {
        const dayNum = parseInt(dateKey.slice(8, 10), 10); // 1..31
        // selectedRange uses 0-based indices (day 1 = index 0)
        if (dayNum - 1 < selectedRange.start || dayNum - 1 > selectedRange.end) continue;
      }
      const day = dailyTotals[dateKey] || {};
      for (const [act, hrs] of Object.entries(day)) {
        totals[act] = (totals[act] || 0) + hrs;
      }
    }
    return totals;
  }, [dailyTotals, selectedRange, view, ganttSel]);

  const dayCount = view === 'gantt' && ganttSel
    ? ganttSel.dayCount
    : selectedRange
    ? (selectedRange.end - selectedRange.start + 1)
    : daysInMonth;

  // Visible-sum / ratio depend on view: PE-only view is just PE hours.
  const visibleSum = useMemo(() => {
    if (view === 'pe') return Math.round((monthlyTotals.PE || 0) * 100) / 100;
    let s = 0;
    for (const id of visible) {
      if (id === 'PE' || id === 'Sleep') continue; // overlays aren't activity time
      s += monthlyTotals[id] || 0;
    }
    return Math.round(s * 100) / 100;
  }, [monthlyTotals, visible, view]);

  const ratio = useMemo(() => {
    if (view === 'pe') return null;
    const work = visible.has('Work') ? (monthlyTotals['Work'] || 0) : 0;
    const other = visibleSum - work;
    if (work <= 0) return null;
    return Math.round((other / work) * 100) / 100;
  }, [monthlyTotals, visible, visibleSum, view]);

  const toggleActivity = (id) => {
    setVisible((prev) => {
      // If we're about to uncheck the *only* checked activity, restore all instead.
      if (prev.has(id) && prev.size === 1) {
        return withSleep(STACK_ORDER);
      }
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const onlyActivity = (id) => {
    setVisible(new Set([id]));
  };

  // ── Goals add/edit state ──
  // null = list view; { activityId, target, isNew } = editor open
  const [editingGoal, setEditingGoal] = useState(null);
  useEffect(() => { setEditingGoal(null); }, [year, month]);

  // Tab key cycles bar ↔ gantt while this view is mounted. PE has its
  // own dedicated button (no key binding). We skip the toggle when
  // focus is inside an input — otherwise typing in the search field
  // or goal target would hijack the keystroke.
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key !== 'Tab') return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      setView((v) => (v === 'bar' ? 'gantt' : 'bar'));
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const startAddGoal = () => setEditingGoal({ activityId: '', target: 30, isNew: true });
  const startEditGoal = (id, target) => setEditingGoal({ activityId: id, target, isNew: false });
  const cancelGoal = () => setEditingGoal(null);
  // Picking a goal: switching between an hours goal and a day goal resets the
  // number to that kind's default (30 hours / 20 days), since "30" means
  // something very different in each.
  const pickGoal = (id) => {
    const wasDay = !!DAY_GOAL_BY_ID[editingGoal.activityId];
    const isDay = !!DAY_GOAL_BY_ID[id];
    let target = editingGoal.target;
    if (!editingGoal.activityId || wasDay !== isDay) target = isDay ? Math.min(20, daysInMonth) : 30;
    setEditingGoal({ ...editingGoal, activityId: id, target });
  };
  const editingDayGoal = !!(editingGoal && DAY_GOAL_BY_ID[editingGoal.activityId]);
  const goalTargetValid = !!editingGoal && editingGoal.target > 0 && (
    !editingDayGoal || (Number.isInteger(editingGoal.target) && editingGoal.target <= daysInMonth)
  );
  const saveGoal = () => {
    if (!editingGoal || !editingGoal.activityId || !goalTargetValid) return;
    setGoal(editingGoal.activityId, editingGoal.target);
    setEditingGoal(null);
  };
  const deleteGoal = () => {
    if (!editingGoal || editingGoal.isNew) return;
    removeGoal(editingGoal.activityId);
    setEditingGoal(null);
  };

  // Right-panel activity list — sorted descending by month total so the
  // most active item always sits on top. Zero-hour rows fall to the bottom.
  const panelActivities = useMemo(() => {
    const source = view === 'pe' ? [PE_ACTIVITY] : showSleep ? [...ACTIVITIES, SLEEP_ACTIVITY] : ACTIVITIES;
    return [...source]
      .filter((a) => a.label.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => (monthlyTotals[b.id] || 0) - (monthlyTotals[a.id] || 0));
  }, [view, search, monthlyTotals, showSleep, ACTIVITIES]);

  // Picker is identical desktop/mobile; we just render it in different
  // locations so on phones the title sits up next to the hamburger
  // (rather than inside the chart card, eating vertical space).
  const picker = (
    <MonthYearPicker
      year={year}
      month={month}
      onSelect={(y, m) => onChangeView && onChangeView({ kind: 'month', year: y, month: m })}
      minYear={DATA_START_YEAR}
      maxYear={currentYear}
      minMonthInMinYear={DATA_START_MONTH}
      currentYear={currentYear}
      currentMonth={currentMonth}
    />
  );

  return (
    <div className="month-view">
      {isMobile && (
        <div className="month-mobile-topbar">{picker}</div>
      )}
      <div className="month-body">
        <div className="chart-area">
          <div className="month-header">
            <div className="view-toggle">
              <button className={view === 'bar' ? 'active' : ''} onClick={() => setView('bar')}>Bar</button>
              <button className={view === 'gantt' ? 'active' : ''} onClick={() => setView('gantt')}>Gantt</button>
              <button className={view === 'pe' ? 'active' : ''} onClick={() => setView('pe')}>PE</button>
            </div>
            {!isMobile && picker}
            <div className="header-right">
              {view !== 'pe' && (
                <label className={`sleep-toggle${showSleep ? ' on' : ''}`} title="Show Withings sleep">
                  <input type="checkbox" checked={showSleep} onChange={toggleSleep} />
                  <span className="sleep-box" />
                  Sleep
                </label>
              )}
              {/* PE-overlay toggle is only useful when (a) Gantt view is
                  active AND (b) the month actually has PE entries to
                  show. Hide the button entirely otherwise — keeps the
                  header clean across desktop and mobile. */}
              {view === 'gantt' && hasPeData && (
                <div className="view-toggle right-group">
                  <button
                    className={showPe ? 'active' : ''}
                    onClick={() => setShowPe(v => !v)}
                    title="Show PE blocks (orange overlay)"
                  >
                    PE
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="chart-canvas">
            {/* Spinner overlays when the active view's data hasn't loaded yet */}
            {loading && (
              <div className="loading">
                <div className="loading-spinner" />
                <div>Loading {ym}…</div>
              </div>
            )}

            {/* "No data" message — per-view, since PE/Gantt/Bar have different sources */}
            {!loading && view === 'bar' && !hasBarData && (
              <div className="no-data-msg">No data for this month</div>
            )}
            {!loading && view === 'pe' && !hasPeData && (
              <div className="no-data-msg">No PE data for this month</div>
            )}
            {!loading && view === 'gantt' && !hasGanttData && (
              <div className="no-data-msg">No data for this month</div>
            )}

            {/* All three panes stay mounted after first load — toggling is just CSS. */}
            {totalsLoaded && (
              <div
                className="chart-pane"
                style={{ display: !loading && view === 'bar' ? 'block' : 'none' }}
              >
                <StackedBarChart
                  year={year}
                  month={month}
                  daysInMonth={daysInMonth}
                  dailyTotals={dailyTotals}
                  visible={visible}
                  activities={showSleep ? [...ACTIVITIES, SLEEP_ACTIVITY] : ACTIVITIES}
                  active={view === 'bar'}
                  selectedRange={selectedRange}
                  onSelectRange={setSelectedRange}
                />
              </div>
            )}

            {totalsLoaded && (
              <div
                className="chart-pane"
                style={{ display: !loading && view === 'pe' ? 'block' : 'none' }}
              >
                <StackedBarChart
                  year={year}
                  month={month}
                  daysInMonth={daysInMonth}
                  dailyTotals={dailyTotals}
                  visible={new Set(['PE'])}
                  activities={[PE_ACTIVITY]}
                  active={view === 'pe'}
                />
              </div>
            )}

            {entriesLoaded && (
              <div
                className="chart-pane"
                style={{ display: !loading && view === 'gantt' ? 'block' : 'none' }}
              >
                <GanttChart
                  year={year}
                  month={month}
                  daysInMonth={daysInMonth}
                  entriesByDate={entriesByDate}
                  visible={visible}
                  showPe={showPe}
                  showSleep={showSleep}
                  onSelectionChange={setGanttSel}
                />
              </div>
            )}
          </div>
        </div>

        <aside className="totals-panel">
          <div className="totals-header">
            <div className="total-stat">
              <div className="stat-label">Total</div>
              <div className="stat-value">{visibleSum.toFixed(2)}</div>
            </div>
            <div className="total-stat">
              <div className="stat-label">Avg</div>
              <div className="stat-value">
                {(visibleSum / dayCount).toFixed(2)}
              </div>
            </div>
            <div className="total-stat">
              <div className="stat-label">Ratio</div>
              <div className="stat-value">{ratio === null ? '—' : ratio.toFixed(2)}</div>
            </div>
          </div>

          {/* ── Monthly goals ── */}
          <div className="goals-section">
            <div className="goals-header">
              <span>Goals</span>
              {!editingGoal && (
                <button className="goals-add" onClick={startAddGoal} title="Add a goal">+</button>
              )}
            </div>

            {editingGoal ? (
              <div className="goal-editor">
                <select
                  value={editingGoal.activityId}
                  onChange={(e) => pickGoal(e.target.value)}
                  disabled={!editingGoal.isNew}
                >
                  <option value="">Select goal…</option>
                  <optgroup label="Days (counts once per day)">
                    {DAY_GOALS.map((g) => (
                      <option
                        key={g.id}
                        value={g.id}
                        disabled={editingGoal.isNew && goals[g.id] != null}
                      >
                        {g.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Hours">
                    {ACTIVITIES.map((a) => (
                      <option
                        key={a.id}
                        value={a.id}
                        disabled={editingGoal.isNew && goals[a.id] != null}
                      >
                        {a.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <div className="goal-input-row">
                  <input
                    type="number"
                    min={editingDayGoal ? 1 : 0.5}
                    max={editingDayGoal ? daysInMonth : undefined}
                    step={editingDayGoal ? 1 : 0.5}
                    value={editingGoal.target}
                    onChange={(e) => setEditingGoal({ ...editingGoal, target: Number(e.target.value) })}
                    placeholder={editingDayGoal ? 'Days' : 'Hours'}
                  />
                  <span className="goal-input-unit">
                    {editingDayGoal ? `of ${daysInMonth} days` : 'hours'}
                  </span>
                </div>
                <div className="goal-editor-actions">
                  <div className="goal-editor-row">
                    <button
                      className="goal-save"
                      disabled={!editingGoal.activityId || !goalTargetValid}
                      onClick={saveGoal}
                    >
                      Save
                    </button>
                    {!editingGoal.isNew && (
                      <button className="goal-delete" onClick={deleteGoal}>Delete</button>
                    )}
                  </div>
                  <button className="goal-cancel" onClick={cancelGoal}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="goals-list">
                {Object.keys(goals).length === 0 && (
                  <div className="goals-empty">No goals set</div>
                )}
                {Object.entries(goals)
                  // day goals first, then hour goals (each in stored order)
                  .sort(([x], [y]) => (DAY_GOAL_BY_ID[y] ? 1 : 0) - (DAY_GOAL_BY_ID[x] ? 1 : 0))
                  .map(([id, target]) => {
                  const g = DAY_GOAL_BY_ID[id];
                  if (g) {
                    const done = loggedDays[g.source].length;
                    const pct = target > 0 ? (done / target) * 100 : 0;
                    const isThisMonth = year === currentYear && month === currentMonth;
                    const daysLeft = isThisMonth ? daysInMonth - now.getDate() + 1 : null;
                    return (
                      <div
                        key={id}
                        className="goal-badge goal-badge-days"
                        style={{ background: g.color, color: g.labelColor }}
                        onClick={() => startEditGoal(id, target)}
                        title={`${g.label}: ${done} of ${target} days`
                          + (daysLeft != null ? ` · ${daysLeft} days left incl. today` : '')
                          + ' · click to edit'}
                      >
                        <div className="goal-current">
                          {loggedDays.loaded ? done : '…'}
                          <span className="goal-of"> / {target}</span>
                        </div>
                        <div className="goal-target">
                          {g.label}
                          <br />
                          {pct.toFixed(1)}%
                        </div>
                      </div>
                    );
                  }
                  const a = ACTIVITY_BY_ID[id];
                  if (!a) return null;
                  const current = monthlyTotalsFull[id] || 0;
                  const pct = target > 0 ? (current / target) * 100 : 0;
                  return (
                    <div
                      key={id}
                      className="goal-badge"
                      style={{ background: a.color, color: a.labelColor }}
                      onClick={() => startEditGoal(id, target)}
                      title={`Edit ${a.label} goal`}
                    >
                      <div className="goal-current">{current.toFixed(2)}</div>
                      <div className="goal-target">
                        {pct.toFixed(1)}% / {target}h
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <input
            type="text"
            className="search-input"
            placeholder="Search activity…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <ul className="activity-list">
            {panelActivities.map((a) => {
              const hrs = monthlyTotals[a.id] || 0;
              const isOn = visible.has(a.id);
              return (
                <li
                  key={a.id}
                  className={`activity-row ${isOn ? '' : 'off'}`}
                  onClick={() => toggleActivity(a.id)}
                >
                  <span
                    className="activity-checkbox"
                    style={{
                      borderColor: a.color,
                      background: isOn ? a.color : 'transparent'
                    }}
                  />
                  <span className="activity-name" style={{ color: isOn ? a.color : '#666' }}>
                    {a.label}
                  </span>
                  <span className="activity-hours">{hrs ? hrs.toFixed(2) : '0'}</span>
                  <button
                    className="only-btn"
                    onClick={(e) => { e.stopPropagation(); onlyActivity(a.id); }}
                  >
                    ONLY
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}

export default MonthView;
