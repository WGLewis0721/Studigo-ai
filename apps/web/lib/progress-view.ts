import type { LearnerProfile } from '@studigo/learning';
import type { Topic } from './rooms';
import type { Calibration, WeakArea } from './study-planning';

/** What each stage is called on screen. Short, and true to what was saved. */
export const STAGE_WORDS: Record<LearnerProfile['stage'], string> = {
  unseen: 'New', introduced: 'Started', assisted: 'With help', independent: 'On your own', transfer: 'Somewhere new', retained: 'Still got it'
};

/** Present saved evidence, never the canonical compatibility index as a percent. */
export function topicEvidenceLabel(topic: Pick<Topic,'canonical'|'last_practiced_at'|'mastery_score'|'status'>): string {
  const c=topic.canonical;
  if(c?.profile){
    if(!c.supported)return 'Its pages are missing';
    if(c.needsCheck)return 'Take another look';
    return c.reviewDue?`${STAGE_WORDS[c.profile.stage]} · Ready for a memory check`:STAGE_WORDS[c.profile.stage];
  }
  if(c){
    if(!c.supported)return 'Source unavailable';
    if(c.needsCheck)return 'Needs another check';
    const stage={not_checked:'Not checked',practicing:'Practicing',independent:'Independent recall',transfer:'Applied independently'}[c.stage];
    return c.reviewDue?`${stage} · Review due`:stage;
  }
  if(!topic.last_practiced_at)return 'Not practiced';
  return `${Math.round(Number(topic.mastery_score))}% saved practice score`;
}

export function practiceCoverage(practiced: number, total: number): number {
  return total>0?Math.round(Math.max(0,Math.min(total,practiced))/total*100):0;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "tomorrow", "on Monday", "next week". Days are the student's own calendar days, so only the browser can say. */
export function whenItIs(iso: string, now: Date): string {
  const then = new Date(iso);
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const ahead = Math.round((day(then) - day(now)) / 86_400_000);
  if (then <= now) return 'now';
  if (ahead <= 0) return 'later today';
  if (ahead === 1) return 'tomorrow';
  if (ahead < 7) return `on ${DAYS[then.getDay()]}`;
  return ahead < 14 ? 'next week' : 'in about two weeks';
}

export type StampId = 'own' | 'still' | 'somewhere';
/**
 * The three things a student can earn on a topic. Getting help is not one of
 * them and is not a gap either: it is said in words, next to the stamps.
 */
export function stampsFor(profile: LearnerProfile): Array<{ id: StampId; word: string; earned: boolean }> {
  return [
    { id: 'own', word: 'On your own', earned: profile.independent.earned },
    { id: 'still', word: 'Still got it', earned: profile.retained.earned },
    { id: 'somewhere', word: 'Somewhere new', earned: profile.transfer.earned }
  ];
}

/** One line about one topic: what happened, then what to do. `now` is null until the browser knows what day it is. */
export function topicLine(canonical: NonNullable<Topic['canonical']> & { profile: LearnerProfile }, now: Date | null): string {
  const { profile, supported, reviewDue } = canonical;
  if (!supported) return 'Its pages are missing. Add them again to keep going.';
  if (profile.needsCheck) return 'You had this one, then it slipped. It happens. Go get it back.';
  if (reviewDue) return 'Ready for a memory check. Do you still have it?';
  if (profile.stage === 'unseen') return 'Not started yet.';
  if (profile.stage === 'introduced') return 'You\'ve started. Get it right on your own for your first stamp.';
  if (profile.stage === 'assisted') return 'You got this with help. Now try one on your own.';
  const next = profile.checkAt && now ? whenItIs(profile.checkAt, now) : 'after a good night\'s sleep';
  return profile.retained.earned ? `It stuck! I'll check again ${next}.` : `Let it rest. Come back ${next} and see if it stuck.`;
}

export type ProgressHeadline = { title: string; line: string; action: { label: string; mode: WeakArea['recommendation']; topicId: string } | null };

/** What Studigo says at the top of Progress. One thing to do, or a real reason to stop for today. */
export function progressHeadline(topics: Topic[], areas: WeakArea[], now: Date | null): ProgressHeadline {
  const profiles = topics.flatMap((topic) => topic.canonical?.profile ? [topic.canonical.profile] : []);
  const stamps = profiles.flatMap(stampsFor).filter((stamp) => stamp.earned).length;
  const first = areas[0];
  if (!first) {
    const checks = profiles.flatMap((profile) => profile.checkAt ? [profile.checkAt] : []).sort();
    const next = checks[0] && now ? whenItIs(checks[0], now) : null;
    return { title: 'All caught up. Look at you!', action: null,
      line: next ? `Your next memory check is ${next}. Resting is part of it, so go do something fun.` : 'Resting is part of it, so go do something fun.' };
  }
  const { topic, recommendation: mode } = first;
  const canonical = topic.canonical!;
  const action = (label: string) => ({ label, mode, topicId: topic.id });
  if (first.blindSpots) return { title: 'Wait, I want to look at one with you.', line: `You felt sure about ${topic.title}, and it didn't go your way. Those are the best ones to fix.`, action: action('Try it again') };
  if (first.step?.why === 'build_first' && first.step.helps) return { title: 'I found the sticky bit.', line: `${topic.title} is what makes ${first.step.helps} work. Let's get it solid first.`, action: action('Start with this one') };
  if (first.step?.why === 'stretch') return { title: 'Want a trickier one?', line: `You've got ${topic.title}. Let's see how far it goes.`, action: action('Go further') };
  if (canonical.needsCheck) return { title: 'One slipped. Let\'s get it back.', line: `You had ${topic.title} before, so it'll come back faster this time.`, action: action('Get it back') };
  if (canonical.reviewDue) return { title: 'Did it stick?', line: `You did ${topic.title} on your own before. Let's see if you still have it.`, action: action('Start a memory check') };
  if (canonical.stage === 'not_checked') return stamps
    ? { title: `${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} so far. Want another?`, line: `${topic.title} is new. We'll start with the lesson.`, action: action('Start the lesson') }
    : { title: 'Let\'s earn your first stamp.', line: `${topic.title} is a good place to start.`, action: action('Start the lesson') };
  return { title: stamps ? `${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} so far. Want another?` : 'You\'re close to your first stamp.',
    line: `Get ${topic.title} right on your own and it's yours.`, action: action('Try it on your own') };
}

/** How well the student reads their own answers. Null until there are enough ratings to be fair. */
export function surenessLine(calibration: Pick<Calibration, 'label' | 'blindSpots' | 'underconfident'>): { title: string; line: string } | null {
  const times = (count: number) => count === 1 ? 'once' : `${count} times`;
  if (calibration.label === 'Overconfident') return { title: 'Slow down on the sure ones.', line: `You felt sure and missed ${times(calibration.blindSpots)}. Read those twice before you pick.` };
  if (calibration.label === 'Underconfident') return { title: 'You know more than you think.', line: `You said you were guessing and got it right ${times(calibration.underconfident)}. Trust yourself a little more.` };
  if (calibration.label === 'Well calibrated') return { title: 'You know what you know.', line: 'When you feel sure, you\'re usually right. When something feels shaky, study that one.' };
  return null;
}
