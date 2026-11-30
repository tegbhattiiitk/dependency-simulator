import { parseCSV } from './lib/csv.js';
import { tasksFromCSVRows, computeCPM, simulateDelay } from './lib/cpm.js';

const SCENARIOS = {
  sample: { file: 'tasks.csv', label: 'Sample project (7 tasks)' },
  cyclic: { file: 'cyclic_tasks.csv', label: 'Circular dependency example (3 tasks)' },
};

let state = { tasks: [], scenario: 'sample' };

const el = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function loadScenario(key) {
  state.scenario = key;
  const { file, label } = SCENARIOS[key];
  const text = await fetch(`sample-data/${file}`).then((r) => r.text());
  state.tasks = tasksFromCSVRows(parseCSV(text).rows);

  el('sampleBtn').classList.toggle('active', key === 'sample');
  el('cyclicBtn').classList.toggle('active', key === 'cyclic');
  el('scenarioMeta').textContent = `${label} · loaded from sample-data/${file}`;

  populateDelayTaskOptions();
  renderResults();
  el('simResult').innerHTML = '';
}

function populateDelayTaskOptions() {
  const select = el('delayTask');
  select.innerHTML = '';
  state.tasks.forEach((t) => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `${t.id} — ${t.name}`;
    select.appendChild(opt);
  });
}

function barChart(tasks, finish) {
  if (finish === 0) return '<div class="empty-note">Nothing to chart.</div>';
  return tasks
    .map((t) => {
      const leftPct = (t.es / finish) * 100;
      const widthPct = Math.max((t.duration / finish) * 100, 0.6);
      return `<div class="bar-row">
        <div class="bar-label">${escapeHtml(t.id)}</div>
        <div class="bar-track">
          <div class="bar-fill ${t.critical ? 'critical' : ''}" style="left:${leftPct}%;width:${widthPct}%"></div>
        </div>
      </div>`;
    })
    .join('');
}

function renderResults() {
  const result = computeCPM(state.tasks);
  const container = el('results');

  if (!result.ok) {
    let message;
    if (result.error.type === 'circular') {
      message = `Circular dependency detected: ${result.error.cycle.map(escapeHtml).join(' → ')}. Dates cannot be calculated until the cycle is broken.`;
    } else {
      message = `Unknown predecessor: task "${escapeHtml(result.error.details[0].task)}" lists "${escapeHtml(result.error.details[0].missingPredecessor)}" as a predecessor, which does not exist in this file.`;
    }
    container.innerHTML = `<h2>Results</h2><div class="error-banner">⚠ ${message}</div>`;
    return;
  }

  const rows = result.tasks
    .map(
      (t) => `<tr class="${t.critical ? 'critical' : ''}">
        <td>${escapeHtml(t.id)}</td>
        <td>${escapeHtml(t.name)}</td>
        <td>${t.duration}</td>
        <td>${escapeHtml((t.predecessors || []).join(', ') || '—')}</td>
        <td>${t.es}</td>
        <td>${t.ef}</td>
        <td>${t.ls}</td>
        <td>${t.lf}</td>
        <td>${t.slack}</td>
        <td>${t.critical ? 'Yes' : ''}</td>
      </tr>`
    )
    .join('');

  container.innerHTML = `
    <h2>Results</h2>
    <div>
      <span class="pill"><b>${result.projectFinish}</b> day project finish</span>
      <span class="pill">Critical path: <b>${result.criticalPath.map(escapeHtml).join(' → ')}</b></span>
    </div>
    <table>
      <thead><tr><th>ID</th><th>Name</th><th>Duration</th><th>Predecessors</th><th>ES</th><th>EF</th><th>LS</th><th>LF</th><th>Slack</th><th>Critical</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="margin-top:14px">${barChart(result.tasks, result.projectFinish)}</div>
  `;
}

function runSimulation() {
  const taskId = el('delayTask').value;
  const delayDays = Number(el('delayDays').value) || 0;
  const sim = simulateDelay(state.tasks, taskId, delayDays);
  const box = el('simResult');

  if (!sim.ok) {
    box.innerHTML = `<div class="sim-result moved">Could not simulate: ${escapeHtml(sim.error.type)}.</div>`;
    return;
  }

  const task = state.tasks.find((t) => t.id === taskId);
  const cls = sim.absorbed ? 'unchanged' : 'moved';
  const verdict = sim.absorbed
    ? `Absorbed by slack — project finish stays at day ${sim.revisedFinish}.`
    : `Finish moves from day ${sim.baselineFinish} to day ${sim.revisedFinish} (+${sim.delta} day${sim.delta === 1 ? '' : 's'}).`;

  box.innerHTML = `<div class="sim-result ${cls}">
    <b>${escapeHtml(taskId)} — ${escapeHtml(task.name)}</b> delayed by ${delayDays} day${delayDays === 1 ? '' : 's'}.
    Baseline slack on this task: ${sim.baselineSlack} day${sim.baselineSlack === 1 ? '' : 's'}.<br/>
    ${verdict}
  </div>`;
}

el('sampleBtn').addEventListener('click', () => loadScenario('sample'));
el('cyclicBtn').addEventListener('click', () => loadScenario('cyclic'));
el('simulateBtn').addEventListener('click', runSimulation);

loadScenario('sample').catch((err) => {
  el('scenarioMeta').textContent = 'Failed to load: ' + err.message;
});
