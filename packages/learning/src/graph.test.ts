import { test } from 'node:test';
import assert from 'node:assert/strict';
import { topicGraph, type GraphTopic } from './graph';

const topic = (id: string, order: number, title: string, objective: string | null = null, keyTerms: string[] = []): GraphTopic =>
  ({ id, order, title, objective, keyTerms });

test('No topics, one topic: nothing builds on anything', () => {
  assert.deepEqual(topicGraph([]), { parents: {}, children: {}, depth: {} });
  const one = topicGraph([topic('a', 0, 'Fractions', null, ['numerator'])]);
  assert.deepEqual(one, { parents: { a: [] }, children: { a: [] }, depth: { a: 0 } });
});

test('An earlier topic whose term appears later becomes its parent', () => {
  const graph = topicGraph([
    topic('parts', 0, 'Fraction parts', 'Name the numerator and the denominator', ['numerator', 'denominator']),
    topic('adding', 1, 'Adding fractions', 'Add fractions with the same denominator', ['common denominator']),
  ]);
  assert.deepEqual(graph.parents.adding, ['parts']);
  assert.deepEqual(graph.children.parts, ['adding']);
  assert.deepEqual(graph.parents.parts, []);
  assert.deepEqual(graph.depth, { parts: 0, adding: 1 });
});

test('Edges only point forward in guide order, even when the later topic is listed first', () => {
  const later = topic('adding', 1, 'Adding fractions', 'Use the denominator', []);
  const earlier = topic('parts', 0, 'Fraction parts', null, ['denominator']);
  assert.deepEqual(topicGraph([later, earlier]).parents.adding, ['parts']);
  assert.deepEqual(topicGraph([earlier, later]).parents.parts, []);
});

test('Same order breaks ties by id, so no cycle can form', () => {
  const graph = topicGraph([topic('b', 0, 'Cells', null, ['membrane']), topic('a', 0, 'Membrane', 'Cells need one', [])]);
  assert.deepEqual(graph.parents.b, ['a']);
  assert.deepEqual(graph.parents.a, []);
});

test('An edge a longer path already covers is removed', () => {
  const graph = topicGraph([
    topic('a', 0, 'Alpha', null, ['alpha']),
    topic('b', 1, 'Beta', 'Uses alpha', ['beta']),
    topic('c', 2, 'Gamma', 'Uses alpha and beta', []),
  ]);
  assert.deepEqual(graph.parents.b, ['a']);
  assert.deepEqual(graph.parents.c, ['b'], 'alpha reaches gamma through beta, so the direct edge goes');
  assert.deepEqual(graph.depth, { a: 0, b: 1, c: 2 });
});

test('Each topic keeps at most three parents, strongest first', () => {
  const parents = [
    topic('p1', 0, 'One', null, ['red']),
    topic('p2', 1, 'Two', null, ['green', 'blue']),
    topic('p3', 2, 'Three', null, ['yellow']),
    topic('p4', 3, 'Four', null, ['violet']),
  ];
  const child = topic('c', 4, 'Mixing', 'Blend red, green, blue, yellow and violet', []);
  const graph = topicGraph([...parents, child]);
  assert.equal(graph.parents.c!.length, 3);
  assert.deepEqual(graph.parents.c, ['p2', 'p4', 'p3'], 'two shared terms first, then the nearest of the one-term parents');
});

test('Terms that more than a third of six or more topics share are ignored', () => {
  const topics = Array.from({ length: 6 }, (_, i) => topic(`t${i}`, i, `Unit ${i}`, 'Every system has parts', []));
  const graph = topicGraph(topics);
  assert.deepEqual(Object.values(graph.parents).flat(), [], 'system is too common to link anything');
});

test('Accents, plurals and case do not hide a link', () => {
  const graph = topicGraph([
    topic('a', 0, 'Cell', null, ['Équation']),
    topic('b', 1, 'Biology', 'Each cell has an equation', []),
  ]);
  assert.deepEqual(graph.parents.b, ['a']);
  assert.deepEqual(topicGraph([topic('a', 0, 'Cells', null, ['Equations']), topic('b', 1, 'Biology', 'one equation', [])]).parents.b, ['a']);
});

test('Whole words only: cellular does not match cell', () => {
  const graph = topicGraph([topic('a', 0, 'Cell', null, []), topic('b', 1, 'Cellular respiration', null, [])]);
  assert.deepEqual(graph.parents.b, []);
});

test('Repeated titles, empty key terms and missing objectives do not crash', () => {
  const graph = topicGraph([
    topic('a', 0, 'Fractions', null, []),
    topic('b', 1, 'Fractions', null, []),
    topic('c', 2, 'Review', null, []),
  ]);
  assert.deepEqual(graph.parents.b, ['a']);
  assert.deepEqual(graph.parents.c, []);
});

test('Two topics with the same id are refused', () => {
  assert.throws(() => topicGraph([topic('a', 0, 'One'), topic('a', 1, 'Two')]), /Duplicate topic id/);
});

test('Same input gives the same graph whatever order the array is in', () => {
  const topics = Array.from({ length: 40 }, (_, i) => topic(`t${i}`, i, `Topic ${i} ${['sound', 'light', 'heat'][i % 3]}`,
    i > 0 ? `Use term${i - 1} and term${Math.floor(i / 2)}` : null, [`term${i}`]));
  const forward = topicGraph(topics);
  const shuffled = topicGraph([...topics].reverse());
  assert.deepEqual(shuffled, forward);
});

test('Three hundred topics: parents are earlier, at most three, and children and depth agree', () => {
  const topics = Array.from({ length: 300 }, (_, i) => topic(`t${String(i).padStart(3, '0')}`, i,
    `Unit ${i} ${['sound', 'light', 'heat', 'force'][i % 4]}`,
    i > 1 ? `Use term${i - 1} and term${i - 2} with the idea` : null, [`term${i}`]));
  const graph = topicGraph(topics);
  for (const t of topics) {
    const parents = graph.parents[t.id]!;
    assert.ok(parents.length <= 3);
    for (const p of parents) {
      assert.ok(topics.find((x) => x.id === p)!.order < t.order);
      assert.ok(graph.children[p]!.includes(t.id));
      assert.ok(graph.depth[t.id]! > graph.depth[p]!);
    }
  }
});
