/** When what you pressed is gone: the focus goes to where the content starts. */
export function focusContent(): void {
  document.getElementById('main')?.focus({ preventScroll: true });
}

/**
 * For a view you go to: it opens at its top, with the focus where its content starts. Not for the first load or for Back
 * and Forward, where the browser finds the place you left.
 */
export function openAtTop(): void {
  window.scrollTo(0, 0);
  focusContent();
}

type Span = Pick<DOMRect, 'top' | 'bottom'>;
/** How far a scrolling list has to move for an item to be inside it. Unlike scrollIntoView, this leaves the page alone. */
export const distanceInto = (list: Span, item: Span): number => (item.top < list.top ? item.top - list.top : Math.max(0, item.bottom - list.bottom));
