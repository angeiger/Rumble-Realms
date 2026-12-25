import { useEffect, useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react';
import type { Tab } from '../game/store.ts';
import { TAB_ORDER } from './TabBar.tsx';

export interface TabPagerProps {
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** One page per tab; the pages lie side by side in the order of `TAB_ORDER`. */
  pages: Record<Tab, ReactNode>;
}

/** Time after which a programmatic scroll counts as finished if it has stopped short of its goal. */
const PROGRAMMATIC_MAX_MS = 700;
/** As long as it still moves then (busy device), it is looked at again after this time. */
const PROGRAMMATIC_CHECK_MS = 120;
/** A tapped tab that comes to rest this close to its goal is put right at once. */
const NEARLY_PX = 12;
/** Pause after the last scroll event that counts as "the swipe came to rest" (no `scrollend`). */
const SETTLE_MS = 110;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/**
 * The menu pages side by side in a horizontal scroll-snap container: swiping moves between
 * them with native inertia, the tab bar follows. Tapping a tab scrolls over smoothly.
 * Only the page of the active tab takes part in focus and taps (`inert` for the other).
 */
export function TabPager({ tab, onTab, pages }: TabPagerProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const tabRef = useRef(tab);
  const onTabRef = useRef(onTab);
  useLayoutEffect(() => {
    tabRef.current = tab;
    onTabRef.current = onTab;
  });
  /** `scrollLeft` a tapped tab is heading for; null = the user moves the pager. */
  const goal = useRef<number | null>(null);
  const timers = useRef<{ settle: number | null; program: number | null }>({
    settle: null,
    program: null,
  });
  /** Safety net for a programmatic scroll that never reaches its goal (set in the effect below). */
  const watchProgram = useRef<() => void>(() => undefined);
  /** Tab the swipe itself reported (while scrolling); the tab effect must not scroll for it. */
  const swipeTab = useRef<Tab | null>(null);
  const placed = useRef(false);
  const index = TAB_ORDER.indexOf(tab);

  // Tab changed (tap or first render): bring the matching page into view.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const target = index * el.clientWidth;
    if (swipeTab.current !== null) {
      // The change came from the swipe: native scroll-snap brings the page to rest by itself.
      const fromSwipe = swipeTab.current === TAB_ORDER[index];
      swipeTab.current = null;
      if (fromSwipe) return;
    }
    if (!placed.current) {
      placed.current = true;
      el.scrollLeft = target;
      return;
    }
    // The swipe already got there. With a scroll under way this is no reason to stop: it may not have
    // moved yet, and unless it is replaced it still leaves for the tab that was tapped before.
    if (goal.current === null && Math.abs(el.scrollLeft - target) < 2) return;
    goal.current = target;
    watchProgram.current();
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: target, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    } else {
      el.scrollLeft = target;
    }
  }, [index]);

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const t = timers.current;
    const settle = (): void => {
      t.settle = null;
      if (goal.current !== null || el.clientWidth === 0) return;
      const next = TAB_ORDER[Math.round(el.scrollLeft / el.clientWidth)];
      if (next !== undefined && next !== tabRef.current) onTabRef.current(next);
    };
    const scheduleSettle = (): void => {
      if (t.settle !== null) window.clearTimeout(t.settle);
      t.settle = window.setTimeout(settle, SETTLE_MS);
    };
    // End of the programmatic scroll: check where the pager really rests, because the user may have
    // interrupted it.
    const endProgram = (): void => {
      if (t.program !== null) window.clearTimeout(t.program);
      t.program = null;
      if (goal.current === null) return;
      goal.current = null;
      scheduleSettle();
    };
    watchProgram.current = (): void => {
      if (t.program !== null) window.clearTimeout(t.program);
      const check = (before: number): void => {
        if (Math.abs(el.scrollLeft - before) < 1) {
          // A scroll that replaces one that has hardly begun can stop a few pixels short of its goal.
          const rest = goal.current === null ? 0 : Math.abs(el.scrollLeft - goal.current);
          if (goal.current !== null && rest > 0 && rest < NEARLY_PX) el.scrollLeft = goal.current;
          endProgram();
          return;
        }
        const now = el.scrollLeft;
        t.program = window.setTimeout(() => check(now), PROGRAMMATIC_CHECK_MS);
      };
      t.program = window.setTimeout(() => {
        const now = el.scrollLeft;
        t.program = window.setTimeout(() => check(now), PROGRAMMATIC_CHECK_MS);
      }, PROGRAMMATIC_MAX_MS - PROGRAMMATIC_CHECK_MS);
    };
    const onScroll = (): void => {
      if (goal.current !== null) return;
      // The tab follows the swipe at once: as soon as another page is the nearest one.
      if (el.clientWidth > 0) {
        const next = TAB_ORDER[Math.round(el.scrollLeft / el.clientWidth)];
        if (next !== undefined && next !== (swipeTab.current ?? tabRef.current)) {
          swipeTab.current = next;
          onTabRef.current(next);
        }
      }
      scheduleSettle();
    };
    const onScrollEnd = (): void => {
      if (goal.current !== null) {
        // Two taps in a row: the first scroll reports its end when the second one replaces it. Only
        // the arrival counts, otherwise the pager would take the rest of the way for a swipe.
        if (Math.abs(el.scrollLeft - goal.current) < 2) endProgram();
        return;
      }
      if (t.settle !== null) window.clearTimeout(t.settle);
      settle();
    };
    // Keep the page in view when the width changes (rotation, window resize).
    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            el.scrollLeft = TAB_ORDER.indexOf(tabRef.current) * el.clientWidth;
          });
    resizeObserver?.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('scrollend', onScrollEnd);
    // A finger or a wheel takes over from the programmatic scroll.
    el.addEventListener('touchmove', endProgram, { passive: true });
    el.addEventListener('wheel', endProgram, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('scrollend', onScrollEnd);
      el.removeEventListener('touchmove', endProgram);
      el.removeEventListener('wheel', endProgram);
      resizeObserver?.disconnect();
      if (t.settle !== null) window.clearTimeout(t.settle);
      if (t.program !== null) window.clearTimeout(t.program);
    };
  }, []);

  return (
    <div className="pager" ref={ref} data-testid="tab-pager" data-tab={tab}>
      {TAB_ORDER.map((id) => (
        <div
          className="pager__page"
          key={id}
          data-testid={`page-${id}`}
          inert={id !== tab}
          aria-hidden={id !== tab}
        >
          {pages[id]}
        </div>
      ))}
    </div>
  );
}
