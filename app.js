import { CURRICULUM, LEVELS } from './data/curriculum.js';
import { ALL_TOPICS } from './data/topics/index.js';

const TOPICS = ALL_TOPICS;

const STORAGE_KEY = 'sd_mastery_state_v1';

const STE100_PASSES = [
  { id: 'pass1', label: 'Pass 1', subtitle: 'Layman + Intern', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
  { id: 'pass2', label: 'Pass 2', subtitle: 'Junior + Senior', color: '#818cf8', bg: 'rgba(129, 140, 248, 0.12)' },
  { id: 'pass3', label: 'Pass 3', subtitle: 'Interview Application', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },
  { id: 'pass4', label: 'Pass 4', subtitle: 'Staff Polish', color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.12)' }
];

function loadState() {
  const defaults = {
    theme: 'dark',
    topicId: 'caching',
    activeTab: 'levels',
    activeLevel: 'layman',
    activeStePass: 'pass1',
    steReadAll: false,
    readingMode: 'single', // 'single' | 'all'
    simPatternId: 'cache-aside',
    completed: {}, // e.g. { 'caching:level:layman': true, 'caching:drill:drill-1': true }
    anki: {}, // e.g. { 'caching:anki-1': { reps, intervalDays, dueAt } }
    ankiFilter: 'due', // 'due' | 'all'
    passFilter: 'all', // 'all' | 'pass1' | 'pass2' | 'pass4'
    ankiCardIndex: 0,
    ankiFlipped: false,
    quizAnswers: {} // e.g. { 'caching:q1': 1 }
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...defaults, ...JSON.parse(raw) };
  } catch {
    // ignore storage errors
  }
  return defaults;
}

let state = loadState();

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = state.theme === 'dark' ? '☀' : '☾';
}

function updateProgressUI() {
  const topicList = Object.values(TOPICS);
  let totalCheckpoints = 0;
  let doneCount = 0;
  let totalAnkiDue = 0;

  for (const topic of topicList) {
    for (const lvl of LEVELS) {
      totalCheckpoints++;
      if (state.completed[`${topic.id}:level:${lvl.id}`]) doneCount++;
    }
    for (const drill of topic.drills || []) {
      totalCheckpoints++;
      if (state.completed[`${topic.id}:drill:${drill.id}`]) doneCount++;
    }
    for (const card of topic.ankiDeck || []) {
      if (isCardDue(topic.id, card.id)) totalAnkiDue++;
    }
  }

  const pct = totalCheckpoints > 0 ? Math.round((doneCount / totalCheckpoints) * 100) : 0;
  const textEl = document.getElementById('overallProgressText');
  const fillEl = document.getElementById('overallProgressFill');
  const metaEl = document.getElementById('overallProgressMeta');

  if (textEl) textEl.textContent = `${pct}%`;
  if (fillEl) fillEl.style.width = `${pct}%`;
  if (metaEl) {
    metaEl.textContent = `${doneCount}/${totalCheckpoints} checkpoints · ${totalAnkiDue} Anki cards due`;
  }
}

let searchQuery = '';

function renderSidebar() {
  const nav = document.getElementById('curriculumNav');
  if (!nav) return;

  const q = searchQuery.trim().toLowerCase();

  const html = CURRICULUM.map((group) => {
    const filteredTopics = q
      ? group.topics.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.summary.toLowerCase().includes(q) ||
            group.category.toLowerCase().includes(q)
        )
      : group.topics;

    if (filteredTopics.length === 0) return '';

    return `
      <div class="nav-group">
        <div class="nav-group-title">${escapeHtml(group.category)} (${filteredTopics.length})</div>
        <div class="nav-group-source">${escapeHtml(group.source)}</div>
        ${filteredTopics
          .map((t) => {
            const isActive = t.id === state.topicId;
            const isReady = Boolean(TOPICS[t.id]);
            const masteredLevels = LEVELS.filter(
              (l) => state.completed[`${t.id}:level:${l.id}`]
            ).length;
            const badgeText =
              masteredLevels === LEVELS.length
                ? '✓ Done'
                : masteredLevels > 0
                  ? `${masteredLevels}/5`
                  : '';
            return `
              <button
                class="nav-item ${isActive ? 'active' : ''} ${isReady ? '' : 'planned'}"
                data-topic-id="${escapeHtml(t.id)}"
              >
                <span>${escapeHtml(t.title)}</span>
                ${
                  badgeText
                    ? `<span class="badge badge-ready">${escapeHtml(badgeText)}</span>`
                    : ''
                }
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  })
    .filter(Boolean)
    .join('');

  nav.innerHTML =
    html ||
    `<div style="padding: 16px 10px; font-size: 12.5px; color: var(--text-muted); text-align: center;">No topics match "${escapeHtml(searchQuery)}".</div>`;

  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.topicId = btn.dataset.topicId;
      state.ankiCardIndex = 0;
      state.ankiFlipped = false;
      saveState();
      renderAll();
      document.getElementById('sidebar')?.classList.remove('open');
    });
  });
}

function findTopicMeta(topicId) {
  for (const group of CURRICULUM) {
    for (const t of group.topics) {
      if (t.id === topicId) return { ...t, category: group.category, source: group.source };
    }
  }
  return null;
}

function renderBreadcrumbs() {
  const bc = document.getElementById('breadcrumbs');
  if (!bc) return;
  const meta = findTopicMeta(state.topicId);
  if (!meta) return;
  bc.innerHTML = `${escapeHtml(meta.category)} &nbsp;/&nbsp; <strong>${escapeHtml(meta.title)}</strong>`;
}

