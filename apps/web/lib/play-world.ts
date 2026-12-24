/** Names of the art in public/play. Each class gets an island of its own and keeps it. */
export const ISLANDS = ["observatory", "books", "falls", "crystals", "windmill", "temple", "tree", "forge"] as const;
export type IslandName = (typeof ISLANDS)[number];

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

/**
 * The first eight classes, oldest first, all get different islands. A class keeps
 * its island when a newer one is added.
 */
export function islandsFor(rooms: ReadonlyArray<{ id: string; created_at?: string }>): Record<string, IslandName> {
  const oldestFirst = [...rooms].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
  const free = new Set<number>(ISLANDS.keys());
  const out: Record<string, IslandName> = {};
  for (const room of oldestFirst) {
    let at = hash(room.id) % ISLANDS.length;
    if (free.size) while (!free.has(at)) at = (at + 1) % ISLANDS.length;
    free.delete(at);
    out[room.id] = ISLANDS[at];
  }
  return out;
}

/** How a topic looks on the map. It says what the saved answers say, and nothing more. */
export type PadState = "asleep" | "awake" | "won" | "kept" | "slipped";
