/** Test helper: finds elements of a React tree by test id without rendering it to a DOM. */
import { isValidElement, type ReactElement, type ReactNode } from 'react';

type AnyElement = ReactElement<Record<string, unknown>>;

/**
 * Finds the element with this `data-testid`. Components in the tree are called as plain
 * functions to look inside them; one that cannot run that way (hooks) is skipped.
 */
export function find(node: ReactNode, testId: string): AnyElement | null {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const hit = find(child, testId);
      if (hit !== null) return hit;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const el = node as AnyElement;
  if (el.props['data-testid'] === testId) return el;
  const inner = find(el.props['children'] as ReactNode, testId);
  if (inner !== null) return inner;
  if (typeof el.type === 'function') {
    try {
      return find(
        (el.type as (props: Record<string, unknown>) => ReactNode)(el.props) as ReactNode,
        testId,
      );
    } catch {
      return null;
    }
  }
  return null;
}

/** Calls the `onClick` of the element with this test id. */
export function click(tree: ReactNode, testId: string): void {
  const el = find(tree, testId);
  if (el === null) throw new Error(`no element ${testId}`);
  (el.props['onClick'] as () => void)();
}