function renderReadingModeButtons() {
  const singleBtn = document.getElementById('modeSingleBtn');
  const allBtn = document.getElementById('modeAllBtn');
  if (singleBtn && allBtn) {
    singleBtn.classList.toggle('active', state.readingMode === 'single');
    allBtn.classList.toggle('active', state.readingMode === 'all');
  }
}

function renderLevelCard(topic, levelMeta) {
  const data = topic.levels[levelMeta.id];
  const key = `${topic.id}:level:${levelMeta.id}`;
  const isDone = Boolean(state.completed[key]);

  return `
    <article
      class="level-card"
      style="--level-color: ${levelMeta.color}; --level-bg: ${levelMeta.bg};"
    >
      <div class="level-card-header">
        <div>
          <div class="level-badge">${escapeHtml(levelMeta.shortLabel)}</div>
          <h2>${escapeHtml(data.headline)}</h2>
        </div>
        <button class="check-btn ${isDone ? 'done' : ''}" data-toggle-complete="${escapeHtml(key)}">
          ${isDone ? '✓ Mastered' : '○ Mark Mastered'}
        </button>
      </div>

      <div class="analogy-box">
        <strong>Mental Model:</strong> ${escapeHtml(data.analogy)}
      </div>

      ${data.sections
        .map(
          (sec) => `
            <div class="section-block">
              <h3>${escapeHtml(sec.title)}</h3>
              ${sec.body ? `<p>${escapeHtml(sec.body)}</p>` : ''}
              ${
                sec.bullets
                  ? `<ul class="bullet-list">${sec.bullets
                      .map((b) => `<li>${escapeHtml(b)}</li>`)
                      .join('')}</ul>`
                  : ''
              }
            </div>
          `
        )
        .join('')}

      ${data.code ? `<div class="code-block">${escapeHtml(data.code)}</div>` : ''}

      ${
        data.callout
          ? `
            <div class="callout callout-${escapeHtml(data.callout.type)}">
              <div class="callout-title">${escapeHtml(data.callout.title)}</div>
              <div>${escapeHtml(data.callout.text)}</div>
            </div>
          `
          : ''
      }
    </article>
  `;
}

function renderLevelsTab(topic) {
  const levelsToRender =
    state.readingMode === 'all'
      ? LEVELS
      : LEVELS.filter((l) => l.id === state.activeLevel);

  const levelBarHtml =
    state.readingMode === 'single'
      ? `
        <div class="level-bar" role="tablist" aria-label="Skill Levels">
          ${LEVELS.map((lvl) => {
            const isActive = lvl.id === state.activeLevel;
            const isDone = Boolean(state.completed[`${topic.id}:level:${lvl.id}`]);
            return `
              <button
                class="level-pill ${isActive ? 'active' : ''}"
                style="--level-color: ${lvl.color}; --level-bg: ${lvl.bg};"
                data-select-level="${lvl.id}"
              >
                <div class="level-pill-top">
                  <span>${escapeHtml(lvl.label)} ${isDone ? '✓' : ''}</span>
                  <span class="level-dot"></span>
                </div>
                <div class="level-pill-sub">${escapeHtml(lvl.tagline)}</div>
              </button>
            `;
          }).join('')}
        </div>
      `
      : `
        <div class="callout callout-tip" style="margin-bottom: 18px;">
          <div class="callout-title">All-Levels Reading Mode</div>
          <div>Reading continuously from <strong>Layman → Intern → Junior → Senior → Staff</strong>. Switch back to <strong>Single Level</strong> in the top-right bar anytime to focus on one depth.</div>
        </div>
      `;

  const latencyWidget =
    Array.isArray(topic.latencyScale) && topic.latencyScale.length > 0
      ? `
    <section class="widget-card">
      <div class="widget-header">
        <div class="widget-title">Why Caching Works: Order-of-Magnitude Latency Scale</div>
        <span class="pill pill-neutral">System Design Primer · Latency Numbers</span>
      </div>
      ${topic.latencyScale
        .map(
          (row) => `
            <div class="latency-row">
              <span>${escapeHtml(row.label)}</span>
              <div class="latency-bar-track">
                <div class="latency-bar-fill" style="width: ${row.width}%; background: ${row.color};"></div>
              </div>
              <strong style="text-align:right; font-family: var(--font-mono); font-size: 12px;">${escapeHtml(row.time)}</strong>
            </div>
          `
        )
        .join('')}
    </section>
  `
      : '';

  return `
    ${levelBarHtml}
    ${levelsToRender.map((lvl) => renderLevelCard(topic, lvl)).join('')}
    ${latencyWidget}
  `;
}

