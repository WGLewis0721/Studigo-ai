"use client";
import { StudyRoomEmptyState } from './study-room-empty-state';
import type { WeakArea } from '@/lib/study-planning';
import { HeaderMascot } from './mode-header';
import './phase3-rooms.css';
export function WeakAreasPanel({areas,onStudy}:{areas:WeakArea[];onStudy:(mode:'learn'|'quiz'|'cards',topicId:string)=>void}) {
  return <section className="weakAreasPanel">
    <div className="roomSectionIntro"><span className="tinyLabel">PROGRESS ROOM / FOCUS</span><h2>Start where it matters.</h2><p>{areas.some(area=>area.topic.canonical?.profile)?"The first one helps you most right now. Do one, then see how you feel.":"These priorities come from your current topic and practice signals. Learn this opens an ungraded reading. Quiz answers and card self-ratings provide different kinds of practice evidence."}</p></div>
    <HeaderMascot state="explain"/>
    {!areas.length?<StudyRoomEmptyState title="No weak areas to rank right now." description="If you have topics, keep recall fresh with a practice test. Otherwise, add a study guide first." />:
      <ol className="weakAreaList">{areas.map((area,index)=><li key={area.topic.id}>
        <span className="priorityNumber">{String(index+1).padStart(2,'0')}</span>
        <div className="weakAreaBody"><span className="tinyLabel">{area.label}</span><h3>{area.topic.title}</h3><ul>{area.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul></div>
        <button type="button" className="buttonPrimary" onClick={()=>onStudy(area.recommendation,area.topic.id)}>{area.recommendation==='learn'?'Learn this':area.recommendation==='cards'?'Review cards':'Practice 5 questions'} <span>→</span></button>
      </li>)}</ol>}
  </section>;
}
