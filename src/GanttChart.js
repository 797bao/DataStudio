import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ACTIVITY_BY_ID } from './activities';
import { useIsMobile } from './useIsMobile';
import './GanttChart.css';

// 'HH:MM' or 'HH:MM:SS' -> minutes since midnight ('24:00' -> 1440)
function parseMin(s) {
  if (!s) return 0;
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
}

// '09:00' -> '9:00 AM', '17:30' -> '5:30 PM', '24:00' -> '12:00 AM'.
function formatTimeAmPm(hhmm) {
  if (!hhmm) return '';
  const [h, m = 0] = hhmm.split(':').map(Number);
  const hh = h % 24;
  const mm = String(m).padStart(2, '0');
  if (hh === 0) return `12:${mm} AM`;
  if (hh === 12) return `12:${mm} PM`;
  if (hh < 12) return `${hh}:${mm} AM`;
  return `${hh - 12}:${mm} PM`;
}

// Lay out a day's entries into render-blocks.
// Single-stream stretches stay full width; only the actually-overlapping
// portion of an entry shrinks to share width with its parallel partner(s).
//
// Algorithm:
//   1. Greedy stable lane assignment (entry -> laneIdx) so a given activity
//      keeps the same lane across every segment it appears in.
//   2. Slice the day at every start/end boundary; for each slice, count
//      how many entries are active and emit a render-block per active entry
//      with width = 1/maxLane and left = laneIdx/maxLane.
function layoutDay(entries) {
  if (!entries.length) return [];

  const parsed = entries
    .map((e) => ({ ...e, startMin: parseMin(e.start), endMin: parseMin(e.end) }))
    .filter((e) => e.endMin > e.startMin);
  if (!parsed.length) return [];

  // Stable lane per entry
  const sorted = [...parsed].sort((a, b) => a.startMin - b.startMin);
  const laneEnds = []; // when each lane next becomes free
  const entryLane = new Map();
  for (const e of sorted) {
    let lane = laneEnds.findIndex((end) => end <= e.startMin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(e.endMin);
    } else {
      laneEnds[lane] = e.endMin;
    }
    entryLane.set(e, lane);
  }

  // Boundary times → segments
  const boundaries = new Set();
  for (const e of parsed) {
    boundaries.add(e.startMin);
    boundaries.add(e.endMin);
  }
  const sortedBoundaries = [...boundaries].sort((a, b) => a - b);

  const blocks = [];
  for (let i = 0; i < sortedBoundaries.length - 1; i++) {
    const segStart = sortedBoundaries[i];
    const segEnd = sortedBoundaries[i + 1];
    const active = parsed.filter((e) => e.startMin <= segStart && e.endMin >= segEnd);
    if (!active.length) continue;
    const maxLane = Math.max(...active.map((e) => entryLane.get(e))) + 1;
    for (const e of active) {
      blocks.push({
        entry: e,
        startMin: segStart,
        endMin: segEnd,
        laneIdx: entryLane.get(e),
        laneCount: maxLane,
      });
    }
  }
  return blocks;
}

const HOUR_TICKS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

