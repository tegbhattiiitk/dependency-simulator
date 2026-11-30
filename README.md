# Dependency Simulator

A small local tool that reads a task list with durations and predecessors,
calculates the critical path and slack with the standard Critical Path
Method, and lets you simulate delaying one task to see whether the project
finish date actually moves — or whether slack absorbs it.

## Stack

Plain HTML/CSS/JS in the browser, served by a dependency-free Node `http`
server. No build step, no framework. The CPM logic (`lib/cpm.js`) is a pure
ES module imported unmodified by both the browser UI and the Node test suite.

## Run it

```
node server.js
```

Opens `http://localhost:5051` (auto-launches your browser on macOS). Use
`PORT=xxxx node server.js` for a different port.

The app loads a fictional 7-task sample project by default. A second button
swaps in a 3-task circular-dependency example to show how the tool reacts to
bad input instead of producing wrong dates.

## How it works

- **Forward pass** — earliest start/finish (ES/EF) for every task from its
  predecessors' finish times.
- **Backward pass** — latest start/finish (LS/LF) working back from the
  project finish date.
- **Slack** = LS − ES. Tasks with zero slack form the **critical path**.
- **Circular dependencies** are detected before any dates are calculated
  (depth-first search for a back-edge); the app reports the exact cycle
  instead of guessing or crashing. An unknown predecessor ID is reported the
  same way.
- **Simulate a Delay** adds N days to one task's duration, recomputes the
  whole schedule, and compares the revised project finish to the baseline —
  showing whether the task's slack absorbed the delay or the finish date
  moved, and by how much.

## Worked example (synthetic)

Sample project: two parallel branches — "Finalize requirements" (5 days) and
"Prepare training materials" (3 days) — join at a milestone, then feed two
more branches ("Build reporting module" / "Build integration module") into
testing and go-live.

- Project finish: **day 15**
- Critical path: **A → M → D → E → F** (Finalize requirements → milestone →
  Build integration module → System testing → Go-live)
- "Prepare training materials" (B) has **2 days of slack**.

Delay simulation, run through the actual app:

- Delay B (the shorter, 3-day branch) by 1 day → **absorbed**, finish stays
  at day 15. This matches the brief's acceptance check.
- Delay B by 3 days (1 day more than its slack) → finish moves to **day 16**
  (+1 day), not +3 — only the excess over slack shows up.
- Delay A (on the critical path) by 1 day → finish moves to **day 16**
  (+1 day), with zero slack to absorb it.

These are synthetic demo numbers, not a real project.

## Tests

```
node --test
```

8/8 passing:

- CSV parsing and predecessor-list splitting.
- The full CPM schedule matches the hand-computed ES/EF/LS/LF/slack for every
  task in the sample project.
- Every input task appears exactly once in the output.
- Acceptance check: a 1-day slip on the 3-day branch (2 days of slack) leaves
  the finish unchanged.
- A delay on the critical path moves the finish by the full delay.
- A delay bigger than available slack only moves the finish by the excess.
- Acceptance check: the 3-task circular-dependency fixture is detected and
  reported, not silently computed.
- An unknown predecessor ID is reported instead of crashing.

## Scope and limits

One CSV-shaped task list, one duration unit (days), and one calendar (no
weekends/holidays). The critical-path list is shown in schedule order, which
is accurate for a single chain like the sample project; a plan with multiple
parallel critical chains would need a proper path-separation view, which this
version doesn't attempt. Delay simulation changes one task's duration at a
time — it doesn't support delaying several tasks in one run or shifting a
start date independently of duration. There's no file upload; the app loads
the two bundled scenarios. A human still decides what to do about a delay —
the tool only shows which delay matters and where the schedule has room to
absorb one.

## Project structure

```
index.html, app.js      UI: scenario picker, CPM table, bar chart, delay simulator
lib/csv.js               CSV parser
lib/cpm.js                forward/backward pass, slack, cycle detection, delay simulation
sample-data/*.csv         the two fictional sample scenarios
server.js                 zero-dependency static file server
test/cpm.test.js          node:test suite
```

## 60-second interview walkthrough

1. **Open it** — `node server.js`. A 7-task fictional project is already
   loaded: two parallel branches joining at a milestone, then two more
   branches feeding into testing and go-live.
2. **Read the schedule** — the table shows every task's earliest/latest
   start and finish and its slack; the critical path (A → M → D → E → F) is
   highlighted and the 15-day finish is called out.
3. **Show where delay is safe** — pick "Prepare training materials" (the
   shorter branch, 2 days of slack), delay it 1 day, click Simulate. The
   finish date doesn't move — the schedule absorbs it.
4. **Show where delay is not safe** — pick "Finalize requirements" (on the
   critical path, 0 slack), delay it 1 day. The finish date moves by exactly
   1 day.
5. **Show the guardrail** — switch to the circular-dependency example. The
   app refuses to compute dates and names the exact cycle, instead of
   returning a schedule that looks fine but is wrong.

The pitch: a stakeholder rarely needs every date to move — they need to know
*which* delay actually threatens the finish date and which one the plan can
quietly absorb, and that the tool won't paper over bad input like a circular
dependency.