function renderPatternTab(topic) {
  const dp = topic.designPattern;
  const sim =
    topic.simulatorPatterns.find((p) => p.id === state.simPatternId) ||
    topic.simulatorPatterns[0];

  return `
    <div class="pattern-grid">
      <section class="pattern-card">
        <div class="pattern-tag">English Technical Design Pattern Specification</div>
        <h3>${escapeHtml(dp.patternName)}</h3>
        <p style="color: var(--text-muted); margin-top: 0;">${escapeHtml(dp.category)}</p>

        <div class="section-block">
          <h3>1. Context</h3>
          <p>${escapeHtml(dp.context)}</p>
        </div>

        <div class="section-block">
          <h3>2. Problem</h3>
          <p>${escapeHtml(dp.problem)}</p>
        </div>

        <div class="section-block">
          <h3>3. Forces (Competing Constraints)</h3>
          <ul class="bullet-list">
            ${dp.forces.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
          </ul>
        </div>

        <div class="section-block">
          <h3>4. Solution Architecture</h3>
          <p>${escapeHtml(dp.solution)}</p>
        </div>
      </section>

      <section class="widget-card" style="margin: 0;">
        <div class="widget-header">
          <div class="widget-title">Interactive Caching Strategy Simulator</div>
          <span class="pill">Pick a strategy to trace the request path</span>
        </div>

        <div class="sim-controls">
          ${topic.simulatorPatterns
            .map(
              (p) => `
                <button class="sim-btn ${p.id === sim.id ? 'active' : ''}" data-sim-pattern="${escapeHtml(p.id)}">
                  ${escapeHtml(p.name)}
                </button>
              `
            )
            .join('')}
        </div>

        <div style="font-size: 13px; color: var(--text-muted); margin-bottom: 10px;">
          <strong>Best For:</strong> ${escapeHtml(sim.bestFor)}
        </div>

        <div class="sim-diagram">
          <div class="sim-node highlight">
            <div class="sim-node-label">Tier 1</div>
            <div class="sim-node-title">App Service</div>
            <div class="sim-node-state">${escapeHtml(sim.nodes.app)}</div>
          </div>
          <div class="sim-node highlight">
            <div class="sim-node-label">Tier 2</div>
            <div class="sim-node-title">Distributed Cache</div>
            <div class="sim-node-state">${escapeHtml(sim.nodes.cache)}</div>
          </div>
          <div class="sim-node highlight">
            <div class="sim-node-label">Tier 3</div>
            <div class="sim-node-title">Primary DB</div>
            <div class="sim-node-state">${escapeHtml(sim.nodes.db)}</div>
          </div>
        </div>

        <div class="sim-steps">
          ${sim.steps
            .map(
              (step, idx) => `
                <div class="sim-step">
                  <div class="sim-step-num">${idx + 1}</div>
                  <div>${escapeHtml(step)}</div>
                </div>
              `
            )
            .join('')}
        </div>

        <div class="callout callout-ddia" style="margin-bottom: 0;">
          <div class="callout-title">Key Tradeoff</div>
          <div>${escapeHtml(sim.tradeoff)}</div>
        </div>
      </section>

      <section class="pattern-card">
        <div class="pattern-tag">5. Consequences</div>
        <div class="section-block">
          <h3>Benefits</h3>
          <ul class="bullet-list">
            ${dp.consequences.benefits.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
          </ul>
        </div>
        <div class="section-block">
          <h3>Liabilities & Costs</h3>
          <ul class="bullet-list">
            ${dp.consequences.liabilities.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
          </ul>
        </div>
      </section>

      <section class="pattern-card">
        <div class="pattern-tag">6. Anti-Patterns & Real-World Production Systems</div>
        <div class="section-block">
          <h3>Common Anti-Patterns to Avoid</h3>
          <ul class="bullet-list">
            ${dp.antiPatterns
              .map((a) => `<li><strong>${escapeHtml(a.name)}:</strong> ${escapeHtml(a.desc)}</li>`)
              .join('')}
          </ul>
        </div>
        <div class="section-block">
          <h3>Known Uses in Industry</h3>
          <ul class="bullet-list">
            ${dp.realWorldExamples.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
          </ul>
        </div>
      </section>
    </div>
  `;
}

