import { familyPlan, type FamilyPlan, type FamilyStepKind } from '../../lib/family-plan';
import type { Topic } from '../../lib/rooms';

export const MINUTE_CHOICES = [10, 15, 20, 30] as const;
export type PlanChoices = { days: number[]; minutes: number };
export const DEFAULT_CHOICES: PlanChoices = { days: [1, 3, 5], minutes: 15 };
export const CHOICES_KEY = 'studigo.grownUps.plan';

const isWeekday = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6;

/** What the parent chose last time on this device. Anything unreadable falls back to the defaults. */
export function parseChoices(raw: string | null): PlanChoices {
  if (!raw) return DEFAULT_CHOICES;
  try {
    const value = JSON.parse(raw) as { days?: unknown; minutes?: unknown };
    const days = Array.isArray(value.days) ? [...new Set(value.days.filter(isWeekday))].sort((a, b) => a - b) : [];
    const minutes = typeof value.minutes === 'number' && (MINUTE_CHOICES as readonly number[]).includes(value.minutes)
      ? value.minutes : DEFAULT_CHOICES.minutes;
    return { days: days.length ? days : DEFAULT_CHOICES.days, minutes };
  } catch {
    return DEFAULT_CHOICES;
  }
}

/** A plan needs at least one day, so the last day stays on. */
export function toggleDay(days: number[], day: number): number[] {
  if (days.includes(day)) return days.length > 1 ? days.filter((chosen) => chosen !== day) : days;
  return [...days, day].sort((a, b) => a - b);
}

/** The room's test date as the plan reads it: a calendar day, or null when there is none it can use. */
export function testDateOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date ? date : null;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const KIND_WORDS: Record<FamilyStepKind, string> = { remember: 'Remember', learn: 'Lesson', alone: 'Try alone' };
export const testDay = (date: string): string => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Null when the class's history could not be read, so nothing is planned from a guess. */
export function planFor(room: { topics: Topic[] | null; testDate: string | null } | undefined, choices: PlanChoices, now: number, zone: number): FamilyPlan | null {
  if (!room?.topics) return null;
  try {
    return familyPlan({ topics: room.topics, testDate: room.testDate, days: choices.days, minutes: choices.minutes, now, zone });
  } catch {
    return null;
  }
}
