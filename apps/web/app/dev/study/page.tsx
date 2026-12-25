import { notFound } from 'next/navigation';
import { RoomWorkspace } from '@/components/room/workspace';
import { AppShell } from '@/components/app-shell';
import type { Topic } from '@/lib/rooms';
import { programFlag } from '@/lib/program-flags';

// Synthetic visual/Coach fixture for local development and flagged, protected previews.
export default async function StudyFixture({searchParams,publicDemo=false}:{publicDemo?:boolean;searchParams:Promise<{mode?:string;phone?:string;bare?:string;shell?:string;rail?:string;ui?:string;learn?:string;empty?:string;canonical?:string}>}) {
  const {mode='coach',phone,bare,shell,rail,ui,learn,empty,canonical}=await searchParams;
  // Production stays closed. A branch preview can show *synthetic* Explore
  // even when the global Phase 3 rollout flag is disabled for real rooms.
  // The fixture uses hard-coded samples, never a learner's private room.
  const flaggedPreview = process.env.VERCEL_ENV === 'preview'
    && process.env.NEXT_PUBLIC_STUDIGO_PHASE3_FOUNDATION_UI === '1';
  const explorePreview = process.env.VERCEL_ENV === 'preview' && learn === 'explore';
  if (!publicDemo && process.env.NODE_ENV !== 'development' && !flaggedPreview && !explorePreview) notFound();
  if(phone) return <main style={{padding:16}}><p>Local visual fixture · 390px phone viewport</p><iframe title="Phone viewport" src={`/dev/study?mode=${encodeURIComponent(mode)}&bare=1${ui ? `&ui=${encodeURIComponent(ui)}` : ''}`} style={{width:390,height:850,border:'1px solid #172637'}}/></main>;
  const now=Date.parse('2026-09-12T12:00:00Z');
  const topics:Topic[]=[
    {id:'instinct-learned',title:'Instinctive and learned behaviors',mastery_score:42,status:'learning',priority:100,last_practiced_at:'2026-09-08T12:00:00Z'},
    {id:'inherited-environment',title:'Inherited traits and environment',mastery_score:0,status:'not_started',priority:95,last_practiced_at:null},
    {id:'variation-survival',title:'Variation and survival advantages',mastery_score:35,status:'learning',priority:90,last_practiced_at:'2026-09-11T12:00:00Z'},
    {id:'fossils-rock-layers',title:'Fossils and rock layers',mastery_score:63,status:'learning',priority:80,last_practiced_at:'2026-09-11T12:00:00Z'},
    {id:'phase-changes',title:'Phase changes and conservation of matter',mastery_score:0,status:'not_started',priority:75,last_practiced_at:null},
    {id:'dissolving',title:'Variables that affect dissolving',mastery_score:92,status:'mastered',priority:70,last_practiced_at:'2026-09-12T10:00:00Z'},
    {id:'solar-system',title:'Solar system objects and motion',mastery_score:63,status:'learning',priority:60,last_practiced_at:'2026-09-11T12:00:00Z'},
    {id:'forces',title:'Balanced and unbalanced forces',mastery_score:25,status:'learning',priority:55,last_practiced_at:'2026-09-10T12:00:00Z'}
  ].map((t,i)=>({...t,room_id:'fixture',objective:`I can explain and apply ${t.title.toLowerCase()} using evidence from the study guide.`,key_terms:[],order_index:i,origin:'study_guide',learner_edited:false})).map((topic,i)=>canonical==='1'?({...topic,canonical:{schemaVersion:1,revision:3,stage:i===0?'independent':i===1?'not_checked':i===5?'transfer':'practicing',reviewDue:false,needsCheck:i===2,dueAt:null,reasoningLevel:2,scaffoldLevel:0,rematchAt:null,supported:i!==7}}):topic) as Topic[];
  // Fixture-only reversible comparison; never permitted on authenticated room routes.
  const phase3FoundationUi = ui === 'phase3' ? true : ui === 'legacy' ? false : undefined;
  const workspace=<RoomWorkspace companion3d={programFlag("STUDIGO_COMPANION_3D")} phase3FoundationUi={phase3FoundationUi} phase3Learn={learn === "mission" || learn === "explore"} explorePreview={learn === "explore"} initialMode={learn === "mission" || learn === "explore" ? "learn" : mode} room={{id:'fixture',title:'Fifth Grade Science · Year-at-a-Glance',subject:'Life, physical & earth science',course_name:'2022–2023 scope and sequence',test_date:empty === '1' ? null : '2026-09-18',explain_level:'standard',created_at:new Date(now).toISOString(),updated_at:new Date(now).toISOString()}}
      topics={empty === '1' ? [] : topics} documents={empty === '1' ? [] : [{id:'source',room_id:'fixture',name:'2022–2023 Fifth Grade Science study guide.pdf',mime_type:'application/pdf',size_bytes:1000,source_type:'study_guide',status:'ready',error_message:null,page_count:12,page_label:'Page',ocr_page_count:0,chunk_count:24,created_at:new Date(now).toISOString()}]}
      readiness={empty === '1' ? {readiness:0,averageMastery:0,topicCount:0,practicedTopicCount:0,masteredCount:0,questionsAnswered:0,correctAnswers:0,cardsDue:0} : {readiness:40,averageMastery:53,topicCount:8,practicedTopicCount:6,masteredCount:1,questionsAnswered:12,correctAnswers:8,cardsDue:6}}
      evidence={[0,0,100].map((score,i)=>({topic_id:'tornado',source:'quiz' as const,score,is_correct:score===100,created_at:`2026-09-08T12:0${i}:00Z`}))} planEvents={[]} asOf={now}/>;
  // ?bare=1 mounts the room inside the same shell as the signed-in app (no fixture chrome), for phone checks.
  // ?shell=1 mounts the room inside the real sidebar (with sample rooms); ?rail=collapsed starts it collapsed.
  if(shell) return <AppShell initialCollapsed={rail==='collapsed'} rooms={[{id:'fixture',title:'Fifth Grade Science'},{id:'algebra',title:'Algebra I'},{id:'history',title:'US History: Reconstruction'}]} profile={{initials:'WL',label:'william@example.com'}}>{workspace}</AppShell>;
  if(bare) return <div className="appShell"><div className="appMain">{workspace}</div></div>;
  return <main style={{maxWidth:1180,margin:'24px auto',padding:'0 16px'}}><p className="hintText">LOCAL VISUAL FIXTURE · Synthetic evidence · Saving and AI require a configured project</p>{workspace}</main>;
}