function renderTradeoffsTab(topic) {
  return `
    <section class="pattern-card" style="margin-bottom: 18px;">
      <div class="pattern-tag">Decision Matrix</div>
      <h3>Caching Strategy Tradeoff Comparison</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Strategy</th>
              <th>Read Latency</th>
              <th>Write Latency</th>
              <th>Consistency</th>
              <th>Durability</th>
              <th>Best Use Case</th>
            </tr>
          </thead>
          <tbody>
            ${topic.tradeoffMatrix
              .map(
                (row) => `
                  <tr>
                    <td><strong>${escapeHtml(row.strategy)}</strong></td>
                    <td>${escapeHtml(row.readLatency)}</td>
                    <td>${escapeHtml(row.writeLatency)}</td>
                    <td>${escapeHtml(row.consistency)}</td>
                    <td>${escapeHtml(row.durability)}</td>
                    <td>${escapeHtml(row.bestUseCase)}</td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="pattern-card" style="margin-bottom: 18px;">
      <div class="pattern-tag">Back-of-the-Envelope Math</div>
      <h3>${escapeHtml(topic.capacityMath.scenario)}</h3>
      <ul class="bullet-list">
        ${topic.capacityMath.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
      </ul>
    </section>

    <section class="pattern-card" style="margin-bottom: 18px;">
      <div class="pattern-tag">How to Sound Strong in Interviews</div>
      <h3>What to Say Out Loud (By Level Bar)</h3>
      ${topic.interviewPlaybook.scripts
        .map(
          (s) => `
            <div class="analogy-box">
              <strong>${escapeHtml(s.level)} — "${escapeHtml(s.prompt)}"</strong>
              <p style="margin: 6px 0 0;">${escapeHtml(s.answer)}</p>
            </div>
          `
        )
        .join('')}
    </section>

    <section class="pattern-card">
      <div class="pattern-tag">Interviewer Follow-Up Traps</div>
      <h3>Tricky Questions & Crisp Answers</h3>
      ${topic.interviewPlaybook.traps
        .map(
          (t) => `
            <div class="callout callout-warn">
              <div class="callout-title">${escapeHtml(t.question)}</div>
              <div>${escapeHtml(t.answer)}</div>
            </div>
          `
        )
        .join('')}
    </section>
  `;
}

function renderDrillsTab(topic) {
  return `
    <section style="margin-bottom: 24px;">
      <h2 style="margin: 0 0 6px; font-size: 20px;">Curated GitHub Repos & Hands-On Practice</h2>
      <p style="margin: 0 0 14px; color: var(--text-muted); font-size: 14px;">
        Pair reading with building. These open-source GitHub repositories are the highest-signal drills for mastering caching and system design.
      </p>
      <div class="repo-grid">
        ${topic.githubRepos
          .map(
            (repo) => `
              <a class="repo-card" href="${escapeHtml(repo.url)}" target="_blank" rel="noopener noreferrer">
                <div>
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
                    <span class="pill">${escapeHtml(repo.tag)}</span>
                    <span style="font-size:12px; color:var(--text-dim);">GitHub ↗</span>
                  </div>
                  <div class="repo-name">${escapeHtml(repo.name)}</div>
                  <p class="repo-desc">${escapeHtml(repo.description)}</p>
                </div>
              </a>
            `
          )
          .join('')}
      </div>
    </section>

    <section>
      <h2 style="margin: 0 0 6px; font-size: 20px;">Interactive Whiteboard & Coding Drills</h2>
      <p style="margin: 0 0 14px; color: var(--text-muted); font-size: 14px;">
        Try talking through or sketching each drill for 5 minutes before revealing the reference architecture.
      </p>
      ${topic.drills
        .map((drill) => {
          const key = `${topic.id}:drill:${drill.id}`;
          const isDone = Boolean(state.completed[key]);
          return `
            <article class="drill-card">
              <div class="drill-header">
                <div>
                  <span class="pill pill-neutral" style="margin-bottom:6px;">${escapeHtml(drill.difficulty)}</span>
                  <h3 class="drill-title">${escapeHtml(drill.title)}</h3>
                </div>
                <button class="check-btn ${isDone ? 'done' : ''}" data-toggle-complete="${escapeHtml(key)}">
                  ${isDone ? '✓ Completed' : '○ Mark Done'}
                </button>
              </div>
              <p style="margin: 0 0 10px; font-size: 14.5px;">${escapeHtml(drill.prompt)}</p>
              <div style="font-size: 13px; color: var(--text-muted);">
                <strong>Hints:</strong> ${drill.hints.map((h) => escapeHtml(h)).join(' · ')}
              </div>
              <div class="drill-actions">
                <button class="btn-secondary" data-toggle-solution="${escapeHtml(drill.id)}">
                  Show Reference Solution
                </button>
              </div>
              <div class="drill-solution" id="solution-${escapeHtml(drill.id)}">
                <div class="callout callout-tip" style="margin: 0;">
                  <div class="callout-title">Reference Engineering Answer</div>
                  <div style="white-space: pre-line;">${escapeHtml(drill.solution)}</div>
                </div>
              </div>
            </article>
          `;
        })
        .join('')}
    </section>
  `;
}

function getCardProgress(topicId, cardId) {
  return state.anki[`${topicId}:${cardId}`] || { reps: 0, intervalDays: 0, dueAt: 0 };
}

function isCardDue(topicId, cardId) {
  const prog = getCardProgress(topicId, cardId);
  return prog.dueAt <= Date.now();
}

function rateAnkiCard(topicId, cardId, rating) {
  const key = `${topicId}:${cardId}`;
  const prev = getCardProgress(topicId, cardId);
  const DAY_MS = 24 * 60 * 60 * 1000;
  let intervalDays = 0;
  let reps = prev.reps;

  if (rating === 'again') {
    reps = 0;
    intervalDays = 0;
  } else if (rating === 'hard') {
    reps = Math.max(1, prev.reps + 1);
    intervalDays = prev.intervalDays > 0 ? Math.max(1, Math.round(prev.intervalDays * 1.2)) : 1;
  } else if (rating === 'good') {
    reps = prev.reps + 1;
    intervalDays = prev.intervalDays > 0 ? Math.round(prev.intervalDays * 2) : 3;
  } else if (rating === 'easy') {
    reps = prev.reps + 1;
    intervalDays = prev.intervalDays > 0 ? Math.round(prev.intervalDays * 2.6) : 7;
  }

  state.anki[key] = {
    reps,
    intervalDays,
    dueAt: intervalDays === 0 ? 0 : Date.now() + intervalDays * DAY_MS
  };
  state.ankiFlipped = false;
  saveState();
}

function matchesPassFilter(levelStr = '') {
  if (state.passFilter === 'all') return true;
  const lvl = String(levelStr).toLowerCase();
  if (state.passFilter === 'pass1') return lvl === 'layman' || lvl === 'intern';
  if (state.passFilter === 'pass2') return lvl === 'junior' || lvl === 'senior';
  if (state.passFilter === 'pass4') return lvl === 'staff';
  return true;
}

function renderQuizAnkiTab(topic) {
  const fullDeck = topic.ankiDeck || [];
  const fullQuiz = topic.quiz || [];
  const deck = fullDeck.filter((c) => matchesPassFilter(c.level));
  const quiz = fullQuiz.filter((q) => matchesPassFilter(q.level));
  const now = Date.now();

  const dueCards = deck.filter((c) => isCardDue(topic.id, c.id));
  const masteredCards = deck.filter((c) => getCardProgress(topic.id, c.id).intervalDays >= 3);
  const activeCards = state.ankiFilter === 'due' ? dueCards : deck;

  if (state.ankiCardIndex >= activeCards.length) {
    state.ankiCardIndex = 0;
  }
  const currentCard = activeCards[state.ankiCardIndex];
  const currentProg = currentCard ? getCardProgress(topic.id, currentCard.id) : null;

  const answeredCount = quiz.filter((q) => state.quizAnswers[`${topic.id}:${q.id}`] !== undefined).length;
  const correctCount = quiz.filter(
    (q) => state.quizAnswers[`${topic.id}:${q.id}`] === q.correctIndex
  ).length;

  const passFilterBarHtml = `
    <div class="anki-toolbar" style="margin-bottom: 18px; padding: 12px 14px; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius);">
      <div style="font-size: 12.5px; font-weight: 700; color: var(--text-muted);">Filter by Study Pass:</div>
      <div class="sim-controls" style="margin-bottom: 0;">
        <button class="sim-btn ${state.passFilter === 'all' ? 'active' : ''}" data-pass-filter="all">All Levels</button>
        <button class="sim-btn ${state.passFilter === 'pass1' ? 'active' : ''}" data-pass-filter="pass1">Pass 1 (Layman/Intern)</button>
        <button class="sim-btn ${state.passFilter === 'pass2' ? 'active' : ''}" data-pass-filter="pass2">Pass 2 (Junior/Senior)</button>
        <button class="sim-btn ${state.passFilter === 'pass4' ? 'active' : ''}" data-pass-filter="pass4">Pass 4 (Staff)</button>
      </div>
    </div>
  `;

  const ankiSectionHtml = `
    <section class="pattern-card" style="margin-bottom: 22px;">
      <div class="widget-header" style="margin-bottom: 12px;">
        <div>
          <div class="pattern-tag">Spaced Repetition · Must-Remember Concepts</div>
          <h3 style="margin: 0;">Anki Flashcard Deck</h3>
        </div>
        <div class="anki-stats">
          <span class="pill" style="background: rgba(245, 158, 11, 0.14); color: #f59e0b; border-color: rgba(245, 158, 11, 0.35);">
            Due Now: ${dueCards.length}
          </span>
          <span class="pill" style="background: rgba(16, 185, 129, 0.14); color: #34d399; border-color: rgba(16, 185, 129, 0.35);">
            Memorized: ${masteredCards.length}/${deck.length}
          </span>
        </div>
      </div>

      <div class="anki-toolbar">
        <div class="sim-controls" style="margin-bottom: 0;">
          <button class="sim-btn ${state.ankiFilter === 'due' ? 'active' : ''}" data-anki-filter="due">
            Due Queue (${dueCards.length})
          </button>
          <button class="sim-btn ${state.ankiFilter === 'all' ? 'active' : ''}" data-anki-filter="all">
            All Cards (${deck.length})
          </button>
        </div>
        <button class="btn-secondary" data-anki-reset="true">Reset Deck Progress</button>
      </div>

      ${
        currentCard
          ? `
            <div class="flashcard ${state.ankiFlipped ? 'flipped' : ''}" data-anki-flip="true" role="button" tabindex="0">
              <div class="flashcard-meta">
                <span class="pill pill-neutral">${escapeHtml(currentCard.tag)}</span>
                <span class="pill">${escapeHtml(currentCard.level)} Level</span>
                <span class="flashcard-counter">Card ${state.ankiCardIndex + 1} of ${activeCards.length}</span>
              </div>

              <div class="flashcard-body">
                ${
                  state.ankiFlipped
                    ? `
                      <div class="flashcard-side-label">Answer (Must Remember)</div>
                      <div class="flashcard-answer">${escapeHtml(currentCard.back)}</div>
                    `
                    : `
                      <div class="flashcard-side-label">Question — Think before flipping</div>
                      <div class="flashcard-question">${escapeHtml(currentCard.front)}</div>
                      <div class="flashcard-hint">Click card to reveal answer</div>
                    `
                }
              </div>

              ${
                currentProg && currentProg.dueAt > now
                  ? `<div class="flashcard-due-note">Next scheduled review in ${currentProg.intervalDays} day(s)</div>`
                  : ''
              }
            </div>

            ${
              state.ankiFlipped
                ? `
                  <div class="anki-rating-bar">
                    <button class="rate-btn rate-again" data-anki-rate="again" data-card-id="${escapeHtml(currentCard.id)}">
                      <strong>Again</strong>
                      <span>Re-queue now</span>
                    </button>
                    <button class="rate-btn rate-hard" data-anki-rate="hard" data-card-id="${escapeHtml(currentCard.id)}">
                      <strong>Hard</strong>
                      <span>1 day</span>
                    </button>
                    <button class="rate-btn rate-good" data-anki-rate="good" data-card-id="${escapeHtml(currentCard.id)}">
                      <strong>Good</strong>
                      <span>${currentProg.intervalDays > 0 ? Math.round(currentProg.intervalDays * 2) : 3} days</span>
                    </button>
                    <button class="rate-btn rate-easy" data-anki-rate="easy" data-card-id="${escapeHtml(currentCard.id)}">
                      <strong>Easy</strong>
                      <span>${currentProg.intervalDays > 0 ? Math.round(currentProg.intervalDays * 2.6) : 7} days</span>
                    </button>
                  </div>
                `
                : `
                  <div class="anki-nav-bar">
                    <button class="btn-secondary" data-anki-step="-1">← Prev</button>
                    <button class="btn-primary" data-anki-flip="true">Reveal Answer</button>
                    <button class="btn-secondary" data-anki-step="1">Next →</button>
                  </div>
                `
            }
          `
          : `
            <div class="anki-empty">
              <h4>All caught up! 🎉</h4>
              <p>You have reviewed every due card in this topic. Switch to <strong>All Cards</strong> to cram anytime, or come back when cards are due again.</p>
              <button class="btn-secondary" data-anki-filter="all">Browse All ${deck.length} Cards</button>
            </div>
          `
      }
    </section>
  `;

  const quizSectionHtml = `
    <section class="pattern-card">
      <div class="widget-header" style="margin-bottom: 14px;">
        <div>
          <div class="pattern-tag">Active Recall · Interview Scenarios</div>
          <h3 style="margin: 0;">Scenario Quiz</h3>
        </div>
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="pill">Score: ${correctCount} / ${quiz.length} (${answeredCount} answered)</span>
          <button class="btn-secondary" data-quiz-reset="true">Reset Quiz</button>
        </div>
      </div>

      <div class="quiz-list">
        ${quiz
          .map((q, idx) => {
            const key = `${topic.id}:${q.id}`;
            const chosen = state.quizAnswers[key];
            const isAnswered = chosen !== undefined;
            return `
              <article class="quiz-card">
                <div class="quiz-q-header">
                  <span class="pill pill-neutral">Q${idx + 1} · ${escapeHtml(q.level)}</span>
                </div>
                <div class="quiz-question">${escapeHtml(q.question)}</div>
                <div class="quiz-options">
                  ${q.options
                    .map((opt, optIdx) => {
                      let cls = 'quiz-option';
                      if (isAnswered) {
                        if (optIdx === q.correctIndex) cls += ' correct';
                        else if (optIdx === chosen) cls += ' wrong';
                      }
                      return `
                        <button
                          class="${cls}"
                          data-quiz-q="${escapeHtml(q.id)}"
                          data-quiz-opt="${optIdx}"
                          ${isAnswered ? 'disabled' : ''}
                        >
                          <span class="quiz-opt-letter">${String.fromCharCode(65 + optIdx)}</span>
                          <span>${escapeHtml(opt)}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
                ${
                  isAnswered
                    ? `
                      <div class="callout ${chosen === q.correctIndex ? 'callout-tip' : 'callout-warn'}" style="margin: 12px 0 0;">
                        <div class="callout-title">${chosen === q.correctIndex ? '✓ Correct' : '✕ Not quite — here is why'}</div>
                        <div>${escapeHtml(q.explanation)}</div>
                      </div>
                    `
                    : ''
                }
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;

  return `${passFilterBarHtml}${ankiSectionHtml}${quizSectionHtml}`;
}

function renderSte100Tab(topic) {
  const ste = topic.ste100;
  if (!ste) {
    return `
      <div class="planned-card">
        <span class="pill" style="margin-bottom: 12px;">ASD-STE100 · On-Demand</span>
        <h2>No ASD-STE100 Version Yet for ${escapeHtml(topic.title)}</h2>
        <p>
          ASD-STE100 (Simplified Technical English) versions are generated on demand with 4 distinct passes (Pass 1: Layman+Intern, Pass 2: Junior+Senior, Pass 3: Interview Application, Pass 4: Staff Polish).
        </p>
        <p style="font-size: 13px; color: var(--accent-text); font-family: var(--font-mono);">
          Ask Antigravity: "Create an ASD-STE100 version of ${escapeHtml(topic.title)}"
        </p>
      </div>
    `;
  }

  const passesToRender = state.steReadAll
    ? STE100_PASSES
    : STE100_PASSES.filter((p) => p.id === state.activeStePass);

  const termsHtml =
    Array.isArray(ste.definedTerms) && ste.definedTerms.length > 0
      ? `
        <section class="pattern-card" style="margin-bottom: 18px;">
          <div class="pattern-tag">ASD-STE100 Technical Names (Defined Vocabulary)</div>
          <div class="ste-terms-grid">
            ${ste.definedTerms
              .map(
                (t) => `
                  <div class="ste-term-item">
                    <strong>${escapeHtml(t.term)}</strong>
                    <span>${escapeHtml(t.definition)}</span>
                  </div>
                `
              )
              .join('')}
          </div>
        </section>
      `
      : '';

  const controlsHtml = `
    <div class="ste-controls-row">
      <div class="ste-pass-bar" role="tablist" aria-label="ASD-STE100 Study Passes">
        ${STE100_PASSES.map((p) => {
          const isActive = !state.steReadAll && p.id === state.activeStePass;
          return `
            <button
              class="level-pill ${isActive ? 'active' : ''}"
              style="--level-color: ${p.color}; --level-bg: ${p.bg};"
              data-select-ste-pass="${p.id}"
            >
              <div class="level-pill-top">
                <span>${escapeHtml(p.label)}</span>
                <span class="level-dot"></span>
              </div>
              <div class="level-pill-sub">${escapeHtml(p.subtitle)}</div>
            </button>
          `;
        }).join('')}
      </div>
      <button class="btn-secondary" data-toggle-ste-all="true">
        ${state.steReadAll ? 'Single Pass View' : 'Read All 4 Passes'}
      </button>
    </div>
  `;

  const cardsHtml = passesToRender
    .map((p) => {
      const data = ste[p.id];
      if (!data) return '';
      return `
        <article
          class="level-card"
          style="--level-color: ${p.color}; --level-bg: ${p.bg};"
        >
          <div class="level-card-header">
            <div>
              <div class="level-badge">${escapeHtml(p.label)} · ${escapeHtml(p.subtitle)} · STE-100</div>
              <h2>${escapeHtml(data.title)}</h2>
            </div>
          </div>

          <div class="analogy-box">
            <strong>Summary:</strong> ${escapeHtml(data.summary)}
          </div>

          ${(data.sections || [])
            .map(
              (sec) => `
                <div class="section-block">
                  <h3>${escapeHtml(sec.heading)}</h3>
                  ${sec.text ? `<p>${escapeHtml(sec.text)}</p>` : ''}
                  ${
                    sec.steps
                      ? `<ol class="bullet-list">${sec.steps
                          .map((s) => `<li>${escapeHtml(s)}</li>`)
                          .join('')}</ol>`
                      : ''
                  }
                  ${
                    sec.rules
                      ? `<ul class="bullet-list">${sec.rules
                          .map((r) => `<li>${escapeHtml(r)}</li>`)
                          .join('')}</ul>`
                      : ''
                  }
                </div>
              `
            )
            .join('')}
        </article>
      `;
    })
    .join('');

  return `
    <div class="callout callout-tip" style="margin-bottom: 16px;">
      <div class="callout-title">ASD-STE100 Mode (Simplified Technical English)</div>
      <div>Short sentences. Active voice. One idea per sentence. One meaning per word.</div>
    </div>
    ${termsHtml}
    ${controlsHtml}
    ${cardsHtml}
  `;
}

function renderTopicContent() {
  const container = document.getElementById('contentContainer');
  if (!container) return;

  const topic = TOPICS[state.topicId];
  if (!topic) {
    const meta = findTopicMeta(state.topicId);
    container.innerHTML = `
      <div class="planned-card">
        <span class="pill" style="margin-bottom: 12px;">Roadmap Module · Ready to Generate</span>
        <h2>${escapeHtml(meta?.title || 'Upcoming Topic')}</h2>
        <p>${escapeHtml(meta?.summary || '')}</p>
        <p style="font-size: 13px;">
          Source basis: <strong>${escapeHtml(meta?.source || 'System Design Primer + DDIA')}</strong>.<br />
          Once you review and approve the <strong>Caching & Distributed Caching</strong> pilot format, we will generate this topic with the exact same 5-level depth, English technical design pattern spec, tradeoffs, and GitHub drills.
        </p>
        <button class="btn-primary" id="backToPilotBtn">← Back to Pilot Topic (Caching)</button>
      </div>
    `;
    document.getElementById('backToPilotBtn')?.addEventListener('click', () => {
      state.topicId = 'caching';
      saveState();
      renderAll();
    });
    return;
  }

  let tabBody = '';
  if (state.activeTab === 'levels') tabBody = renderLevelsTab(topic);
  else if (state.activeTab === 'pattern') tabBody = renderPatternTab(topic);
  else if (state.activeTab === 'tradeoffs') tabBody = renderTradeoffsTab(topic);
  else if (state.activeTab === 'drills') tabBody = renderDrillsTab(topic);
  else if (state.activeTab === 'quiz') tabBody = renderQuizAnkiTab(topic);
  else if (state.activeTab === 'ste100') tabBody = renderSte100Tab(topic);

  const dueCount = (topic.ankiDeck || []).filter((c) => isCardDue(topic.id, c.id)).length;
  const hasSte100 = Boolean(topic.ste100);

  container.innerHTML = `
    <section class="topic-hero">
      <div class="hero-eyebrow">
        <span class="pill">${escapeHtml(topic.category || 'System Design')}</span>
        <span class="pill pill-neutral">⏱ ${escapeHtml(topic.readingTime)}</span>
        ${topic.sources.map((s) => `<span class="pill pill-neutral">${escapeHtml(s)}</span>`).join('')}
      </div>
      <h1>${escapeHtml(topic.title)}</h1>
      <p>${escapeHtml(topic.subtitle)}</p>
      <div class="hero-goals">
        ${topic.goals
          .map(
            (g) => `
              <div class="goal-chip">
                <strong>${escapeHtml(g.label)}</strong>
                <span>${escapeHtml(g.text)}</span>
              </div>
            `
          )
          .join('')}
      </div>
    </section>

    <div class="section-tabs" role="tablist">
      <button class="tab-btn ${state.activeTab === 'levels' ? 'active' : ''}" data-tab="levels">
        1. 5-Level Deep Dive
      </button>
      <button class="tab-btn ${state.activeTab === 'pattern' ? 'active' : ''}" data-tab="pattern">
        2. Design Pattern & Simulator
      </button>
      <button class="tab-btn ${state.activeTab === 'tradeoffs' ? 'active' : ''}" data-tab="tradeoffs">
        3. Tradeoffs & Interviews
      </button>
      <button class="tab-btn ${state.activeTab === 'drills' ? 'active' : ''}" data-tab="drills">
        4. GitHub Drills
      </button>
      <button class="tab-btn ${state.activeTab === 'quiz' ? 'active' : ''}" data-tab="quiz">
        5. Quiz & Anki Deck ${dueCount > 0 ? `<span class="tab-due-badge">${dueCount}</span>` : ''}
      </button>
      <button class="tab-btn ${state.activeTab === 'ste100' ? 'active' : ''}" data-tab="ste100">
        6. ASD-STE100 ${hasSte100 ? '<span class="tab-due-badge" style="background:rgba(16,185,129,0.22);color:#34d399;">4P</span>' : ''}
      </button>
    </div>

    ${tabBody}
  `;

  bindContentEvents();
}

function bindContentEvents() {
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-select-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeLevel = btn.dataset.selectLevel;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-select-ste-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeStePass = btn.dataset.selectStePass;
      state.steReadAll = false;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelector('[data-toggle-ste-all]')?.addEventListener('click', () => {
    state.steReadAll = !state.steReadAll;
    saveState();
    renderTopicContent();
  });

  document.querySelectorAll('[data-sim-pattern]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.simPatternId = btn.dataset.simPattern;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-toggle-complete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.toggleComplete;
      state.completed[key] = !state.completed[key];
      saveState();
      renderSidebar();
      updateProgressUI();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-toggle-solution]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleSolution;
      const el = document.getElementById(`solution-${id}`);
      if (!el) return;
      const isOpen = el.classList.toggle('open');
      btn.textContent = isOpen ? 'Hide Reference Solution' : 'Show Reference Solution';
    });
  });

  // Anki & Pass Filter controls
  document.querySelectorAll('[data-pass-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.passFilter = btn.dataset.passFilter;
      state.ankiCardIndex = 0;
      state.ankiFlipped = false;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-anki-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ankiFilter = btn.dataset.ankiFilter;
      state.ankiCardIndex = 0;
      state.ankiFlipped = false;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-anki-flip]').forEach((el) => {
    el.addEventListener('click', () => {
      state.ankiFlipped = !state.ankiFlipped;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-anki-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const topic = TOPICS[state.topicId];
      const deck = topic?.ankiDeck || [];
      const active =
        state.ankiFilter === 'due'
          ? deck.filter((c) => isCardDue(topic.id, c.id))
          : deck;
      if (!active.length) return;
      const delta = Number(btn.dataset.ankiStep);
      state.ankiCardIndex = (state.ankiCardIndex + delta + active.length) % active.length;
      state.ankiFlipped = false;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelectorAll('[data-anki-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rating = btn.dataset.ankiRate;
      const cardId = btn.dataset.cardId;
      rateAnkiCard(state.topicId, cardId, rating);
      if (state.ankiFilter === 'all' || rating === 'again') {
        const topic = TOPICS[state.topicId];
        const deck = topic?.ankiDeck || [];
        const active =
          state.ankiFilter === 'due'
            ? deck.filter((c) => isCardDue(topic.id, c.id))
            : deck;
        if (active.length > 0) {
          state.ankiCardIndex = (state.ankiCardIndex + 1) % active.length;
        }
      }
      saveState();
      renderTopicContent();
    });
  });

  document.querySelector('[data-anki-reset]')?.addEventListener('click', () => {
    const topic = TOPICS[state.topicId];
    for (const card of topic?.ankiDeck || []) {
      delete state.anki[`${topic.id}:${card.id}`];
    }
    state.ankiCardIndex = 0;
    state.ankiFlipped = false;
    saveState();
    renderTopicContent();
  });

  // Quiz controls
  document.querySelectorAll('[data-quiz-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qId = btn.dataset.quizQ;
      const optIdx = Number(btn.dataset.quizOpt);
      state.quizAnswers[`${state.topicId}:${qId}`] = optIdx;
      saveState();
      renderTopicContent();
    });
  });

  document.querySelector('[data-quiz-reset]')?.addEventListener('click', () => {
    const topic = TOPICS[state.topicId];
    for (const q of topic?.quiz || []) {
      delete state.quizAnswers[`${topic.id}:${q.id}`];
    }
    saveState();
    renderTopicContent();
  });
}

