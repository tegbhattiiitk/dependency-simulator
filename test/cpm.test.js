import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseCSV } from '../lib/csv.js';
import { tasksFromCSVRows, computeCPM, simulateDelay } from '../lib/cpm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

function loadTasks(file) {
  const text = readFileSync(path.join(root, 'sample-data', file), 'utf8');
  return tasksFromCSVRows(parseCSV(text).rows);
}

function sample() {
  return loadTasks('tasks.csv');
}

test('sample project parses into 7 tasks with predecessors split on ";"', () => {
  const tasks = sample();
  assert.equal(tasks.length, 7);
  const m = tasks.find((t) => t.id === 'M');
  assert.deepEqual(m.predecessors, ['A', 'B']);
  const a = tasks.find((t) => t.id === 'A');
  assert.deepEqual(a.predecessors, []);
});

test('critical path method matches hand-computed schedule for the sample project', () => {
  const result = computeCPM(sample());
  assert.equal(result.ok, true);
  assert.equal(result.projectFinish, 15);

  const byId = Object.fromEntries(result.tasks.map((t) => [t.id, t]));
  assert.deepEqual([byId.A.es, byId.A.ef], [0, 5]);
  assert.deepEqual([byId.B.es, byId.B.ef], [0, 3]);
  assert.deepEqual([byId.M.es, byId.M.ef], [5, 5]);
  assert.deepEqual([byId.C.es, byId.C.ef], [5, 9]);
  assert.deepEqual([byId.D.es, byId.D.ef], [5, 11]);
  assert.deepEqual([byId.E.es, byId.E.ef], [11, 14]);
  assert.deepEqual([byId.F.es, byId.F.ef], [14, 15]);

  assert.equal(byId.A.slack, 0);
  assert.equal(byId.B.slack, 2);
  assert.equal(byId.C.slack, 2);
  assert.equal(byId.D.slack, 0);
  assert.equal(byId.E.slack, 0);
  assert.equal(byId.F.slack, 0);

  assert.deepEqual(result.criticalPath, ['A', 'M', 'D', 'E', 'F']);
});

test('every input task appears exactly once in the CPM output', () => {
  const tasks = sample();
  const result = computeCPM(tasks);
  const outIds = result.tasks.map((t) => t.id).sort();
  const inIds = tasks.map((t) => t.id).sort();
  assert.deepEqual(outIds, inIds);
});

test('acceptance check: a 1-day slip on the 3-day branch (slack 2) leaves the finish unchanged', () => {
  const sim = simulateDelay(sample(), 'B', 1);
  assert.equal(sim.ok, true);
  assert.equal(sim.baselineSlack, 2);
  assert.equal(sim.baselineFinish, 15);
  assert.equal(sim.revisedFinish, 15);
  assert.equal(sim.delta, 0);
  assert.equal(sim.absorbed, true);
});

test('a delay on the critical path moves the finish date by the full delay', () => {
  const sim = simulateDelay(sample(), 'A', 1);
  assert.equal(sim.baselineSlack, 0);
  assert.equal(sim.baselineFinish, 15);
  assert.equal(sim.revisedFinish, 16);
  assert.equal(sim.delta, 1);
  assert.equal(sim.absorbed, false);
});

test('a delay larger than available slack only moves the finish by the excess', () => {
  // B has 2 days of slack; a 3-day delay should push the finish out by 1 day.
  const sim = simulateDelay(sample(), 'B', 3);
  assert.equal(sim.baselineSlack, 2);
  assert.equal(sim.delta, 1);
  assert.equal(sim.revisedFinish, 16);
});

test('acceptance check: circular dependencies are detected, not silently computed', () => {
  const cyclic = loadTasks('cyclic_tasks.csv');
  const result = computeCPM(cyclic);
  assert.equal(result.ok, false);
  assert.equal(result.error.type, 'circular');
  // Every task in the 3-task fixture is part of the one cycle.
  const cycleSet = new Set(result.error.cycle);
  assert.ok(cycleSet.has('X'));
  assert.ok(cycleSet.has('Y'));
  assert.ok(cycleSet.has('Z'));
});

test('an unknown predecessor is reported instead of crashing', () => {
  const tasks = [
    { id: 'A', name: 'A', duration: 1, predecessors: [] },
    { id: 'B', name: 'B', duration: 1, predecessors: ['GHOST'] },
  ];
  const result = computeCPM(tasks);
  assert.equal(result.ok, false);
  assert.equal(result.error.type, 'unknown_predecessor');
  assert.equal(result.error.details[0].missingPredecessor, 'GHOST');
});