// Merge [start,end] minute intervals so overlapping Shift-selections on the
// same day never count the same minutes twice.
function mergeIntervals(list) {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

// Hours per activity for exactly the selected area: each session is clipped
// to the selected time window(s) on each selected day.
function selectionTotals(rects, entriesForDay, daysInMonth) {
  const totals = {};
  const daysCovered = new Set();
  for (let d = 1; d <= daysInMonth; d++) {
    const windows = mergeIntervals(
      rects.filter((r) => d >= r.d0 && d <= r.d1).map((r) => [r.m0, r.m1])
    );
    if (!windows.length) continue;
    daysCovered.add(d);
    for (const e of entriesForDay(d)) {
      const s0 = parseMin(e.start);
      const s1 = parseMin(e.end);
      if (s1 <= s0) continue;
      let mins = 0;
      for (const [w0, w1] of windows) {
        mins += Math.max(0, Math.min(s1, w1) - Math.max(s0, w0));
      }
      if (mins > 0) totals[e.activity] = (totals[e.activity] || 0) + mins / 60;
    }
  }
  return { totals, dayCount: daysCovered.size };
}

function formatHour12(h) {
  if (h === 0 || h === 24) return '12 AM';
  if (h === 12) return '12 PM';
  if (h < 12) return `${h} AM`;
  return `${h - 12} PM`;
}

// Compact 24-hour format for the mobile y-axis ("0", "2", …, "24") —
// fits in a tighter column than "12 AM"/"2 PM".
function formatHour24(h) { return String(h); }

function GanttChart({ year, month, daysInMonth, entriesByDate, visible, showPe = false, showSleep = false, onSelectionChange }) {
  const ym = `${year}-${String(month).padStart(2, '0')}`;
  const isMobile = useIsMobile();

  const today = new Date();
  const todayDay =
    today.getFullYear() === year && today.getMonth() + 1 === month
      ? today.getDate()
      : null;

  const [nowMinutes, setNowMinutes] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  useEffect(() => {
    if (todayDay === null) return;
    const id = setInterval(() => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [todayDay]);

  // Custom hover tooltip — instantaneous, styled to match the bar-chart tooltip.
  const wrapRef = useRef(null);
  const tooltipRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);
  const showTooltip = (entry, e) => {
    if (!wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    setTooltip({
      entry,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  // Position the tooltip after each render: prefer down-right, but
  // flip up/left when it would clip the chart edges. We do this
  // imperatively in useLayoutEffect (before paint) so the user
  // never sees the tooltip in the wrong place.
  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current || !wrapRef.current) return;
    const tt = tooltipRef.current;
    const ttRect = tt.getBoundingClientRect();
    const wrapRect = wrapRef.current.getBoundingClientRect();
    const PAD = 8;
    const OFFSET = 12;

    let top = tooltip.y + OFFSET;
    let left = tooltip.x + OFFSET;
    if (top + ttRect.height > wrapRect.height - PAD) {
      top = tooltip.y - ttRect.height - OFFSET;
    }
    if (left + ttRect.width > wrapRect.width - PAD) {
      left = tooltip.x - ttRect.width - OFFSET;
    }
    // On a phone neither side may have room: keep it inside the chart.
    left = Math.max(PAD, Math.min(left, wrapRect.width - ttRect.width - PAD));
    top = Math.max(PAD, Math.min(top, wrapRect.height - ttRect.height - PAD));
    tt.style.top = `${top}px`;
    tt.style.left = `${left}px`;
  }, [tooltip]);

  // -- Drag-select (rectangles in day x time space) --
  // Drag = new selection, Shift+drag = add another, click on empty space =
  // clear. Each rect is { d0, d1 (1-based days), m0, m1 (minutes) }.
  const colsRef = useRef(null);
  const [rects, setRects] = useState([]);
  const [draft, setDraft] = useState(null);
  const dragRef = useRef(null);

  useEffect(() => { setRects([]); setDraft(null); }, [ym]);

  const pointToCell = (clientX, clientY) => {
    const cols = colsRef.current;
    if (!cols) return null;
    const colRect = cols.getBoundingClientRect();
    const track = cols.querySelector('.gantt-track');
    const trackRect = track ? track.getBoundingClientRect() : colRect;
    const fx = (clientX - colRect.left) / colRect.width;
    const fy = (clientY - trackRect.top) / trackRect.height;
    const d = Math.min(daysInMonth, Math.max(1, Math.floor(fx * daysInMonth) + 1));
    // Snap to 15 min — sessions are logged in quarter hours, so the totals
    // stay clean (no 2.9h from a box edge landing mid-quarter).
    const m = Math.min(1440, Math.max(0, Math.round((fy * 1440) / 15) * 15));
    return { d, m };
  };

  const normalize = (a, b) => ({
    d0: Math.min(a.d, b.d), d1: Math.max(a.d, b.d),
    m0: Math.min(a.m, b.m), m1: Math.max(a.m, b.m),
  });

  // Phones: a tap shows the tooltip (there is no hover). A tap's events run
  // pointerdown(touch) … mouseover, mousemove, mousedown, mouseup, click; the
  // browser's mousedown used to clear the tooltip the moment it appeared.
  // So a touch press neither clears it nor starts a drag-select; tapping a
  // block shows its tooltip, tapping empty chart space hides it.
  const touchRef = useRef(false);
  const onPointerDown = (e) => { touchRef.current = e.pointerType === 'touch'; };
  const onGridClick = (e) => {
    if (touchRef.current && !e.target.closest('.entry-block')) setTooltip(null);
  };

  const onMouseDown = (e) => {
    if (e.button !== 0 || touchRef.current) return;
    const pt = pointToCell(e.clientX, e.clientY);
    if (!pt) return;
    e.preventDefault(); // no text selection while dragging
    dragRef.current = { start: pt, x: e.clientX, y: e.clientY, shift: e.shiftKey, moved: false };
    setTooltip(null);
  };

  // The time under the mouse (snapped to 15 min, like a drag), on the hour axis at that
  // height, so a selection can start at the right spot (Bao: on the axis, not by the cursor).
  // Moved directly on the element: no re-render per mouse move. Hidden while a drag shows its
  // own start / end times, off the track, and on touch.
  const axisRef = useRef(null);
  const cursorRef = useRef(null);
  const hideCursorTime = () => { if (cursorRef.current) cursorRef.current.style.display = 'none'; };
  const onGridMove = (e) => {
    const el = cursorRef.current;
    const track = colsRef.current && colsRef.current.querySelector('.gantt-track');
    if (!el || !track || !axisRef.current) return;
    const t = track.getBoundingClientRect();
    // Only over empty space, where a drag would start: a block's tooltip already has its times.
    const overBlock = !dragRef.current && e.target.closest('.entry-block');
    if (touchRef.current || dragRef.current?.moved || overBlock || e.clientY < t.top || e.clientY > t.bottom) {
      hideCursorTime();
      return;
    }
    const pt = pointToCell(e.clientX, e.clientY);
    if (!pt) return;
    const axisTop = axisRef.current.getBoundingClientRect().top;
    el.textContent = formatMinAmPm(pt.m);
    el.style.display = 'block';
    el.style.top = `${t.top + (t.height * pt.m) / 1440 - axisTop}px`;
  };

  useEffect(() => {
    const move = (e) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      const pt = pointToCell(e.clientX, e.clientY);
      if (pt) setDraft(normalize(drag.start, pt));
    };
    const up = (e) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      if (!drag.moved) {
        // A plain click clears; a Shift-click keeps the existing selection.
        if (!drag.shift) setRects([]);
        setDraft(null);
        return;
      }
      const pt = pointToCell(e.clientX, e.clientY);
      const r = pt ? normalize(drag.start, pt) : null;
      setDraft(null);
      if (!r || r.m1 - r.m0 < 1) return;
      setRects((prev) => (drag.shift ? [...prev, r] : [r]));
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [daysInMonth]);

  // Every entry of a day (all activities, PE included). The totals panel
  // applies the visible / ONLY filter itself, same as for month totals.
  const entriesForDay = (d) => {
    const all = entriesByDate[`${ym}-${String(d).padStart(2, '0')}`] || [];
    return Array.isArray(all) ? all : Object.values(all);
  };

  useEffect(() => {
    if (!onSelectionChange) return;
    onSelectionChange(rects.length ? selectionTotals(rects, entriesForDay, daysInMonth) : null);
  }, [rects, entriesByDate, daysInMonth]);

  // Does a render block touch any committed rect? Untouched blocks dim.
  const blockSelected = (d, b) =>
    rects.some((r) => d >= r.d0 && d <= r.d1 && b.endMin > r.m0 && b.startMin < r.m1);

  // Track spans 4px from the top to 34px from the bottom (8px gap + 22px labels).
  const rectStyle = (r) => ({
    left: `${((r.d0 - 1) / daysInMonth) * 100}%`,
    width: `${((r.d1 - r.d0 + 1) / daysInMonth) * 100}%`,
    top: `calc(4px + (100% - 34px) * ${r.m0 / 1440})`,
    height: `calc((100% - 34px) * ${(r.m1 - r.m0) / 1440})`,
  });

  const days = useMemo(() => {
    const out = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${ym}-${String(d).padStart(2, '0')}`;
      const all = entriesByDate[dateKey] || [];
      const list = Array.isArray(all) ? all : Object.values(all);
      const filtered = list.filter((e) => {
        if (e.activity === 'PE') return showPe;     // PE only when toggled on
        if (e.activity === 'Sleep') return showSleep && visible.has('Sleep');
        return visible.has(e.activity);
      });
      const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][
        new Date(year, month - 1, d).getDay()
      ];
      out.push({ d, dow, blocks: layoutDay(filtered) });
    }
    return out;
  }, [ym, year, month, daysInMonth, entriesByDate, visible, showPe, showSleep]);

  return (
    <div className="gantt-wrap" ref={wrapRef}>
      <div className="gantt-y-axis" ref={axisRef}>
        <div ref={cursorRef} className="gantt-cursor-time" style={{ display: 'none' }} />
        {HOUR_TICKS.map((h) => (
          <div key={h} className="hour-tick" style={{ top: `${(h / 24) * 100}%` }}>
            <span className="hour-label">
              {isMobile ? formatHour24(h) : formatHour12(h)}
            </span>
          </div>
        ))}
      </div>

      <div className="gantt-grid">
        <div
          className="gantt-grid-inner"
          onPointerDown={onPointerDown}
          onMouseDown={onMouseDown}
          onMouseMove={onGridMove}
          onMouseLeave={hideCursorTime}
          onClick={onGridClick}
        >
          <div className="gantt-grid-bg">
            {HOUR_TICKS.slice(1, -1).map((h) => (
              <div key={h} className="hgrid" style={{ top: `${(h / 24) * 100}%` }} />
            ))}
            {todayDay !== null && (
              <div
                className="gantt-now-line"
                style={{ top: `${(nowMinutes / 1440) * 100}%` }}
              />
            )}
          </div>

          <div className="gantt-cols" ref={colsRef}>
          {days.map(({ d, dow, blocks }) => {
            const isToday = todayDay === d;
            return (
              <div key={d} className={`gantt-col ${isToday ? 'today' : ''}`}>
                <div className="gantt-track">
                  {blocks.map((b, i) => {
                    const meta = ACTIVITY_BY_ID[b.entry.activity];
                    const color = meta ? meta.color : '#888';
                    const isPe = b.entry.activity === 'PE';
                    const isSleep = b.entry.activity === 'Sleep';
                    return (
                      <div
                        key={i}
                        className={`entry-block${isPe ? ' pe-overlay' : ''}${isSleep ? ' sleep-overlay' : ''}${
                          rects.length && !blockSelected(d, b) ? ' dimmed' : ''
                        }`}
                        onMouseEnter={(e) => { if (!dragRef.current) showTooltip(b.entry, e); }}
                        onMouseMove={(e) => { if (!dragRef.current) showTooltip(b.entry, e); }}
                        onMouseLeave={() => setTooltip(null)}
                        onClick={(e) => { if (touchRef.current) showTooltip(b.entry, e); }}
                        style={{
                          top: `${(b.startMin / 1440) * 100}%`,
                          height: `${((b.endMin - b.startMin) / 1440) * 100}%`,
                          left: `${(b.laneIdx / b.laneCount) * 100}%`,
                          width: `${100 / b.laneCount}%`,
                          // PE entries get their visual from CSS (cross-hatch)
                          ...(isPe || isSleep ? null : { background: color }),
                        }}
                      />
                    );
                  })}
                </div>
                <div className={`day-label ${isToday ? 'today' : ''}`}>
                  <div className="day-num">{d}</div>
                  <div className="day-dow">{dow}</div>
                </div>
              </div>
            );
          })}
        </div>
          {rects.map((r, i) => (
            <div key={i} className="gantt-sel-rect" style={rectStyle(r)} />
          ))}
          {draft && (
            // Dragging: the box's start and end times, just outside its top and bottom edges
            // (inside near midnight, right-aligned at the month's end, so nothing is clipped).
            <div className="gantt-sel-rect draft" style={rectStyle(draft)}>
              <span className={`sel-time start${draft.m0 < 60 ? ' inside' : ''}${draft.d1 > daysInMonth - 3 ? ' right' : ''}`}>
                {formatMinAmPm(draft.m0)}
              </span>
              <span className={`sel-time end${draft.m1 > 1380 ? ' inside' : ''}${draft.d1 > daysInMonth - 3 ? ' right' : ''}`}>
                {formatMinAmPm(draft.m1)}
              </span>
            </div>
          )}
        </div>
      </div>

      {tooltip && !draft && (
        <div
          ref={tooltipRef}
          className="gantt-tooltip"
          // Off-screen initially; useLayoutEffect repositions before paint.
          style={{ left: '-9999px', top: '-9999px' }}
        >
          <div className="tt-title">
            <span
              className="tt-color"
              style={{ background: ACTIVITY_BY_ID[tooltip.entry.activity]?.color || '#888' }}
            />
            {ACTIVITY_BY_ID[tooltip.entry.activity]?.label || tooltip.entry.activity}
          </div>
          <div className="tt-row">
            {formatTimeAmPm(tooltip.entry.start)}–{formatTimeAmPm(tooltip.entry.end)}
          </div>
          {tooltip.entry.description && (
            <div className="tt-desc">{tooltip.entry.description}</div>
          )}
          <div className="tt-footer">
            Duration: {durationHours(tooltip.entry)}h
          </div>
        </div>
      )}
    </div>
  );
}

// Minutes since midnight -> '8:45 AM' (1440 -> '12:00 AM').
function formatMinAmPm(min) {
  return formatTimeAmPm(`${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`);
}

function durationHours(entry) {
  const v = (parseMin(entry.end) - parseMin(entry.start)) / 60;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

export default GanttChart;
