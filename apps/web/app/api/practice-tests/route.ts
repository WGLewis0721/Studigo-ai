import { randomUUID } from 'node:crypto';
import { guardAiRequest } from "@/lib/ai-admission";
import { generateQuizQuestions } from '@studigo/ai';
import { parseAssessmentModes, TEST_QUESTION_COUNTS, type AssessmentMode } from '@/lib/practice-assessment';
import { requireApiUser } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/service';
import { assertRoomAccess, fetchChunksByIds, markersToCitations, retrieveForRoom } from '@/lib/retrieval';
import { materialReader } from '@/lib/math-material';
import { loadPracticeHistory, questionWriter, writeShares, type QuestionRow } from '@/lib/practice-build';
import { programFlag } from '@/lib/program-flags';
import { allocateTestQuestions } from '@/lib/study-planning';
import { readConfidence, readSelectedChoice } from '@/lib/grading';
import { TOPIC_COLUMNS, type Topic } from '@/lib/rooms';
import { dedupeQuestions } from '@/lib/recommendation-engine';
import { selectPracticeTopics } from '@/lib/practice-topic-selection';
export const runtime='nodejs';
export const maxDuration=300;
const SAFE_QUESTION_COLUMNS='id,kind,prompt,choices,difficulty,topic_id,test_position';
/** Starts with short answer so the opening question cannot be guessed. */
const TEST_KIND_ROTATION=['short_answer','multiple_choice','fill_blank','true_false','multiple_choice'] as const;

export async function GET(request: Request) {
  const {supabase,user,unauthorized}=await requireApiUser(); if(!user) return unauthorized;
  const url=new URL(request.url); const testId=url.searchParams.get('testId'); const roomId=url.searchParams.get('roomId');
  if(testId) {
    const {data:test,error}=await supabase.from('practice_tests').select('*').eq('id',testId).maybeSingle();
    if(error||!test) return Response.json({error:'Practice test not found.'},{status:404});
    const {data:questions,error:questionError}=await supabase.from('quiz_questions').select(SAFE_QUESTION_COLUMNS).eq('practice_test_id',test.id).order('test_position');
    if(questionError) return Response.json({error:'Could not load test questions.'},{status:500});
    return Response.json({test,questions});
  }
  if(!roomId) return Response.json({error:'A room is required.'},{status:400});
  const {data:tests,error}=await supabase.from('practice_tests').select('id,title,status,created_at,submitted_at,result,topic_snapshot').eq('room_id',roomId).order('created_at',{ascending:false}).limit(10);
  if(error) return Response.json({error:'Could not load practice tests.'},{status:500});
  return Response.json({tests:tests??[]});
}

