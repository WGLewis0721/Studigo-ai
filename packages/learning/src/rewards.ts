import type { EvidenceFact, LearnerProfile } from './profile';

/** The three stamps a topic can earn. Help is progress too, but it is not proof, so it earns nothing here. */
export const STAMPS = ['own', 'still', 'somewhere'] as const;
export type Stamp = (typeof STAMPS)[number];

const FACT: Record<Stamp, (profile: LearnerProfile) => EvidenceFact> = {
  own: (profile) => profile.independent, still: (profile) => profile.retained, somewhere: (profile) => profile.transfer
};

export type Achievement = { key: string; stamp: Stamp; topicId: string; earnedAt: string };

const KEY = /^learn:(own|still|somewhere):([0-9a-f-]{36})$/;
export const achievementKey = (stamp: Stamp, topicId: string): string => `learn:${stamp}:${topicId.toLowerCase()}`;

/** Everything these topics have proved. Each stamp counts once for a topic, however often it is shown again. */
export function achievementsFor(profiles: Iterable<readonly [topicId: string, profile: LearnerProfile]>): Achievement[] {
  return [...profiles].flatMap(([topicId, profile]) => STAMPS.flatMap((stamp) => {
    const { earned, lastAt } = FACT[stamp](profile);
    return earned && lastAt ? [{ key: achievementKey(stamp, topicId), stamp, topicId, earnedAt: lastAt }] : [];
  }));
}

export function countStamps(keys: Iterable<string>): Record<Stamp, number> {
  const count: Record<Stamp, number> = { own: 0, still: 0, somewhere: 0 };
  for (const key of new Set(keys)) {
    const stamp = key.match(KEY)?.[1] as Stamp | undefined;
    if (stamp) count[stamp] += 1;
  }
  return count;
}

/** Where on Studigo an item goes. The same names as the character interface in docs/animation/RUNTIME_DECISION.md. */
export type ItemSlot = 'eyes' | 'head' | 'neck' | 'body' | 'tail';
export type RewardItem = { id: string; name: string; slot: ItemSlot; needs: { stamp: Stamp; topics: number } };

/**
 * What can be won. Nothing is for sale and nothing is random. Remembering later
 * wins as much as doing it the first time, and more practice on a topic that is
 * already done wins nothing. An id is permanent once a student may own it.
 */
export const REWARD_ITEMS: readonly RewardItem[] = [
  { id: 'goggles', name: 'Flight goggles', slot: 'head', needs: { stamp: 'own', topics: 1 } },
  { id: 'reader', name: 'Reading glasses', slot: 'eyes', needs: { stamp: 'still', topics: 1 } },
  { id: 'explorer', name: 'Explorer hat', slot: 'head', needs: { stamp: 'own', topics: 3 } },
  { id: 'headphones', name: 'Headphones', slot: 'head', needs: { stamp: 'still', topics: 3 } },
  { id: 'visor', name: 'Math visor', slot: 'head', needs: { stamp: 'own', topics: 8 } },
  { id: 'sash', name: 'Gold star sash', slot: 'body', needs: { stamp: 'still', topics: 8 } },
  { id: 'beret', name: 'Artist beret', slot: 'head', needs: { stamp: 'somewhere', topics: 1 } }
];

/** The items these achievements have won. */
export function itemsFor(achievementKeys: Iterable<string>): RewardItem[] {
  const count = countStamps(achievementKeys);
  return REWARD_ITEMS.filter(({ needs }) => count[needs.stamp] >= needs.topics);
}
