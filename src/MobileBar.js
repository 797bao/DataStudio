import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { useIsMobile } from './useIsMobile';

// Phone layout: every control lives in one bar at the BOTTOM of the screen
// (thumb reach; in the MyStats app it sits right on top of the native page
// row). App.js renders the bar with two empty slots and shares them here:
//   title — middle of the bottom row, between the menu and filter buttons
//   row   — the row above it (view tabs, toggles, date range)
// Views drop their controls into a slot with <MobileBarSlot>; on desktop
// it renders nothing and the views keep their normal in-page header.
export const MobileBarContext = createContext({ title: null, row: null });

export function MobileBarSlot({ slot, children }) {
  const slots = useContext(MobileBarContext);
  const isMobile = useIsMobile();
  const el = slots[slot];
  if (!isMobile || !el) return null;
  return createPortal(children, el);
}