async function guardedPost(request: Request) {
  const {supabase,user,unauthorized}=await requireApiUser(); if(!user) return unauthorized;
  const body=await request.json().catch(()=>null);
  if(typeof body?.roomId!=='string' || !(TEST_QUESTION_COUNTS as readonly number[]).includes(body?.count)) return Response.json({error:'Choose a room and test length.'},{status:400});
  // Absent selection preserves existing saved clients. An explicit invalid selection is rejected.
  const requestedKinds=body.kinds===undefined?null:parseAssessmentModes(body.kinds);
  if(body.kinds!==undefined&&!requestedKinds) return Response.json({error:'Select one or more valid question types.'},{status:400});
  const room=await assertRoomAccess(supabase,body.roomId); if(!room) return Response.json({error:'Study Room not found.'},{status:404});
  const {data:rows,error}=await supabase.from('topics').select(TOPIC_COLUMNS).eq('room_id',body.roomId).eq('active',true);
  if(error) return Response.json({error:'Could not load the current study scope.'},{status:500});
  const topics=(rows??[]) as Topic[];
  const selected=body.topicIds===undefined?topics:selectPracticeTopics(topics,body.topicIds);
  if(!selected) return Response.json({error:'Select one or more current topics in this room.'},{status:400});
  if(!selected.length) return Response.json({error:'Add a study topic before building a test.'},{status:422});
  const allocation=allocateTestQuestions(selected,body.count);
  try {
    const retrieve=(topic: Topic)=>retrieveForRoom({supabase,roomId:body.roomId,query:`${topic.title}. ${topic.objective??''}`,matchCount:8});
    const writer=programFlag('STUDIGO_SMART_PRACTICE')?await questionWriter({
      topics,history:await loadPracticeHistory(supabase,body.roomId),seed:randomUUID(),retrieve,
      reader:materialReader({supabase,roomId:body.roomId,fetchChunks:fetchChunksByIds})
    }):null;
    // Rotate the format per topic so one test exercises recognition,
    // recall and explanation rather than twenty of the same shape.
    const shares=allocation.map((share,index)=>({...share,kind:TEST_KIND_ROTATION[index%TEST_KIND_ROTATION.length]!}));
    const written=await writeShares(shares,async({topic,count,kind},already: QuestionRow[]): Promise<QuestionRow[]>=>{
      // Math is worked out, not explained in a sentence, and that way the engine can grade it.
      if(writer) return writer.write({topic,count,already,fewer:true,needsSource:true,kinds:requestedKinds??[kind==='short_answer'&&writer.hasMath(topic)?'fill_blank':kind]});
      const chunks=await retrieve(topic);
      if(!chunks.length) throw new Error(`Add supporting material for “${topic.title}” before testing it.`);
      const asked=already.filter(row=>row.topic_id===topic.id).map(row=>row.prompt);
      const generated=dedupeQuestions(await generateQuizQuestions({chunks,topicTitle:topic.title,objective:topic.objective??undefined,count,
        ...(requestedKinds?{kinds:requestedKinds}:{kind}),...(asked.length?{avoidPrompts:asked}:{})}),asked).filter(q=>
        (requestedKinds?requestedKinds.includes(q.kind as AssessmentMode):q.kind===kind)&&q.sourceMarkers.length>0
      );
      return generated.map(q=>({topic_id:topic.id,kind:q.kind,prompt:q.prompt,choices:q.choices,correct_choice:q.correctChoice,
        expected_answer:q.expectedAnswer,accepted_answers:q.acceptedAnswers,explanation:q.explanation,difficulty:q.difficulty,citations:markersToCitations(q.sourceMarkers,chunks)}));
    });
    const questions=written.flat();
    const covered=allocation.flatMap(({topic},at)=>written[at]!.length?[{id:topic.id,title:topic.title,objective:topic.objective,priority:topic.priority,questions:written[at]!.length}]:[]);
    // A handful of questions, or one topic, is not a test of the class.
    if(covered.length<2||questions.length*2<body.count) return Response.json({error:'There is not enough in your pages for a whole test yet. Add more material, then try again.'},{status:422});
    const {data:testId,error:saveError}=await createServiceSupabaseClient().rpc('create_practice_test',{
      p_room_id:body.roomId,p_owner_id:user.id,
      p_topics:covered,p_questions:questions
    });
    if(saveError||!testId) throw new Error('The test could not be saved. The study scope may have changed; try again.');
    return Response.json({testId,coveredTopics:covered.length,totalTopics:selected.length},{status:201});
  } catch(error) { return Response.json({error:error instanceof Error?error.message:'Could not build the test.'},{status:422}); }
}

/** Autosave only responses, never scores or answer keys. */
export async function PATCH(request: Request) {
  const {supabase,user,unauthorized}=await requireApiUser(); if(!user) return unauthorized;
  const body=await request.json().catch(()=>null);
  if(typeof body?.testId!=='string'||!body.answers||typeof body.answers!=='object') return Response.json({error:'Invalid draft.'},{status:400});
  const {data:owned}=await supabase.from('practice_tests').select('id,status').eq('id',body.testId).maybeSingle();
  if(!owned) return Response.json({error:'Test not found.'},{status:404});
  const {data:questions,error:questionError}=await supabase.from('quiz_questions').select('id,choices').eq('practice_test_id',owned.id);
  if(questionError||!questions?.length) return Response.json({error:'Could not load this draft.'},{status:500});
  const answers: Record<string,{selectedChoice:number|null;response:string;confidence:number|null}>={};
  for(const q of questions??[]) {
    const a=body.answers[q.id];
    if(a) answers[q.id]={selectedChoice:readSelectedChoice(a.selectedChoice,q),
      response:typeof a.response==='string'?a.response.slice(0,4000):'',
      confidence:readConfidence(a.confidence)};
  }
  const {data:saved,error}=await createServiceSupabaseClient().from('practice_tests').update({draft_answers:answers}).eq('id',owned.id).eq('owner_id',user.id).eq('status','draft').select('id').maybeSingle();
  if(error||!saved) return Response.json({error:'This draft could not be saved. Reload the test.'},{status:409});
  return Response.json({saved:true});
}

export async function POST(request: Request) {
  return guardAiRequest(request, "practice-test-generate", guardedPost);
}
