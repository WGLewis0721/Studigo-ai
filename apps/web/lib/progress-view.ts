import type { LearnerProfile } from '@studigo/learning';
import type { Topic } from './rooms';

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
