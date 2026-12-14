/** Friends shown by their colours on the map. */
import { friendColor } from '../sync/friends.ts';

/** The friends who have a quest too, as dots in their colours. */
export function FriendDots({ friends }: { friends: { id: string; color: number }[] }) {
  return (
    <span className="fdots" aria-hidden="true">
      {friends.map((f) => (
        <i key={f.id} style={{ background: friendColor(f.color) }} />
      ))}
    </span>
  );
}
