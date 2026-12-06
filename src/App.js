import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signInWithCustomToken, signInWithCredential, GoogleAuthProvider, signOut } from 'firebase/auth';
import { ref, onValue, set as fbSet } from 'firebase/database';
import { auth, googleProvider, database } from './firebase';
import { handedGoogleIdToken } from './handoff';
import { OWNER_UID } from './activities';
import Sidebar from './Sidebar';
import MonthView from './MonthView';
import TotalsView from './TotalsView';
import HoursPerDayView from './HoursPerDayView';
import AllTotalsView from './AllTotalsView';
import AllHoursPerDayView from './AllHoursPerDayView';
import { MobileBarContext } from './MobileBar';
import './App.css';

const SIDEBAR_MIN = 160;
const SIDEBAR_MAX = 420;
const SIDEBAR_DEFAULT = 220;

function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  // Active view: { kind: 'month'|'totals'|'hoursPerDay', year, month? }
  const now = new Date();
  const [view, setView] = useState({
    kind: 'month',
    year: now.getFullYear(),
    month: now.getMonth() + 1,
  });

  // Sidebar width — persisted to Firebase under meta/uiPrefs/sidebarWidth.
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT);
  const [widthLoaded, setWidthLoaded] = useState(false);

  // Mobile menu state — below 768px the sidebar is a bottom sheet.
  // Opens/closes via the bottom bar's menu button, closes via backdrop
  // click or selecting a sidebar item. Always closed on desktop.
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  // Mobile stats sheet — holds the per-view stats/goals/activities panel
  // that lives beside the chart on desktop. Toggled by the bottom bar's
  // filter button, closes via backdrop.
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const handleSelectView = (newView) => {
    setView(newView);
    setMobileSidebarOpen(false);
    setMobileRightOpen(false);
  };
  // Opening one sheet closes the other so we never show both at once.
  // Both buttons toggle (they sit in the bottom bar, which stays above the
  // sheets, so the same button that opened a sheet also closes it).
  const toggleLeft = () => {
    setMobileRightOpen(false);
    setMobileSidebarOpen((o) => !o);
  };
  const toggleRight = () => {
    setMobileSidebarOpen(false);
    setMobileRightOpen((o) => !o);
  };

  // Phone bottom bar (≤768px): its two slots are filled by the active view
  // through <MobileBarSlot>, and its measured height is published as
  // --mobile-bar-h so the bottom sheets open from just above it.
  const [barEl, setBarEl] = useState(null);
  const [titleSlot, setTitleSlot] = useState(null);
  const [rowSlot, setRowSlot] = useState(null);
  const [barHeight, setBarHeight] = useState(0);
  const barSlots = useMemo(() => ({ title: titleSlot, row: rowSlot }), [titleSlot, rowSlot]);
  useEffect(() => {
    if (!barEl) return;
    const measure = () => setBarHeight(Math.round(barEl.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(barEl);
    return () => ro.disconnect();
  }, [barEl]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Widget WebView auto-auth: Google's OAuth popup is blocked inside Android
  // WebViews, so the MyStats app hands over #googleIdToken=<the phone's Google
  // sign-in> (handoff.js) and we sign in with it directly. Firebase persistence keeps the session after.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // googleIdToken: the phone's Google sign-in (current: in the #, read by handoff.js; older app
    // versions put it in the ?query). authToken: a custom token, still accepted from older callers.
    const googleIdToken = handedGoogleIdToken || params.get('googleIdToken');
    const token = params.get('authToken');
    const signIn = googleIdToken
      ? signInWithCredential(auth, GoogleAuthProvider.credential(googleIdToken))
      : token ? signInWithCustomToken(auth, token) : null;
    if (signIn) {
      signIn
        .catch(console.error)
        .finally(() => {
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        });
    }
  }, []);

  // Load saved sidebar width once authenticated as owner
  const isOwner = !!user && user.uid === OWNER_UID;
  useEffect(() => {
    if (!isOwner) return;
    const widthRef = ref(database, 'meta/uiPrefs/sidebarWidth');
    onValue(
      widthRef,
      (snap) => {
        const v = snap.val();
        if (typeof v === 'number' && v >= SIDEBAR_MIN && v <= SIDEBAR_MAX) {
          setSidebarWidth(v);
        }
        setWidthLoaded(true);
      },
      { onlyOnce: true }
    );
  }, [isOwner]);

  // Debounced persist after width changes
  useEffect(() => {
    if (!isOwner || !widthLoaded) return;
    const t = setTimeout(() => {
      fbSet(ref(database, 'meta/uiPrefs/sidebarWidth'), sidebarWidth).catch(console.error);
    }, 400);
    return () => clearTimeout(t);
  }, [sidebarWidth, isOwner, widthLoaded]);

  const handleSignIn = () => signInWithPopup(auth, googleProvider).catch(console.error);
  const handleSignOut = () => signOut(auth).catch(console.error);

  if (!authReady) {
    return <div className="auth-screen">Loading…</div>;
  }

  if (!isOwner) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h1>Life Log</h1>
          <p>Private — sign in with the owner Google account to view.</p>
          {user ? (
            <>
              <p className="auth-note">
                Signed in as <strong>{user.email}</strong> — but this isn't the owner account.
              </p>
              <button className="auth-btn" onClick={handleSignOut}>Sign out</button>
            </>
          ) : (
            <button className="auth-btn" onClick={handleSignIn}>Sign in with Google</button>
          )}
        </div>
      </div>
    );
  }

  const appClass = [
    'app',
    mobileSidebarOpen ? 'mobile-sidebar-open' : '',
    mobileRightOpen ? 'mobile-right-open' : '',
  ].filter(Boolean).join(' ');

  return (
    <MobileBarContext.Provider value={barSlots}>
    <div className={appClass} style={{ '--mobile-bar-h': `${barHeight}px` }}>
      <div
        className="mobile-backdrop"
        onClick={() => { setMobileSidebarOpen(false); setMobileRightOpen(false); }}
      />
      <Sidebar
        view={view}
        onSelect={handleSelectView}
        user={user}
        onSignOut={handleSignOut}
        width={sidebarWidth}
        onWidthChange={(w) => setSidebarWidth(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, w)))}
        mobileOpen={mobileSidebarOpen}
        onMobileClose={() => setMobileSidebarOpen(false)}
      />
      <main className="content">
        {view.kind === 'month' && (
          <MonthView year={view.year} month={view.month} onChangeView={handleSelectView} />
        )}
        {view.kind === 'totals' && <TotalsView year={view.year} />}
        {view.kind === 'hoursPerDay' && <HoursPerDayView year={view.year} />}
        {view.kind === 'allTotals' && <AllTotalsView />}
        {view.kind === 'allHoursPerDay' && <AllHoursPerDayView />}
      </main>
      {/* Phone-only bottom bar (hidden on desktop). Row above: the view's
          tabs/toggles. Bottom row: menu, the view's title/picker, filter. */}
      <div className="mobile-bottombar" ref={setBarEl}>
        <div className="mobile-bottombar-row" ref={setRowSlot} />
        <div className="mobile-bottombar-main">
          <button
            className="mobile-menu-btn"
            onClick={toggleLeft}
            aria-label={mobileSidebarOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileSidebarOpen ? '✕' : '☰'}
          </button>
          <div className="mobile-bottombar-title" ref={setTitleSlot} />
          <button
            className="mobile-right-btn"
            onClick={toggleRight}
            aria-label={mobileRightOpen ? 'Close stats panel' : 'Open stats panel'}
          >
            {mobileRightOpen ? '✕' : (
              // Filter icon — 3 horizontal lines decreasing in width.
              <svg width="20" height="14" viewBox="0 0 20 14" fill="none">
                <line x1="2"  y1="2"  x2="18" y2="2"  stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                <line x1="5"  y1="7"  x2="15" y2="7"  stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                <line x1="8"  y1="12" x2="12" y2="12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
    </MobileBarContext.Provider>
  );
}

export default App;
