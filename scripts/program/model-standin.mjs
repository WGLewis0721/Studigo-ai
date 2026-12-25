// A stand-in for the hosted model, for evidence runs that have no OpenAI credential.
// It is not the production model and its wording proves nothing about production wording.
//
//   node scripts/program/model-standin.mjs
//   OPENAI_API_KEY=local OPENAI_BASE_URL=http://127.0.0.1:4010/v1 pnpm --filter @studigo/web start
//
// - /v1/embeddings: hashed word counts, 1536 numbers. The same text always gives the same vector.
// - /v1/responses:  passed to a local Ollama model when STANDIN_OLLAMA_MODEL is set, otherwise 503.
//                   With STANDIN_SCRIPT set, topic lists, page photos, explanations, quizzes and Coach questions get the
//                   answers written in that file. Several files, split by commas, each answer for their own pages.
// - /calls:         every call so far, so a run can show which replies used a model.
//                   /calls?find=word adds `found`: did the app send that word to the model?
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';

const port = Number(process.env.STANDIN_PORT ?? 4010);
const ollama = (process.env.STANDIN_OLLAMA_URL ?? 'http://127.0.0.1:11434').replace(/\/+$/, '');
const model = process.env.STANDIN_OLLAMA_MODEL ?? '';
const DIMENSIONS = 1536;
const calls = [];
/** What the app sent with each call. Kept here and never returned: a run asks whether a word is in it. */
const sent = new Map();
const note = (call, body) => { calls.push(call); sent.set(call, JSON.stringify(body).toLowerCase()); };

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const scriptPaths = (process.env.STANDIN_SCRIPT ?? '').split(',').filter(Boolean);
const scripts = await Promise.all(scriptPaths.map(async (path) => JSON.parse(await readFile(path, 'utf8'))));
const merged = (part) => Object.assign({}, ...scripts.map((item) => item[part]));
const script = scripts.length ? { explanations: merged('explanations'), quizzes: merged('quizzes'), coach: merged('coach') } : null;
/** One script answers for everything. Of several, the one that shares the most words with the pages; none for a page that is not test material. */
const topicsFor = (sent) => {
  if (scripts.length === 1) return scripts[0].topics;
  const page = sent.toLowerCase();
  if (!page.includes('synthetic')) return null;
  const shared = ({ topics }) => topics.flatMap((topic) => [...topic.key_terms, ...topic.title.split(' ').filter((word) => word.length > 5)]).filter((word) => page.includes(word.toLowerCase())).length;
  return scripts.map((item) => ({ item, score: shared(item) })).sort((a, b) => b.score - a.score)[0].item.topics;
};
const readings = new Map((await Promise.all(scripts.map((item, index) => Promise.all(Object.entries(item.readings ?? {}).map(async ([file, text]) => [digest(await readFile(join(dirname(scriptPaths[index]), file))), { file, text }]))))).flat());

/** The answer written for this request, or null when the script has none. */
function scripted(body) {
  if (!script) return null;
  if (body.text?.format?.name === 'studigo_topic_map') {
    const topics = topicsFor(JSON.stringify(body.input));
    return topics ? { kind: 'scripted topics', text: JSON.stringify({ topics }) } : null;
  }
  const asked = (Array.isArray(body.input) ? body.input : []).filter((message) => message.role === 'user').map((message) => textOf(message.content)).join('\n');
  const titled = (answers) => Object.entries(answers ?? {}).find(([title]) => asked.split('Numbered source excerpts')[0].includes(title))?.[1];
  // The number of the excerpt that holds the line an answer was written from, so its source is the real one.
  const marker = (line) => {
    const at = asked.indexOf(line);
    if (at < 0) throw new Error(`The app did not send the excerpt with "${line}".`);
    return Number([...asked.slice(0, at).matchAll(/marker\\*":(\d+)/g)].at(-1)[1]);
  };
  if (body.text?.format?.name === 'studigo_quiz') {
    const quiz = titled(script.quizzes);
    return quiz ? { kind: 'scripted quiz', text: JSON.stringify({ questions: quiz.questions.map((question) => ({ ...question, source_markers: [marker(quiz.from)] })) }) } : null;
  }
  if (body.text?.format?.name === 'studigo_coach_question') {
    const coach = titled(script.coach);
    return coach ? { kind: 'scripted coach question', text: JSON.stringify({ question: coach.question, expected_concepts: coach.concepts, source_markers: [marker(coach.from)] }) } : null;
  }
  const lesson = body.text?.format ? null : titled(script.explanations);
  if (lesson) return { kind: 'scripted explanation', text: lesson.text.replaceAll('[page]', `[${marker(lesson.from)}]`) };
  const parts = (Array.isArray(body.input) ? body.input : []).flatMap((message) => (Array.isArray(message.content) ? message.content : []));
  const picture = parts.map((part) => part.image_url ?? part.file_data).find(Boolean);
  if (!picture) return null;
  const reading = readings.get(digest(Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64')));
  return reading ? { kind: 'scripted reading', ...reading } : null;
}

function hash(word) {
  let value = 2166136261;
  for (const ch of word) value = Math.imul(value ^ ch.codePointAt(0), 16777619) >>> 0;
  return value;
}

export function embed(text) {
  const vector = new Array(DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? ['empty']) vector[hash(word) % DIMENSIONS] += 1;
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}

const readBody = async (request) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
};

const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n');

/** A small model can repeat itself without end, so each list and sentence in an answer gets a limit. */
const LIST_LIMIT = 4;
const TEXT_LIMIT = 120;
const boundAnswer = (schema) => {
  if (Array.isArray(schema)) return schema.map(boundAnswer);
  if (!schema || typeof schema !== 'object') return schema;
  const bounded = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, boundAnswer(value)]));
  if (schema.type === 'string' && !schema.enum) return { ...bounded, maxLength: Math.min(schema.maxLength ?? TEXT_LIMIT, TEXT_LIMIT) };
  return schema.type === 'array' ? { ...bounded, maxItems: Math.min(schema.maxItems ?? LIST_LIMIT, LIST_LIMIT) } : bounded;
};

const reply = (text, status = 'completed') => ({
  id: `resp_${calls.length}`, object: 'response', created_at: Math.floor(Date.now() / 1000), status, model, error: null,
  incomplete_details: status === 'incomplete' ? { reason: 'max_output_tokens' } : null, parallel_tool_calls: false, tools: [],
  output: [{ id: `msg_${calls.length}`, type: 'message', role: 'assistant', status, content: [{ type: 'output_text', text, annotations: [] }] }],
  usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } }
});

