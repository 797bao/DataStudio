import React, { useEffect, useMemo, useRef, useState } from 'react';
import './MonthYearPicker.css';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

/**
 * Click-to-open flat list of every available month, newest first
 * (e.g. "Apr 2026", "Mar 2026", …, "Oct 2020"). Picking one fires
 * onSelect(year, month) and closes the popover.
 */
function MonthYearPicker({
  year,
  month,
  onSelect,
  minYear,
  minMonthInMinYear = 1,
  currentYear,
  currentMonth,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Generate every valid (year, month) combo, newest-first.
  const options = useMemo(() => {
    const out = [];
    let y = currentYear;
    let m = currentMonth;
    while (y > minYear || (y === minYear && m >= minMonthInMinYear)) {
      out.push({ year: y, month: m });
      m -= 1;
      if (m < 1) { m = 12; y -= 1; }
    }
    return out;
  }, [minYear, minMonthInMinYear, currentYear, currentMonth]);

  // Swipe the label: left = next month, right = previous month (only months the list offers).
  const touch = useRef(null);
  const swiped = useRef(0);
  const step = (d) => {
    let y = year, m = month + d;
    if (m < 1) { m = 12; y -= 1; } else if (m > 12) { m = 1; y += 1; }
    const k = y * 12 + m;
    if (k < minYear * 12 + minMonthInMinYear || k > currentYear * 12 + currentMonth) return;
    onSelect(y, m);
  };
  const onTouchStart = (e) => { const p = e.touches[0]; touch.current = { x: p.clientX, y: p.clientY }; };
  const onTouchEnd = (e) => {
    const s = touch.current; touch.current = null;
    if (!s) return;
    const p = e.changedTouches[0], dx = p.clientX - s.x, dy = p.clientY - s.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    swiped.current = Date.now(); // the tap that ends a swipe must not open the list
    setOpen(false);
    step(dx < 0 ? 1 : -1);
  };

  // When the popover opens, scroll the active item into view.
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector('.ymp-item.active');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [open]);

  return (
    <div className="ymp" ref={ref}>
      <button
        className="ymp-trigger"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onClick={() => { if (Date.now() - swiped.current < 500) return; setOpen((o) => !o); }}
        type="button"
      >
        {MONTH_NAMES[month - 1]} {year}
        <span className="ymp-caret">▾</span>
      </button>
      {open && (
        <ul className="ymp-list" ref={listRef}>
          {options.map((opt) => {
            const isActive = opt.year === year && opt.month === month;
            return (
              <li
                key={`${opt.year}-${opt.month}`}
                className={`ymp-item ${isActive ? 'active' : ''}`}
                onClick={() => {
                  onSelect(opt.year, opt.month);
                  setOpen(false);
                }}
              >
                {MONTH_ABBR[opt.month - 1]} {opt.year}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default MonthYearPicker;
