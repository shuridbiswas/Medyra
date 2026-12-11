/**
 * A nudge telling the feed that what it is showing is out of date.
 *
 * `FeedList` loads once and then keeps what it has, which is what you want while somebody reads:
 * reloading on every focus would throw away their place in the list each time they glanced at
 * another tab. But writing a post and arriving at a feed that does not contain it reads as the
 * post having been lost, and that is worse.
 *
 * So the feed reloads when there is a reason to, and only then. Anything that creates a post
 * calls `markFeedStale`; `useFeedRevision` is how the list hears about it.
 */
let revision = 0;
const listeners = new Set<() => void>();

export function markFeedStale(): void {
  revision += 1;
  for (const listener of listeners) listener();
}

export function subscribeToFeed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function feedRevision(): number {
  return revision;
}