async function chat(body, onDelta) {
  const format = body.text?.format;
  const response = await fetch(`${ollama}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: true,
      messages: body.input.map((message) => ({ role: message.role === 'developer' ? 'system' : message.role, content: textOf(message.content) })),
      ...(format?.type === 'json_schema' ? { format: boundAnswer(format.schema) } : {}),
      options: { temperature: 0, seed: 7, num_ctx: 8192, num_predict: body.max_output_tokens ?? 1200 }
    })
  });
  if (!response.ok) throw new Error(`Ollama answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  let text = '';
  let rest = '';
  let last = {};
  const decoder = new TextDecoder();
  for await (const part of response.body) {
    rest += decoder.decode(part, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const line of lines.filter(Boolean)) {
      last = JSON.parse(line);
      const delta = last.message?.content ?? '';
      if (!delta) continue;
      text += delta;
      onDelta?.(delta);
    }
  }
  return { text, status: last.done_reason === 'length' ? 'incomplete' : 'completed', tokens: last.eval_count ?? null };
}

const server = createServer(async (request, response) => {
  const json = (status, value) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };
  try {
    const asked = new URL(request.url, 'http://standin');
    if (asked.pathname === '/calls') {
      const word = asked.searchParams.get('find')?.toLowerCase();
      return json(200, word ? calls.map((call) => ({ ...call, found: sent.get(call).includes(word) })) : calls);
    }
    if (request.method !== 'POST') return json(404, { error: { message: 'Not found' } });
    const body = await readBody(request);
    if (request.url === '/v1/embeddings') {
      const inputs = [body.input].flat();
      note({ at: new Date().toISOString(), kind: 'embedding', count: inputs.length }, body);
      // The SDK asks for base64 unless told otherwise, and reads little-endian floats.
      const encode = (vector) => (body.encoding_format === 'base64' ? Buffer.from(new Float32Array(vector).buffer).toString('base64') : vector);
      return json(200, {
        object: 'list', model: body.model, usage: { prompt_tokens: 0, total_tokens: 0 },
        data: inputs.map((input, index) => ({ object: 'embedding', index, embedding: encode(embed(String(input))) }))
      });
    }
    if (request.url !== '/v1/responses') return json(404, { error: { message: 'Not found' } });
    const written = scripted(body);
    if (written) {
      note({ at: new Date().toISOString(), kind: written.kind, ...(written.file ? { file: written.file } : {}) }, body);
      return json(200, reply(written.text));
    }
    const call = { at: new Date().toISOString(), kind: 'response', purpose: body.text?.format?.name ?? 'words', served: Boolean(model) };
    note(call, body);
    if (!model) return json(503, { error: { message: 'The stand-in has no language model.', type: 'server_error' } });
    const started = Date.now();
    const finish = ({ status, tokens }) => {
      Object.assign(call, { ms: Date.now() - started, status, tokens });
      console.log(JSON.stringify(call));
    };
    if (!body.stream) {
      const answer = await chat(body);
      finish(answer);
      return json(200, reply(answer.text, answer.status));
    }
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    let sequence = 0;
    const send = (type, value) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: (sequence += 1), ...value })}\n\n`);
    send('response.created', { response: reply('', 'in_progress') });
    const answer = await chat(body, (delta) => send('response.output_text.delta', { item_id: 'msg', output_index: 0, content_index: 0, delta }));
    finish(answer);
    send(answer.status === 'incomplete' ? 'response.incomplete' : 'response.completed', { response: reply(answer.text, answer.status) });
    response.end();
  } catch (error) {
    console.error(error);
    if (response.headersSent) response.end();
    else json(500, { error: { message: error instanceof Error ? error.message : 'The stand-in failed.', type: 'server_error' } });
  }
});

server.listen(port, '127.0.0.1', () => console.log(`Model stand-in on http://127.0.0.1:${port}/v1 (${model ? `words from ${model}` : 'embeddings only'})`));