function renderAll() {
  applyTheme();
  renderSidebar();
  renderBreadcrumbs();
  renderReadingModeButtons();
  updateProgressUI();
  renderTopicContent();
}

// Global Controls
document.getElementById('themeToggle')?.addEventListener('click', () => {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  saveState();
  applyTheme();
});

document.getElementById('menuToggle')?.addEventListener('click', () => {
  document.getElementById('sidebar')?.classList.toggle('open');
});

document.getElementById('topicSearchInput')?.addEventListener('input', (e) => {
  searchQuery = e.target.value || '';
  renderSidebar();
});

document.getElementById('exportProgressBtn')?.addEventListener('click', () => {
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      completed: state.completed,
      anki: state.anki,
      quizAnswers: state.quizAnswers
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'system-design-progress.json';
  a.click();
  URL.revokeObjectURL(url);
});

const importFileInput = document.getElementById('importProgressFile');
document.getElementById('importProgressBtn')?.addEventListener('click', () => {
  importFileInput?.click();
});

importFileInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.completed) state.completed = { ...state.completed, ...data.completed };
    if (data.anki) state.anki = { ...state.anki, ...data.anki };
    if (data.quizAnswers) state.quizAnswers = { ...state.quizAnswers, ...data.quizAnswers };
    saveState();
    renderAll();
  } catch {
    alert('Could not import progress file. Make sure it is a valid exported JSON file.');
  } finally {
    importFileInput.value = '';
  }
});

document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.readingMode = btn.dataset.mode;
    if (state.activeTab !== 'levels') state.activeTab = 'levels';
    saveState();
    renderReadingModeButtons();
    renderTopicContent();
  });
});

renderAll();
