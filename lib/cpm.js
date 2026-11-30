// Critical Path Method: forward/backward pass, slack, critical path,
// circular-dependency detection, and single-task delay simulation.

export function tasksFromCSVRows(rows) {
  return rows.map((r) => ({
    id: String(r.TaskID ?? '').trim(),
    name: String(r.Name ?? '').trim(),
    duration: Number(r.Duration),
    predecessors: String(r.Predecessors ?? '')
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean),
  }));
}

function findCycle(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map(tasks.map((t) => [t.id, WHITE]));
  const stack = [];

  function visit(id) {
    color.set(id, GRAY);
    stack.push(id);
    const task = byId.get(id);
    for (const pred of task.predecessors) {
      if (!byId.has(pred)) continue; // unknown predecessor, reported separately
      const c = color.get(pred);
      if (c === GRAY) {
        const start = stack.indexOf(pred);
        return [...stack.slice(start), pred];
      }
      if (c === WHITE) {
        const found = visit(pred);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(id, BLACK);
    return null;
  }

  for (const t of tasks) {
    if (color.get(t.id) === WHITE) {
      const found = visit(t.id);
      if (found) return found;
    }
  }
  return null;
}

export function computeCPM(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));

  const unknown = [];
  for (const t of tasks) {
    for (const p of t.predecessors) {
      if (!byId.has(p)) unknown.push({ task: t.id, missingPredecessor: p });
    }
  }
  if (unknown.length > 0) {
    return { ok: false, error: { type: 'unknown_predecessor', details: unknown } };
  }

  // Dependency edges run predecessor -> task, so a cycle here is a
  // circular dependency: some task would have to finish before itself starts.
  const cycle = findCycle(tasks);
  if (cycle) {
    return { ok: false, error: { type: 'circular', cycle } };
  }

  const successors = new Map(tasks.map((t) => [t.id, []]));
  for (const t of tasks) {
    for (const p of t.predecessors) successors.get(p).push(t.id);
  }

  // Topological order via DFS postorder (safe: no cycle exists at this point).
  const visited = new Set();
  const order = [];
  function visit(id) {
    visited.add(id);
    for (const p of byId.get(id).predecessors) {
      if (!visited.has(p)) visit(p);
    }
    order.push(id);
  }
  for (const t of tasks) if (!visited.has(t.id)) visit(t.id);

  const es = new Map();
  const ef = new Map();
  for (const id of order) {
    const task = byId.get(id);
    const start = task.predecessors.length === 0
      ? 0
      : Math.max(...task.predecessors.map((p) => ef.get(p)));
    es.set(id, start);
    ef.set(id, start + task.duration);
  }

  const projectFinish = Math.max(0, ...order.map((id) => ef.get(id)));

  const lf = new Map();
  const ls = new Map();
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const id = order[i];
    const task = byId.get(id);
    const succ = successors.get(id);
    const finish = succ.length === 0
      ? projectFinish
      : Math.min(...succ.map((s) => ls.get(s)));
    lf.set(id, finish);
    ls.set(id, finish - task.duration);
  }

  const resultTasks = order.map((id) => {
    const task = byId.get(id);
    const slack = ls.get(id) - es.get(id);
    return {
      id: task.id,
      name: task.name,
      duration: task.duration,
      predecessors: task.predecessors,
      es: es.get(id),
      ef: ef.get(id),
      ls: ls.get(id),
      lf: lf.get(id),
      slack,
      critical: slack === 0,
    };
  });

  const criticalPath = resultTasks.filter((t) => t.critical).map((t) => t.id);

  return { ok: true, tasks: resultTasks, projectFinish, criticalPath };
}

// Delays one task by `delayDays` (added to its duration) and compares the
// resulting project finish against the baseline, so a reviewer can see
// whether slack absorbed the delay or the finish date actually moved.
export function simulateDelay(tasks, taskId, delayDays) {
  const baseline = computeCPM(tasks);
  if (!baseline.ok) return { ok: false, error: baseline.error };

  const target = baseline.tasks.find((t) => t.id === taskId);
  if (!target) return { ok: false, error: { type: 'unknown_task', taskId } };

  const revisedTasks = tasks.map((t) =>
    t.id === taskId ? { ...t, duration: t.duration + delayDays } : t
  );
  const revised = computeCPM(revisedTasks);
  if (!revised.ok) return { ok: false, error: revised.error };

  return {
    ok: true,
    taskId,
    delayDays,
    baselineSlack: target.slack,
    baselineFinish: baseline.projectFinish,
    revisedFinish: revised.projectFinish,
    delta: revised.projectFinish - baseline.projectFinish,
    absorbed: revised.projectFinish === baseline.projectFinish,
    baseline,
    revised,
  };
}
