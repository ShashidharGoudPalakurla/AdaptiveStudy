const state = {
  subject: '',
  reason: '',
  note: '',
  phase: 'intake',
  score: 0,
  answers: [],
  diagnosticQuestions: [],
  diagnosticIndex: 0,
  diagnosticLevel: 1,
  plan: [],
  activeTopicIndex: 0,
  topicQuizIndex: 0,
  topicScore: 0,
  currentTopicQuestions: [],
  currentGrandQuestions: [],
  grandIndex: 0,
  grandScore: 0,
  chatTurns: 0,
  chatLocked: false,
  chatMessages: [],
  selectedChoice: null,
  lessonPlan: null,
  sessionId: '',
  history: [],
  diagnosticResponses: [],
  topicAttempts: [],
  grandResponses: [],
  phaseTimers: {}
};

const subjectForm = document.getElementById('subjectForm');
const subjectInput = document.getElementById('subjectInput');
const reasonInput = document.getElementById('reasonInput');
const noteInput = document.getElementById('noteInput');
const missionSummary = document.getElementById('missionSummary');
const missionDetails = document.getElementById('missionDetails');
const phaseLabel = document.getElementById('phaseLabel');
const scoreLabel = document.getElementById('scoreLabel');
const chatTurnsLabel = document.getElementById('chatTurnsLabel');
const diagnosticStage = document.getElementById('diagnosticStage');
const lessonStage = document.getElementById('lessonStage');
const prepStage = document.getElementById('prepStage');
const topicStage = document.getElementById('topicStage');
const grandStage = document.getElementById('grandStage');
const completionStage = document.getElementById('completionStage');
const historyStage = document.getElementById('historyStage');
const diagnosticHint = document.getElementById('diagnosticHint');
const quizTopicBadge = document.getElementById('quizTopicBadge');
const quizProgress = document.getElementById('quizProgress');
const questionPrompt = document.getElementById('questionPrompt');
const answerOptions = document.getElementById('answerOptions');
const skipBtn = document.getElementById('skipBtn');
const submitAnswerBtn = document.getElementById('submitAnswerBtn');
const lessonSummary = document.getElementById('lessonSummary');
const lessonPlan = document.getElementById('lessonPlan');
const planConfidence = document.getElementById('planConfidence');
const lessonNextBtn = document.getElementById('lessonNextBtn');
const chatLog = document.getElementById('chatLog');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const prepMoreBtn = document.getElementById('prepMoreBtn');
const takeTestBtn = document.getElementById('takeTestBtn');
const prepPrompt = document.getElementById('prepPrompt');
const topicTitle = document.getElementById('topicTitle');
const topicProgressLabel = document.getElementById('topicProgressLabel');
const topicQuestionPrompt = document.getElementById('topicQuestionPrompt');
const topicAnswerOptions = document.getElementById('topicAnswerOptions');
const topicSubmitBtn = document.getElementById('topicSubmitBtn');
const grandProgressLabel = document.getElementById('grandProgressLabel');
const grandQuestionPrompt = document.getElementById('grandQuestionPrompt');
const grandAnswerOptions = document.getElementById('grandAnswerOptions');
const grandSubmitBtn = document.getElementById('grandSubmitBtn');
const completionTitle = document.getElementById('completionTitle');
const completionSummary = document.getElementById('completionSummary');
const nextSteps = document.getElementById('nextSteps');

const phaseButtons = Array.from(document.querySelectorAll('.mini-link'));
const API_BASE = window.__ADAPTIVE_STUDY_API_BASE__ || 'http://localhost:8001';
const storedSession = (() => {
  try {
    return JSON.parse(localStorage.getItem('adaptiveStudySession') || '{}');
  } catch {
    return {};
  }
})();

state.sessionId = storedSession.sessionId || (window.crypto?.randomUUID ? window.crypto.randomUUID() : `session-${Date.now()}`);

function persistSessionPatch(patch) {
  try {
    const next = { ...storedSession, ...patch, sessionId: state.sessionId };
    localStorage.setItem('adaptiveStudySession', JSON.stringify(next));
    Object.assign(storedSession, next);
  } catch {
    // ignore local storage failures
  }
}

function getAuthUid() {
  return storedSession?.uid || state.sessionId;
}

function mergeSessionIntoHistory(session) {
  if (!session?.session_id) return;
  const decoded = {
    ...session,
    evaluations: coerceEvaluationsList(session.evaluations)
  };
  const index = state.history.findIndex((item) => item.session_id === decoded.session_id);
  if (index >= 0) {
    state.history[index] = { ...state.history[index], ...decoded };
  } else {
    state.history.unshift(decoded);
  }
}

function syncSessionFromResponse(session) {
  if (!session?.session_id) return;
  state.sessionId = session.session_id;
  persistSessionPatch({ sessionId: state.sessionId, subject: session.subject || state.subject });
  mergeSessionIntoHistory(session);
}

function coerceQuestionList(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.questions)) return raw.questions;
  return [];
}

function coerceEvaluationsList(raw) {
  if (Array.isArray(raw)) return raw.filter((item) => item && typeof item === 'object');
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return coerceEvaluationsList(parsed);
    } catch {
      return [];
    }
  }
  if (raw && typeof raw === 'object') {
    return Object.values(raw).filter((item) => item && typeof item === 'object');
  }
  return [];
}

function buildEndpoint(path) {
  return `${API_BASE.replace(/\/$/, '')}${path}`;
}

async function fetchWithAuthRetry(url, options = {}) {
  const { signal, ...rest } = options;
  const headers = { ...(rest.headers || {}) };
  if (storedSession?.idToken) {
    headers.Authorization = `Bearer ${storedSession.idToken}`;
  }

  let response = await fetch(url, { ...rest, headers, signal });
  let data = await response.json().catch(() => ({}));

  if (response.status === 401 && headers.Authorization) {
    const retryHeaders = { ...headers };
    delete retryHeaders.Authorization;
    response = await fetch(url, { ...rest, headers: retryHeaders, signal });
    data = await response.json().catch(() => ({}));
  }

  if (!response.ok) {
    throw new Error(data?.detail || `Request failed: ${response.status}`);
  }
  return data;
}

async function apiRequest(path, body, options = {}) {
  const isSlowAi = path.includes('/api/generate/');
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || (isSlowAi ? 180000 : 60000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchWithAuthRetry(buildEndpoint(path), {
      method: options.method || 'POST',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function apiGet(path) {
  return fetchWithAuthRetry(buildEndpoint(path), { headers: {} });
}

function formatDateTime(value) {
  if (!value) return 'Unknown';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function markPhaseStart(phase) {
  state.phaseTimers[phase] = Date.now();
}

function getPhaseDurationMs(phase) {
  const started = state.phaseTimers[phase];
  if (!started) return 0;
  return Math.max(0, Date.now() - started);
}

function formatDuration(ms) {
  if (!ms) return 'Not recorded';
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function maxOptionScore(options) {
  return (options || []).reduce((max, option) => Math.max(max, option.score || 0), 0);
}

function percent(score, maxScore) {
  if (!maxScore) return 0;
  return Math.round((score / maxScore) * 100);
}

function typeLabel(type) {
  const labels = {
    diagnostic: 'Diagnostic evaluation',
    topic_quiz: 'Topic quiz',
    grand_test: 'Grand test',
    session_complete: 'Final evaluation'
  };
  return labels[type] || type;
}

function flattenHistoryEvaluations(sessions) {
  const items = [];
  (sessions || []).forEach((session) => {
    const subject = session.subject || 'Untitled subject';
    coerceEvaluationsList(session.evaluations).forEach((entry, index) => {
      items.push({
        ...entry,
        id: `${session.session_id}-${entry.completedAt || index}`,
        sessionId: session.session_id,
        subject,
        reason: session.reason || ''
      });
    });
  });
  return items.sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));
}

function getPriorEvaluations(typeFilter) {
  return flattenHistoryEvaluations(state.history).filter((item) => {
    if (item.sessionId === state.sessionId) return false;
    if (!typeFilter) return true;
    return item.type === typeFilter;
  });
}

async function recordAttempt(payload) {
  try {
    const response = await apiRequest(`/api/sessions/${state.sessionId}/record-attempt`, {
      uid: getAuthUid(),
      ...payload
    });
    if (response.session) {
      mergeSessionIntoHistory(response.session);
    }
    await refreshHistory();
    return response;
  } catch (error) {
    console.warn('Could not record attempt', error);
    return null;
  }
}

function analyzeResponses(responses, topicTitle) {
  const answered = responses.filter((item) => item.answered);
  const correct = answered.filter((item) => item.correct).length;
  const score = answered.reduce((sum, item) => sum + (item.score || 0), 0);
  const maxScore = answered.reduce((sum, item) => sum + (item.maxScore || 0), 0);
  const accuracy = percent(correct, answered.length || 1);
  const strengths = [];
  const weaknesses = [];
  if (accuracy >= 70) strengths.push(topicTitle || 'Core concepts');
  else weaknesses.push(topicTitle || 'Core concepts');
  if (answered.length < responses.length) {
    weaknesses.push('Incomplete attempts — skipped questions reduce confidence');
  }
  return { answered: answered.length, total: responses.length, correct, score, maxScore, accuracy, strengths, weaknesses };
}

function estimateSkillLevel(accuracy) {
  if (accuracy >= 80) return 'Advanced';
  if (accuracy >= 55) return 'Intermediate';
  return 'Beginner';
}

function buildComprehensiveEvaluation() {
  const diagnosticAnalysis = analyzeResponses(state.diagnosticResponses, 'Diagnostic');
  const topicSummaries = state.topicAttempts.map((attempt) => ({
    title: attempt.topicTitle,
    ...analyzeResponses(attempt.responses, attempt.topicTitle),
    durationMs: attempt.durationMs || 0
  }));
  const grandAnalysis = analyzeResponses(state.grandResponses, 'Grand test');
  const grandTotal = state.currentGrandQuestions.length;
  const grandAttempted = grandAnalysis.answered > 0;

  const topicAccuracyValues = topicSummaries.filter((item) => item.answered > 0).map((item) => item.accuracy);
  const avgTopicAccuracy = topicAccuracyValues.length
    ? Math.round(topicAccuracyValues.reduce((sum, value) => sum + value, 0) / topicAccuracyValues.length)
    : 0;

  const combinedCorrect =
    diagnosticAnalysis.correct +
    topicSummaries.reduce((sum, item) => sum + item.correct, 0) +
    grandAnalysis.correct;
  const combinedAnswered =
    diagnosticAnalysis.answered +
    topicSummaries.reduce((sum, item) => sum + item.answered, 0) +
    grandAnalysis.answered;
  const overallAccuracy = percent(combinedCorrect, combinedAnswered || 1);
  const skillLevel = estimateSkillLevel(overallAccuracy);

  const strongAreas = [
    ...new Set([
      ...topicSummaries.filter((item) => item.accuracy >= 70).map((item) => item.title),
      ...(diagnosticAnalysis.accuracy >= 70 ? ['Diagnostic baseline'] : []),
      ...(grandAnalysis.accuracy >= 70 && grandAttempted ? ['Grand test synthesis'] : [])
    ])
  ].filter(Boolean);

  const weakAreas = [
    ...new Set([
      ...topicSummaries.filter((item) => item.accuracy < 55).map((item) => item.title),
      ...(diagnosticAnalysis.accuracy < 55 ? ['Foundational diagnostic areas'] : []),
      ...(grandAttempted && grandAnalysis.accuracy < 55 ? ['Grand test application'] : []),
      ...(!grandAttempted ? ['Grand test not attempted'] : [])
    ])
  ].filter(Boolean);

  const mistakePatterns = [];
  if (diagnosticAnalysis.answered < state.diagnosticResponses.length) {
    mistakePatterns.push('Skipped diagnostic questions — baseline signal is incomplete.');
  }
  topicSummaries.forEach((topic) => {
    if (topic.answered && topic.accuracy < 50) {
      mistakePatterns.push(`Repeated gaps in "${topic.title}" — review explanations and redo practice items.`);
    }
    if (topic.durationMs > 8 * 60 * 1000 && topic.accuracy < 65) {
      mistakePatterns.push(`Slow accuracy trade-off on "${topic.title}" — practice timed recall.`);
    }
  });
  if (!grandAttempted) {
    mistakePatterns.push('Grand test was not attempted — no cumulative proof of mastery yet.');
  } else if (grandAnalysis.accuracy < 50) {
    mistakePatterns.push('Grand test shows difficulty transferring knowledge across chapters.');
  }

  const priorGrand = getPriorEvaluations('grand_test');
  const priorComplete = getPriorEvaluations('session_complete');
  const comparison = priorGrand.length || priorComplete.length
    ? {
        priorAttempts: priorGrand.length + priorComplete.length,
        lastGrandScore: priorGrand[0]?.score ?? null,
        lastGrandMax: priorGrand[0]?.maxScore ?? null,
        trend:
          grandAttempted && priorGrand[0]
            ? grandAnalysis.score > priorGrand[0].score
              ? 'improving'
              : grandAnalysis.score < priorGrand[0].score
                ? 'declining'
                : 'steady'
            : 'first_attempt'
      }
    : null;

  const practiceTopics = weakAreas.length
    ? weakAreas.slice(0, 4)
    : state.plan.slice(0, 2).map((topic) => topic.title);

  const suggestions = [
    weakAreas.length
      ? `Rebuild weak chapters: ${weakAreas.slice(0, 3).join(', ')}.`
      : 'Maintain momentum with spaced repetition on completed chapters.',
    grandAttempted
      ? 'Redo the grand test after one focused review cycle.'
      : 'Complete the grand test to validate end-to-end mastery.',
    'Use the AI prep coach for 3 targeted questions on your lowest-accuracy topic.'
  ];

  const roadmap = [
    { phase: 'Week 1', focus: 'Close gaps in weak topics with short daily drills.' },
    { phase: 'Week 2', focus: 'Mixed practice across all chapters with timed quizzes.' },
    { phase: 'Week 3', focus: 'Application project or case study using the full lesson plan.' }
  ];

  const motivationalFeedback = grandAttempted
    ? overallAccuracy >= 70
      ? 'Strong progress — you are building reliable mastery. Keep pushing into applied practice.'
      : 'You have clear growth edges, but the diagnostic and topic data show where to focus next. Consistent short sessions will move the needle.'
    : 'You made it through the learning path, but the grand test was not attempted. Complete it when ready to validate your progress.';

  const overallSummary = grandAttempted
    ? `You completed the ${state.subject} path with ${overallAccuracy}% accuracy across ${combinedAnswered} answered items. Diagnostic: ${diagnosticAnalysis.accuracy}%, topics average: ${avgTopicAccuracy}%, grand test: ${grandAnalysis.accuracy}% (${grandAnalysis.answered}/${grandTotal} answered). Estimated level: ${skillLevel}.`
    : `You completed the ${state.subject} learning path, but the grand test has no submitted responses. Topic and diagnostic work still provide a ${skillLevel} baseline at ${overallAccuracy}% accuracy on answered items.`;

  return {
    overallSummary,
    overallAccuracy,
    skillLevel,
    strongAreas,
    weakAreas,
    mistakePatterns,
    motivationalFeedback,
    comparison,
    practiceTopics,
    suggestions,
    roadmap,
    accuracy: {
      diagnostic: diagnosticAnalysis,
      topics: topicSummaries,
      grand: { ...grandAnalysis, attempted: grandAttempted, total: grandTotal }
    },
    timeManagement: {
      diagnostic: formatDuration(getPhaseDurationMs('diagnostic')),
      diagnosticMs: getPhaseDurationMs('diagnostic'),
      topics: topicSummaries.map((item) => ({ title: item.title, duration: formatDuration(item.durationMs) })),
      grand: formatDuration(getPhaseDurationMs('grand')),
      grandMs: getPhaseDurationMs('grand'),
      feedback:
        getPhaseDurationMs('grand') > 20 * 60 * 1000
          ? 'Grand test took longer than typical — consider pacing drills to build speed.'
          : getPhaseDurationMs('grand') > 0 && getPhaseDurationMs('grand') < 3 * 60 * 1000 && grandAnalysis.answered > 5
            ? 'Very fast grand test — double-check whether rushing affected accuracy.'
            : 'Timing is within a healthy range for focused study sessions.'
    },
    grandTest: {
      attempted: grandAttempted,
      score: grandAnalysis.score,
      maxScore: grandAnalysis.maxScore || grandTotal * 2,
      answered: grandAnalysis.answered,
      total: grandTotal,
      correct: grandAnalysis.correct,
      status: grandAttempted ? (grandAnalysis.accuracy >= 70 ? 'passed' : 'needs_review') : 'not_attempted'
    },
    diagnosticScore: state.score,
    recommendations: suggestions
  };
}

function renderProgressBar(label, value, max, tone = 'default') {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return [
    '<div class="progress-row">',
    '<div class="progress-meta">',
    `<span>${label}</span>`,
    `<strong>${value} / ${max} (${pct}%)</strong>`,
    '</div>',
    `<div class="progress-track ${tone}"><div class="progress-fill" style="width:${pct}%"></div></div>`,
    '</div>'
  ].join('');
}

function renderComprehensiveEvaluation(report) {
  const grand = report.grandTest;
  const grandSection = grand.attempted
    ? `<article class="eval-card"><span class="eyebrow">grand test results</span><p><strong>${grand.score} / ${grand.maxScore}</strong> points · <strong>${grand.answered} / ${grand.total}</strong> answered · ${grand.correct} correct</p>${renderProgressBar('Grand test score', grand.score, grand.maxScore, grand.status === 'passed' ? 'success' : 'warn')}</article>`
    : `<article class="eval-card eval-alert warn"><span class="eyebrow">grand test results</span><h3>Test not attempted</h3><p>No responses submitted. Score: <strong>0 / ${grand.maxScore || grand.total * 2}</strong> · Answered: <strong>0 / ${grand.total}</strong></p><p>Complete the grand test to validate end-to-end mastery.</p></article>`;

  const comparisonBlock = report.comparison
    ? `<article class="eval-card">
        <span class="eyebrow">vs previous attempts</span>
        <p>${report.comparison.priorAttempts} prior attempt(s). Trend: <strong>${report.comparison.trend}</strong>${
          report.comparison.lastGrandScore !== null
            ? ` · Last grand score: ${report.comparison.lastGrandScore} / ${report.comparison.lastGrandMax}`
            : ''
        }</p>
      </article>`
    : '';

  completionSummary.innerHTML = `
    <div class="eval-report">
      <article class="eval-card highlight">
        <span class="eyebrow">overall performance</span>
        <h3>${report.skillLevel} · ${report.overallAccuracy}% accuracy</h3>
        <p>${report.overallSummary}</p>
        ${renderProgressBar('Combined accuracy', report.overallAccuracy, 100, 'success')}
      </article>

      <div class="eval-grid">
        <article class="eval-card">
          <span class="eyebrow">accuracy analysis</span>
          <ul>
            <li>Diagnostic: ${report.accuracy.diagnostic.answered}/${report.accuracy.diagnostic.total} answered · ${report.accuracy.diagnostic.accuracy}%</li>
            <li>Topic quizzes avg: ${report.accuracy.topics.length ? Math.round(report.accuracy.topics.reduce((s, t) => s + t.accuracy, 0) / report.accuracy.topics.length) : 0}%</li>
            <li>Grand test: ${grand.attempted ? `${report.accuracy.grand.accuracy}%` : 'Not attempted'}</li>
          </ul>
        </article>
        <article class="eval-card">
          <span class="eyebrow">time management</span>
          <p>${report.timeManagement.feedback}</p>
          <ul>
            <li>Diagnostic: ${report.timeManagement.diagnostic}</li>
            <li>Grand test: ${report.timeManagement.grand}</li>
          </ul>
        </article>
      </div>

      <div class="eval-grid">
        <article class="eval-card">
          <span class="eyebrow">strong areas</span>
          <ul class="tag-list strengths">${(report.strongAreas.length ? report.strongAreas : ['Emerging strengths across completed topics']).map((item) => `<li>${item}</li>`).join('')}</ul>
        </article>
        <article class="eval-card weak">
          <span class="eyebrow">weak areas</span>
          <ul class="tag-list weaknesses">${(report.weakAreas.length ? report.weakAreas : ['No major weak areas detected yet']).map((item) => `<li>${item}</li>`).join('')}</ul>
        </article>
      </div>

      <article class="eval-card">
        <span class="eyebrow">mistake patterns</span>
        <ul>${report.mistakePatterns.map((item) => `<li>${item}</li>`).join('')}</ul>
      </article>

      ${grandSection}

      <article class="eval-card">
        <span class="eyebrow">mentor feedback</span>
        <p>${report.motivationalFeedback}</p>
      </article>

      ${comparisonBlock}
    </div>
  `;

  nextSteps.innerHTML = '';
  const cards = [
    { title: 'Personalized suggestions', items: report.suggestions },
    { title: 'Recommended practice', items: report.practiceTopics.map((topic) => `Practice: ${topic}`) },
    { title: 'Improvement roadmap', items: report.roadmap.map((step) => `${step.phase}: ${step.focus}`) }
  ];
  cards.forEach((block, index) => {
    const card = document.createElement('article');
    card.className = 'recommendation-card eval-rec';
    card.innerHTML = `
      <span class="eyebrow">step ${index + 1}</span>
      <h3>${block.title}</h3>
      <ul>${block.items.map((item) => `<li>${item}</li>`).join('')}</ul>
    `;
    nextSteps.appendChild(card);
  });
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeAndShuffleMcq(question) {
  const options = (question.options || ['A', 'B', 'C', 'D']).map((label, index) => ({
    label,
    isCorrect: index === Number(question.answerIndex || 0)
  }));
  const shuffled = shuffleArray(options);
  const answerIndex = shuffled.findIndex((option) => option.isCorrect);
  return {
    prompt: question.prompt || 'Question',
    options: shuffled.map((option) => option.label),
    answerIndex: answerIndex < 0 ? 0 : answerIndex,
    explanation: question.explanation || ''
  };
}

function setPrepActionsForTopic(topicMode) {
  if (topicMode === 'grand') {
    prepPrompt.textContent = 'All chapter prep completed. Grand test is now available.';
    takeTestBtn.textContent = 'Take grand test';
    prepMoreBtn.textContent = 'Continue prep';
    takeTestBtn.disabled = false;
    prepMoreBtn.disabled = false;
    return;
  }

  prepPrompt.textContent = 'After 3-4 exchanges, choose topic test or skip to next topic.';
  takeTestBtn.textContent = 'Take topic test';
  prepMoreBtn.textContent = 'Skip topic test';
  takeTestBtn.disabled = true;
  prepMoreBtn.disabled = true;
}
const subjectCatalog = {
  NLP: {
    name: 'Natural Language Processing',
    chapters: ['Text basics', 'Embeddings and vector space', 'Sequence models', 'Transformers and attention'],
    concepts: ['tokenization', 'embeddings', 'sequence models', 'attention']
  },
  'Machine Learning': {
    name: 'Machine Learning',
    chapters: ['Data prep', 'Model selection', 'Supervised learning', 'Evaluation and tuning'],
    concepts: ['features', 'overfitting', 'validation', 'metrics']
  },
  'Deep Learning': {
    name: 'Deep Learning',
    chapters: ['Neural building blocks', 'Optimization', 'Architectures', 'Regularization'],
    concepts: ['layers', 'gradients', 'CNNs', 'dropout']
  },
  Statistics: {
    name: 'Statistics',
    chapters: ['Probability basics', 'Distributions', 'Inference', 'Experiment design'],
    concepts: ['probability', 'distributions', 'hypothesis testing', 'confidence intervals']
  },
  'Data Science': {
    name: 'Data Science',
    chapters: ['Data wrangling', 'Exploration', 'Modeling', 'Communication'],
    concepts: ['cleaning', 'EDA', 'pipelines', 'storytelling']
  },
  Python: {
    name: 'Python',
    chapters: ['Syntax and data structures', 'Functions and modules', 'OOP', 'Working with files'],
    concepts: ['lists', 'functions', 'classes', 'I/O']
  },
  'AI Foundations': {
    name: 'AI Foundations',
    chapters: ['What is AI?', 'Search and reasoning', 'Learning systems', 'Deployment and safety'],
    concepts: ['search', 'reasoning', 'learning', 'safety']
  }
};

const answerPool = [
  { label: 'I know this well', score: 2 },
  { label: 'I have seen it before', score: 1 },
  { label: 'I am unsure', score: 0 },
  { label: 'I have no idea', score: 0 }
];

function showPhase(id) {
  [diagnosticStage, lessonStage, prepStage, topicStage, grandStage, completionStage, historyStage].forEach((stage) => {
    stage.classList.toggle('hidden', stage.id !== id);
  });

  phaseButtons.forEach((button) => button.classList.toggle('active', button.dataset.jump === phaseToJump(id)));
}

function phaseToJump(id) {
  const map = {
    diagnosticStage: 'diagnostic',
    lessonStage: 'lesson',
    prepStage: 'prep',
    topicStage: 'lesson',
    grandStage: 'grand',
    completionStage: 'grand',
    historyStage: 'history'
  };
  return map[id] || 'intake';
}

function setMission(subject, reason) {
  missionSummary.textContent = `${subject} • ${reason}`;
  missionDetails.textContent = `The journey starts with a diagnostic quiz and then adapts into a plan for ${subject}.`;
}

if (storedSession?.displayName) {
  missionSummary.textContent = `Welcome, ${storedSession.displayName}`;
  missionDetails.textContent = storedSession.email
    ? `Signed in as ${storedSession.email}. Choose a subject and reason to begin.`
    : 'Signed in successfully. Choose a subject and reason to begin.';
}

function updateDashboard() {
  if (phaseLabel) {
    phaseLabel.textContent = state.phase === 'diagnostic' ? 'Diagnostic quiz' : state.phase === 'lesson' ? 'Lesson prep' : state.phase === 'topic' ? 'Topic quiz' : state.phase === 'grand' ? 'Grand test' : state.phase === 'prep' ? 'AI prep' : 'Subject intake';
  }
  scoreLabel.textContent = `${state.score} / 10`;
  chatTurnsLabel.textContent = `${state.chatTurns} / 3`;
}

function buildDiagnosticQuestions() {
  const config = subjectCatalog[state.subject] || subjectCatalog['AI Foundations'];
  const topics = config.concepts;
  const questions = [];

  for (let i = 0; i < 10; i += 1) {
    const concept = topics[i % topics.length];
    const difficulty = 1 + Math.floor(i / 3);
    questions.push({
      prompt: `How confident are you with ${concept} in ${state.subject}?`,
      explanation: `This helps size your starting point for ${config.name}.`,
      options: [
        { label: 'Strong understanding', score: 2 + difficulty },
        { label: 'Basic familiarity', score: 1 + difficulty },
        { label: 'Need a refresher', score: 0 },
        { label: 'Never studied it', score: 0 }
      ]
    });
  }

  state.diagnosticQuestions = questions;
  state.diagnosticIndex = 0;
  state.diagnosticLevel = 1;
}

async function loadDiagnosticQuestions() {
  const fallback = () => buildDiagnosticQuestions();
  diagnosticHint.textContent = 'Generating diagnostic questions with AI (may take up to 2 minutes)...';
  questionPrompt.textContent = 'Please wait while questions are being created...';
  answerOptions.innerHTML = '';
  try {
    const response = await apiRequest('/api/generate/diagnostic-questions', {
      uid: getAuthUid(),
      sessionId: state.sessionId,
      subject: state.subject,
      reason: state.reason,
      note: state.note
    });
    if (response.session) {
      syncSessionFromResponse(response.session);
    }
    state.diagnosticQuestions = (response.questions || []).map((question) => {
      const mcq = normalizeAndShuffleMcq(question);
      return {
        prompt: mcq.prompt,
        explanation: mcq.explanation,
        options: mcq.options.map((option, index) => ({
          label: option,
          score: index === mcq.answerIndex ? 2 : 0
        }))
      };
    });
    state.diagnosticIndex = 0;
    state.diagnosticLevel = 1;
  } catch (error) {
    console.warn('Backend diagnostic generation failed, using local fallback', error);
    fallback();
  }
}

function renderQuestion(target, optionsTarget, question, progressLabel, badge) {
  target.textContent = question.prompt;
  progressLabel.textContent = question.indexText;
  badge.textContent = question.badgeText;
  optionsTarget.innerHTML = '';
  state.selectedChoice = null;
  question.options.forEach((option, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'answer-option';
    button.textContent = option.label;
    button.addEventListener('click', () => {
      Array.from(optionsTarget.children).forEach((child) => child.classList.remove('selected'));
      button.classList.add('selected');
      state.selectedChoice = option;
    });
    optionsTarget.appendChild(button);
  });
}

async function startDiagnostic() {
  state.phase = 'diagnostic';
  state.score = 0;
  state.answers = [];
  state.diagnosticResponses = [];
  markPhaseStart('diagnostic');
  updateDashboard();
  showPhase('diagnosticStage');
  await loadDiagnosticQuestions();
  renderCurrentDiagnosticQuestion();
}

function renderCurrentDiagnosticQuestion() {
  const question = state.diagnosticQuestions[state.diagnosticIndex];
  diagnosticHint.textContent = `Adaptive question ${state.diagnosticIndex + 1} of 10`;
  quizProgress.textContent = `${state.diagnosticIndex + 1} / 10`;
  quizTopicBadge.textContent = `${state.subject} diagnostic`;
  renderQuestion(
    { textContent: '', set textContent(value) { questionPrompt.textContent = value; } },
    answerOptions,
    {
      prompt: question.prompt,
      indexText: `${state.diagnosticIndex + 1} / 10`,
      badgeText: state.subject,
      options: question.options
    },
    quizProgress,
    quizTopicBadge
  );
}

function pickLessonDepth() {
  if (state.score >= 18) return 'advanced';
  if (state.score >= 10) return 'intermediate';
  return 'foundation';
}

function generateLessonPlan() {
  const config = subjectCatalog[state.subject] || subjectCatalog['AI Foundations'];
  const depth = pickLessonDepth();
  const chapterCount = depth === 'advanced' ? 4 : depth === 'intermediate' ? 4 : 3;
  state.plan = config.chapters.slice(0, chapterCount).map((chapter, index) => ({
    title: chapter,
    focus: config.concepts[index % config.concepts.length],
    takeaway: depth === 'foundation'
      ? `Build a clear base around ${chapter.toLowerCase()}.`
      : depth === 'intermediate'
        ? `Practice applying ${chapter.toLowerCase()} with examples and short checks.`
        : `Push depth with case studies, edge cases, and synthesis.`
  }));
}

async function recordDiagnosticAttempt() {
  const analysis = analyzeResponses(state.diagnosticResponses, 'Diagnostic');
  const summary = `Diagnostic completed with ${analysis.accuracy}% accuracy (${analysis.score}/${analysis.maxScore} points).`;
  await recordAttempt({
    type: 'diagnostic',
    name: `${state.subject} — Diagnostic`,
    score: analysis.score,
    maxScore: analysis.maxScore,
    answered: analysis.answered,
    total: analysis.total,
    summary,
    strengths: analysis.strengths,
    weaknesses: analysis.weaknesses,
    metadata: { durationMs: getPhaseDurationMs('diagnostic') }
  });
}

async function loadLessonPlan() {
  try {
    const response = await apiRequest('/api/generate/lesson-plan', {
      uid: getAuthUid(),
      sessionId: state.sessionId,
      subject: state.subject,
      reason: state.reason,
      note: state.note,
      diagnostic: state.answers.map((score, index) => ({ index, score }))
    });
    if (response.session) {
      syncSessionFromResponse(response.session);
    }
    const lessonPlan = response.lessonPlan || {};
    const chapters = lessonPlan.chapters || [];
    state.lessonPlan = lessonPlan;
    state.plan = chapters.length
      ? chapters.map((chapter) => ({
          title: chapter.title,
          focus: chapter.focus || chapter.title,
          takeaway: chapter.takeaway || lessonPlan.summary || 'Continue building momentum.',
          practice: chapter.practice || []
        }))
      : [];
  } catch (error) {
    console.warn('Backend lesson plan generation failed, using local fallback', error);
    generateLessonPlan();
  }
}

function renderLessonPlan() {
  const config = subjectCatalog[state.subject] || subjectCatalog['AI Foundations'];
  const depth = state.lessonPlan?.depth || pickLessonDepth();
  lessonSummary.innerHTML = `
    <p><strong>${config.name}</strong> has been mapped to a <strong>${depth}</strong> track.</p>
    <p>Reason: ${state.reason}. ${state.note ? `Note: ${state.note}` : ''}</p>
    <p>The lesson plan is built around your starting point and will unlock topic quizzes after each chapter.</p>
  `;
  lessonPlan.innerHTML = '';
  state.plan.forEach((topic, index) => {
    const card = document.createElement('article');
    card.className = 'topic-card';
    card.innerHTML = `
      <span class="eyebrow">chapter ${index + 1}</span>
      <h3>${topic.title}</h3>
      <p>${topic.takeaway}</p>
      <ul>
        <li>Core focus: ${topic.focus}</li>
        <li>Mini-quiz: 5-6 questions after this chapter</li>
        <li>Suggested pace: ${depth === 'advanced' ? 'fast' : depth === 'intermediate' ? 'balanced' : 'steady'}</li>
      </ul>
    `;
    lessonPlan.appendChild(card);
  });
  planConfidence.textContent = depth === 'advanced' ? 'High confidence' : depth === 'intermediate' ? 'Steady momentum' : 'Foundation first';
}

function mapApiQuestionsToTopicQuiz(questions) {
  return coerceQuestionList(questions).map((question) => {
    const mcq = normalizeAndShuffleMcq(question);
    return {
      prompt: mcq.prompt,
      options: mcq.options.map((option, index) => ({
        label: option,
        score: index === mcq.answerIndex ? 2 : 0
      }))
    };
  });
}

async function loadTopicQuestions(topic) {
  state.currentTopicQuestions = [];
  topicQuestionPrompt.textContent = 'Generating quiz questions with AI — this may take 1–2 minutes...';
  topicAnswerOptions.innerHTML = '';
  topicSubmitBtn.disabled = true;
  try {
    const response = await apiRequest('/api/generate/topic-quiz', {
      uid: getAuthUid(),
      sessionId: state.sessionId,
      subject: state.subject,
      reason: state.reason,
      note: state.note,
      topicTitle: topic.title,
      topicIndex: state.activeTopicIndex,
      lessonChapters: state.plan.map((chapter) => ({
        title: chapter.title,
        focus: chapter.focus,
        takeaway: chapter.takeaway || ''
      }))
    });
    state.currentTopicQuestions = mapApiQuestionsToTopicQuiz(response.questions);
    if (response.questionSource === 'fallback') {
      topicQuestionPrompt.textContent = `${topic.title} — using backup questions (AI unavailable). First question:`;
    }
  } catch (error) {
    console.warn('Backend topic quiz generation failed', error);
    topicQuestionPrompt.textContent = `Could not reach the AI service: ${error.message}. Check the API on port 8001.`;
    state.currentTopicQuestions = [];
  } finally {
    topicSubmitBtn.disabled = false;
  }
}

function generateTopicQuestions(topic) {
  const focus = topic.focus || topic.title;
  const templates = [
    {
      prompt: `In ${state.subject}, which example best shows ${focus} within "${topic.title}"?`,
      options: [
        { label: `Using ${focus} to solve a typical problem from ${topic.title}`, score: 2 },
        { label: `Applying a rule that contradicts ${focus}`, score: 0 },
        { label: `Skipping ${focus} and guessing from unrelated formulas`, score: 0 },
        { label: `Treating ${topic.title} as unrelated to the rest of ${state.subject}`, score: 0 }
      ]
    },
    {
      prompt: `What is the most accurate statement about ${focus}?`,
      options: [
        { label: `It is a central idea learners must master in ${topic.title}`, score: 2 },
        { label: 'It is optional trivia never used in practice', score: 0 },
        { label: 'It means memorizing steps without understanding why they work', score: 0 },
        { label: 'It only appears in history, not in problem solving', score: 0 }
      ]
    },
    {
      prompt: `A classmate struggles with "${topic.title}". What advice reflects good understanding?`,
      options: [
        { label: `Walk through one concrete example step by step using ${focus}`, score: 2 },
        { label: 'Memorize final answers from a different chapter', score: 0 },
        { label: 'Avoid practice until the topic quiz', score: 0 },
        { label: `Assume ${focus} will not appear on assessments`, score: 0 }
      ]
    },
    {
      prompt: `Which mistake is most common when working with ${focus}?`,
      options: [
        { label: `Applying ${focus} without checking assumptions or prerequisites`, score: 2 },
        { label: `Connecting the idea to earlier topics in ${state.subject}`, score: 0 },
        { label: `Explaining the concept in your own words with an example`, score: 0 },
        { label: `Practicing a variety of problems that use ${focus}`, score: 0 }
      ]
    },
    {
      prompt: `Why does ${focus} matter for mastering ${state.subject} overall?`,
      options: [
        { label: `It supports later topics that build on ${topic.title}`, score: 2 },
        { label: 'It is isolated and never referenced again', score: 0 },
        { label: `It replaces every other skill in ${state.subject}`, score: 0 },
        { label: 'It only matters for written definitions, not application', score: 0 }
      ]
    },
    {
      prompt: `Which step best deepens mastery of ${focus} in "${topic.title}"?`,
      options: [
        { label: `Solve two varied problems and explain each solution aloud`, score: 2 },
        { label: 'Copy one worked example without practicing alone', score: 0 },
        { label: 'Skip to the next chapter before finishing practice', score: 0 },
        { label: 'Rely only on memorized definitions', score: 0 }
      ]
    }
  ];

  return templates.map((item) => ({
    prompt: item.prompt,
    options: shuffleArray(item.options)
  }));
}

async function startTopicQuiz(topicIndex = 0) {
  state.phase = 'topic';
  state.activeTopicIndex = topicIndex;
  state.topicQuizIndex = 0;
  state.topicScore = 0;
  state.selectedChoice = null;
  state.currentTopicAttempt = {
    topicTitle: state.plan[state.activeTopicIndex]?.title || 'Topic',
    responses: [],
    startedAt: Date.now()
  };
  markPhaseStart(`topic-${topicIndex}`);
  updateDashboard();
  showPhase('topicStage');
  await loadTopicQuestions(state.plan[state.activeTopicIndex]);
  renderTopicQuiz();
}

function renderTopicQuiz() {
  const topic = state.plan[state.activeTopicIndex];
  const questions = state.currentTopicQuestions;
  if (!questions.length) {
    topicTitle.textContent = topic.title;
    topicProgressLabel.textContent = '0 / 0';
    topicQuestionPrompt.textContent = 'No questions loaded yet. Wait for AI generation or retry the topic test.';
    topicAnswerOptions.innerHTML = '';
    topicSubmitBtn.disabled = true;
    return;
  }
  const current = questions[state.topicQuizIndex];
  topicTitle.textContent = topic.title;
  topicProgressLabel.textContent = `${state.topicQuizIndex + 1} / ${questions.length}`;
  topicQuestionPrompt.textContent = current.prompt;
  topicAnswerOptions.innerHTML = '';
  current.options.forEach((option, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'answer-option';
    button.textContent = option.label;
    button.addEventListener('click', () => {
      Array.from(topicAnswerOptions.children).forEach((child) => child.classList.remove('selected'));
      button.classList.add('selected');
      state.selectedChoice = { ...option, optionIndex: index };
    });
    topicAnswerOptions.appendChild(button);
  });
  topicSubmitBtn.textContent = state.topicQuizIndex === questions.length - 1 ? 'Finish topic quiz' : 'Submit topic answer';
  state.currentTopicQuestions = questions;
}

async function finishTopicQuiz() {
  const questions = state.currentTopicQuestions;
  if (!state.selectedChoice) return;
  const selected = state.selectedChoice;
  const question = questions[state.topicQuizIndex];
  const maxScore = maxOptionScore(question.options);
  const correct = (selected.score || 0) >= maxScore && maxScore > 0;
  state.currentTopicAttempt.responses.push({
    answered: true,
    correct,
    score: selected.score || 0,
    maxScore,
    prompt: question.prompt
  });
  state.topicScore += selected.score || 0;
  state.topicQuizIndex += 1;
  state.selectedChoice = null;
  if (state.topicQuizIndex >= questions.length) {
    const topicTitle = state.plan[state.activeTopicIndex].title;
    const durationMs = Date.now() - (state.currentTopicAttempt.startedAt || Date.now());
    const analysis = analyzeResponses(state.currentTopicAttempt.responses, topicTitle);
    const summary = `${analysis.correct}/${analysis.answered} correct on ${topicTitle} (${analysis.accuracy}% accuracy).`;
    state.topicAttempts.push({ ...state.currentTopicAttempt, durationMs, ...analysis });
    try {
      await apiRequest(`/api/sessions/${state.sessionId}/topic-progress`, {
        uid: getAuthUid(),
        topicTitle,
        completed: true,
        score: analysis.score,
        maxScore: analysis.maxScore,
        answered: analysis.answered,
        total: analysis.total,
        summary,
        strengths: analysis.strengths,
        weaknesses: analysis.weaknesses,
        durationMs
      });
    } catch (error) {
      console.warn('Could not persist topic progress', error);
    }
    await recordAttempt({
      type: 'topic_quiz',
      name: `${state.subject} — ${topicTitle}`,
      score: analysis.score,
      maxScore: analysis.maxScore,
      answered: analysis.answered,
      total: analysis.total,
      summary,
      strengths: analysis.strengths,
      weaknesses: analysis.weaknesses,
      metadata: { topicTitle, durationMs }
    });
    state.activeTopicIndex += 1;
    await startPrepForCurrentTopic();
    return;
  }
  renderTopicQuiz();
}

async function startLesson() {
  state.phase = 'lesson';
  updateDashboard();
  await recordDiagnosticAttempt();
  await loadLessonPlan();
  renderLessonPlan();
  showPhase('lessonStage');
}

async function seedChatForTopic() {
  const topic = state.plan[state.activeTopicIndex];
  state.chatMessages = [];
  state.chatTurns = 0;
  state.chatLocked = false;
  chatLog.innerHTML = '';
  if (!topic) {
    addChatMessage('ai', 'All lesson topics are covered. You can keep preparing or start the grand test now.');
    setPrepActionsForTopic('grand');
    return;
  }
  addChatMessage('ai', `Great. We will go chapter by chapter. Starting with ${topic.title}.`);
  const intro = await maybeGroqReply(`Greet the learner and explain chapter: ${topic.title}. Focus: ${topic.focus}. Keep it concise and actionable.`);
  addChatMessage('ai', intro);
  setPrepActionsForTopic('topic');
}

function addChatMessage(role, text) {
  const bubble = document.createElement('div');
  bubble.className = `message ${role}`;
  bubble.textContent = text;
  chatLog.appendChild(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;
  state.chatMessages.push({ role, text });
}

function assistantReply(userText) {
  const subject = state.subject || 'the topic';
  const topic = state.plan[state.activeTopicIndex] || state.plan[0];
  const focus = topic ? topic.focus : 'core ideas';
  const replies = [
    `Good focus. For ${subject}, keep your eye on ${focus}. A simple mental model is: input -> transformation -> output.`,
    `Here is the practical angle: start with one concrete example, then explain why it works and where it fails.`,
    `If you can explain ${focus} in one minute, you are ready to move on. Otherwise, I can prep more before testing.`
  ];
  return replies[Math.min(state.chatTurns, replies.length - 1)];
}

function maybeUnlockTest() {
  if (state.activeTopicIndex >= state.plan.length) {
    setPrepActionsForTopic('grand');
    return;
  }
  if (state.chatTurns < 3) return;
  takeTestBtn.disabled = false;
  prepMoreBtn.disabled = false;
}

async function maybeGroqReply(userText) {
  const topic = state.plan[state.activeTopicIndex];
  try {
    const response = await apiRequest('/api/generate/prep-reply', {
      uid: getAuthUid(),
      sessionId: state.sessionId,
      subject: state.subject,
      reason: state.reason,
      note: state.note,
      topicTitle: topic?.title,
      lessonChapters: state.plan.map((item) => item.title),
      chatHistory: state.chatMessages,
      message: userText
    });

    return response.reply?.trim() || assistantReply(userText);
  } catch (error) {
    console.warn('Backend prep reply unavailable, using local fallback', error);
    return assistantReply(userText);
  }
}

async function startPrepForCurrentTopic() {
  state.phase = 'prep';
  updateDashboard();
  showPhase('prepStage');
  await seedChatForTopic();
}

function applyGrandQuestionsFromRaw(raw) {
  const list = coerceQuestionList(raw);
  state.currentGrandQuestions = list.map(normalizeAndShuffleMcq).filter((item) => item?.options?.length >= 4);
}

async function ensureGrandTestReady() {
  if (state.currentGrandQuestions.length >= 1) {
    return state.currentGrandQuestions.length > 0;
  }

  grandQuestionPrompt.textContent = 'Generating grand test with AI — please wait (1–3 minutes for 25 questions)...';
  grandProgressLabel.textContent = '…';
  grandAnswerOptions.innerHTML = '';
  grandSubmitBtn.disabled = true;

  try {
    const response = await apiRequest('/api/generate/grand-quiz', {
      uid: getAuthUid(),
      sessionId: state.sessionId,
      subject: state.subject,
      reason: state.reason,
      note: state.note,
      lessonChapters: state.plan.map((topic) => ({
        title: topic.title,
        focus: topic.focus,
        takeaway: topic.takeaway || ''
      }))
    });
    if (response.session) {
      mergeSessionIntoHistory(response.session);
    }
    applyGrandQuestionsFromRaw(response.questions);
    if (!state.currentGrandQuestions.length && response.session?.grandTest) {
      applyGrandQuestionsFromRaw(response.session.grandTest);
    }
    if (response.questionSource === 'fallback' || response.questionSource === 'mixed') {
      console.warn('Grand test used partial or backup question generation:', response.questionSource);
    }
  } catch (error) {
    console.warn('Backend grand test generation failed', error);
    grandQuestionPrompt.textContent = `Could not generate grand test: ${error.message}. Ensure the API is running and GROQ_API_KEY is set.`;
    state.currentGrandQuestions = [];
    return false;
  }

  return state.currentGrandQuestions.length > 0;
}

async function loadGrandQuestions() {
  await ensureGrandTestReady();
}

function generateGrandFallbackQuestions() {
  const chapters = state.plan.length
    ? state.plan
    : [{ title: `${state.subject} fundamentals`, focus: `core concepts in ${state.subject}`, takeaway: `Solidify the foundation of ${state.subject}.` }];
  const templates = [
    (chapter) => ({
      prompt: `In ${state.subject}, which example best shows ${chapter.focus} within "${chapter.title}"?`,
      options: [
        `Using ${chapter.focus} to solve a typical problem from ${chapter.title}`,
        `Applying a rule that contradicts ${chapter.focus}`,
        `Skipping ${chapter.focus} and guessing from unrelated formulas`,
        `Treating ${chapter.title} as unrelated to the rest of ${state.subject}`
      ],
      answerIndex: 0
    }),
    (chapter) => ({
      prompt: `What is the most accurate statement about ${chapter.focus}?`,
      options: [
        `It is a central idea learners must master in ${chapter.title}`,
        'It is optional trivia never used in practice',
        'It means memorizing steps without understanding why they work',
        'It only appears in history, not in problem solving'
      ],
      answerIndex: 0
    }),
    (chapter) => ({
      prompt: `A classmate struggles with "${chapter.title}". What advice reflects good understanding of ${chapter.focus}?`,
      options: [
        `Walk through one concrete example step by step using ${chapter.focus}`,
        'Memorize final answers from a different chapter',
        'Avoid practice until the grand test',
        `Assume ${chapter.focus} will not appear on assessments`
      ],
      answerIndex: 0
    }),
    (chapter) => ({
      prompt: `Which mistake is most common when working with ${chapter.focus}?`,
      options: [
        `Applying ${chapter.focus} without checking assumptions or prerequisites`,
        `Connecting the idea to earlier topics in ${state.subject}`,
        `Explaining the concept in your own words with an example`,
        `Practicing a variety of problems that use ${chapter.focus}`
      ],
      answerIndex: 0
    }),
    (chapter) => ({
      prompt: `Why does ${chapter.focus} matter for mastering ${state.subject} overall?`,
      options: [
        `It supports later topics that build on ${chapter.title}`,
        'It is isolated and never referenced again',
        `It replaces every other skill in ${state.subject}`,
        'It only matters for written definitions, not application'
      ],
      answerIndex: 0
    })
  ];

  const targetCount = 25;
  const baseCount = Math.floor(targetCount / chapters.length);
  const remainder = targetCount % chapters.length;
  const questions = [];
  let templateOffset = 0;

  chapters.forEach((chapter, chapterIndex) => {
    const count = baseCount + (chapterIndex < remainder ? 1 : 0);
    for (let index = 0; index < count; index += 1) {
      const template = templates[(templateOffset + index) % templates.length];
      const item = template(chapter);
      questions.push(normalizeAndShuffleMcq({
        ...item,
        explanation: chapter.takeaway || chapter.focus || 'Review the chapter focus.'
      }));
    }
    templateOffset += count;
  });

  return questions.slice(0, targetCount);
}

async function startGrandTest() {
  state.phase = 'grand';
  state.grandIndex = 0;
  state.grandScore = 0;
  state.grandResponses = [];
  state.selectedChoice = null;
  state.currentGrandQuestions = [];
  markPhaseStart('grand');
  updateDashboard();
  showPhase('grandStage');
  const ready = await ensureGrandTestReady();
  if (!ready) {
    grandQuestionPrompt.textContent = 'Could not load the grand test. Make sure the API server is running on port 8001, then try again.';
    grandProgressLabel.textContent = '0 / 0';
    grandSubmitBtn.disabled = true;
    return;
  }
  renderGrandQuestion();
}

function renderGrandQuestion() {
  const total = state.currentGrandQuestions.length || 0;
  const questionNo = state.grandIndex + 1;
  grandProgressLabel.textContent = total ? `${questionNo} / ${total}` : '0 / 0';
  const backendQuestion = state.currentGrandQuestions?.[state.grandIndex];
  grandQuestionPrompt.textContent = backendQuestion?.prompt || `Grand test question ${questionNo}: how would you apply ${state.subject} knowledge in a new scenario?`;
  grandAnswerOptions.innerHTML = '';
  state.selectedChoice = null;
  const options = backendQuestion?.options || ['Strong answer', 'Reasonable answer', 'Weak answer', 'Skip'];
  options.forEach((label, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'answer-option';
    button.textContent = label;
    button.addEventListener('click', () => {
      Array.from(grandAnswerOptions.children).forEach((child) => child.classList.remove('selected'));
      button.classList.add('selected');
      const points = backendQuestion ? (index === backendQuestion.answerIndex ? 2 : 0) : [2, 1, 0, 0][index];
      state.selectedChoice = {
        score: points,
        optionIndex: index,
        label,
        correct: points >= 2
      };
    });
    grandAnswerOptions.appendChild(button);
  });
  grandSubmitBtn.textContent = questionNo >= total ? 'Finish grand test' : 'Submit grand answer';
  grandSubmitBtn.disabled = total === 0;
}

async function finishGrandQuestion() {
  try {
    const total = state.currentGrandQuestions.length;
    if (!total) {
      grandQuestionPrompt.textContent = 'No questions loaded yet. Retrying...';
      const ready = await ensureGrandTestReady();
      if (!ready) {
        grandQuestionPrompt.textContent = 'Unable to load the grand test. Check the backend, then click Take grand test again.';
        return;
      }
      renderGrandQuestion();
      return;
    }
    if (!state.selectedChoice) {
      grandQuestionPrompt.textContent = 'Select an answer before submitting.';
      return;
    }

    grandSubmitBtn.disabled = true;
    const backendQuestion = state.currentGrandQuestions[state.grandIndex];
    const points = state.selectedChoice.score || 0;
    state.grandResponses.push({
      answered: true,
      correct: Boolean(state.selectedChoice.correct),
      score: points,
      maxScore: 2,
      prompt: backendQuestion?.prompt || `Question ${state.grandIndex + 1}`
    });
    state.grandScore += points;
    state.grandIndex += 1;
    state.selectedChoice = null;

    if (state.grandIndex >= total) {
      await completeFlow();
      return;
    }
    renderGrandQuestion();
  } catch (error) {
    console.error('Grand test submit failed', error);
    grandQuestionPrompt.textContent = `Could not submit answer: ${error.message}`;
  } finally {
    grandSubmitBtn.disabled = false;
  }
}

async function completeFlow() {
  state.phase = 'complete';
  updateDashboard();
  completionTitle.textContent = `${state.subject} — AI mentor evaluation`;

  let report;
  try {
    report = buildComprehensiveEvaluation();
  } catch (error) {
    console.error('Evaluation build failed', error);
    report = {
      overallSummary: `Session completed for ${state.subject}, but the full report could not be built.`,
      overallAccuracy: percent(state.grandScore, state.currentGrandQuestions.length * 2),
      skillLevel: 'Intermediate',
      strongAreas: [],
      weakAreas: ['Report generation error'],
      mistakePatterns: [error.message],
      motivationalFeedback: 'Your grand test answers were saved locally in this session.',
      comparison: null,
      practiceTopics: [],
      suggestions: ['Refresh the page and check history after restarting the API.'],
      roadmap: [],
      accuracy: { diagnostic: { answered: 0, total: 10, accuracy: 0, correct: 0 }, topics: [], grand: { attempted: state.grandResponses.length > 0, accuracy: 0, answered: state.grandResponses.length, total: state.currentGrandQuestions.length } },
      timeManagement: { diagnostic: 'N/A', grand: formatDuration(getPhaseDurationMs('grand')), feedback: 'N/A' },
      grandTest: {
        attempted: state.grandResponses.length > 0,
        score: state.grandScore,
        maxScore: state.currentGrandQuestions.length * 2,
        answered: state.grandResponses.length,
        total: state.currentGrandQuestions.length,
        correct: state.grandResponses.filter((r) => r.correct).length,
        status: 'needs_review'
      },
      recommendations: []
    };
  }
  renderComprehensiveEvaluation(report);
  showPhase('completionStage');

  const grand = report.grandTest;
  if (grand.attempted) {
    await recordAttempt({
      type: 'grand_test',
      name: `${state.subject} — Grand test`,
      score: grand.score,
      maxScore: grand.maxScore,
      answered: grand.answered,
      total: grand.total,
      summary: `${grand.correct}/${grand.answered} correct · ${percent(grand.score, grand.maxScore)}% score`,
      strengths: report.strongAreas,
      weaknesses: report.weakAreas,
      metadata: { durationMs: getPhaseDurationMs('grand'), correct: grand.correct }
    });
  }

  try {
    const response = await apiRequest(`/api/sessions/${state.sessionId}/complete`, {
      uid: getAuthUid(),
      finalScore: state.score,
      grandScore: grand.attempted ? grand.score : 0,
      grandMaxScore: grand.maxScore,
      grandAnswered: grand.answered,
      grandTotal: grand.total,
      recommendations: report.recommendations,
      evaluation: report
    });
    if (response.session) {
      mergeSessionIntoHistory(response.session);
    }
    await refreshHistory();
  } catch (error) {
    console.warn('Could not persist completion summary', error);
  }
}

function renderHistory() {
  const historyList = document.getElementById('historyList');
  const historyCount = document.getElementById('historyCount');
  if (!historyList || !historyCount) return;

  const evaluations = flattenHistoryEvaluations(state.history);
  historyCount.textContent = `${evaluations.length} evaluation${evaluations.length === 1 ? '' : 's'}`;
  historyList.innerHTML = '';

  if (!evaluations.length && !state.history.length) {
    historyList.innerHTML = '<article class="summary-card"><p>No completed tests yet. Finish a diagnostic, topic quiz, or grand test and it will appear here immediately.</p></article>';
    return;
  }

  if (!evaluations.length) {
    historyList.innerHTML = '<article class="summary-card"><p>Sessions are saved, but no quiz attempts are recorded yet. Complete a diagnostic, topic quiz, or grand test to populate this list.</p></article>';
  }

  evaluations.forEach((entry) => {
    const session = state.history.find((item) => item.session_id === entry.sessionId);
    const card = document.createElement('article');
    card.className = 'topic-card history-eval-card';
    const pct = percent(entry.score, entry.maxScore);
    const strengths = (entry.strengths || []).slice(0, 2);
    const weaknesses = (entry.weaknesses || []).slice(0, 2);
    card.innerHTML = `
      <span class="eyebrow">${typeLabel(entry.type)}</span>
      <h3>${entry.name || entry.subject}</h3>
      <p class="history-meta">${entry.subject}${entry.reason ? ` · ${entry.reason}` : ''}</p>
      <div class="history-score-row">
        <strong>${entry.score} / ${entry.maxScore}</strong>
        <span class="pill ${pct >= 70 ? 'success' : pct >= 45 ? '' : 'warn'}">${pct}%</span>
      </div>
      <p class="history-summary">${entry.summary || 'No summary recorded.'}</p>
      <ul class="history-tags">
        <li><strong>Answered:</strong> ${entry.answered ?? 0} / ${entry.total ?? 0}</li>
        <li><strong>Date:</strong> ${formatDateTime(entry.completedAt)}</li>
      </ul>
      ${strengths.length ? `<p class="history-strength"><strong>Strong:</strong> ${strengths.join(', ')}</p>` : ''}
      ${weaknesses.length ? `<p class="history-weak"><strong>Weak:</strong> ${weaknesses.join(', ')}</p>` : ''}
      <div class="quiz-footer" style="margin-top: 0.75rem;">
        <button class="button button-primary history-action" type="button">${entry.type === 'session_complete' ? 'View full report' : 'Open session'}</button>
      </div>
    `;
    card.querySelector('.history-action')?.addEventListener('click', () => {
      if (!session) return;
      if (entry.type === 'session_complete') {
        openEvaluationPage(session);
        return;
      }
      applySessionSnapshot(session);
    });
    historyList.appendChild(card);
  });

  const inProgress = state.history.filter((s) => s.status !== 'completed' && !(s.final && Object.keys(s.final || {}).length));
  if (inProgress.length) {
    const resumeCard = document.createElement('article');
    resumeCard.className = 'summary-card';
    resumeCard.innerHTML = `<p><strong>${inProgress.length}</strong> in-progress session(s). Select a test above or resume: <button type="button" class="button button-ghost" id="resumeLatestBtn">Resume latest</button></p>`;
    historyList.prepend(resumeCard);
    resumeCard.querySelector('#resumeLatestBtn')?.addEventListener('click', () => resumeIncompleteCourse(inProgress[0]));
  }
}

async function refreshHistory() {
  try {
    const response = await apiGet(`/api/users/${encodeURIComponent(getAuthUid())}/history`);
    state.history = (response.history || []).map((session) => ({
      ...session,
      evaluations: coerceEvaluationsList(session.evaluations)
    }));
    renderHistory();
  } catch (error) {
    console.warn('Could not load history', error);
    renderHistory();
  }
}

function applySessionSnapshot(session) {
  state.subject = session.subject || state.subject;
  state.reason = session.reason || state.reason;
  state.note = session.note || state.note;
  state.lessonPlan = session.lessonPlan || state.lessonPlan;
  state.plan = (session.lessonPlan?.chapters || []).map((chapter) => ({
    title: chapter.title,
    focus: chapter.focus || chapter.title,
    takeaway: chapter.takeaway || '',
    practice: chapter.practice || []
  }));
  state.history = state.history.map((item) => item.session_id === session.session_id ? session : item);
  setMission(state.subject, state.reason);
  updateDashboard();
}

function resumeIncompleteCourse(session) {
  applySessionSnapshot(session);
  const incompleteTopics = session.incompleteTopics || [];
  const targetTitle = incompleteTopics[0]?.title || session.lessonPlan?.chapters?.[0]?.title;
  const targetIndex = Math.max(0, state.plan.findIndex((topic) => topic.title === targetTitle));

  state.activeTopicIndex = targetIndex >= 0 ? targetIndex : 0;
  state.chatMessages = [];
  state.chatTurns = 0;
  state.currentTopicQuestions = [];
  state.selectedChoice = null;

  startPrepForCurrentTopic();
}

function openEvaluationPage(session) {
  applySessionSnapshot(session);
  state.phase = 'complete';
  updateDashboard();
  const final = session.final || {};
  completionTitle.textContent = `${state.subject} — AI mentor evaluation`;

  if (final.evaluation && Object.keys(final.evaluation).length) {
    renderComprehensiveEvaluation(final.evaluation);
  } else {
    const grandMax = final.grandMaxScore ?? (final.grandTotal || 25) * 2;
    const grandAnswered = final.grandAnswered ?? 0;
    const attempted = grandAnswered > 0;
    renderComprehensiveEvaluation({
      overallSummary: final.evaluation?.overallSummary || `Session completed for ${state.subject}.`,
      overallAccuracy: percent(final.grandScore || 0, grandMax || 1),
      skillLevel: estimateSkillLevel(percent(final.grandScore || 0, grandMax || 1)),
      strongAreas: (session.completedTopics || []).map((t) => t.title).slice(0, 3),
      weakAreas: (session.incompleteTopics || []).map((t) => t.title),
      mistakePatterns: attempted ? ['Historical session — limited response detail stored.'] : ['Grand test not attempted in this session.'],
      motivationalFeedback: attempted ? 'Review your stored scores and continue practicing weak chapters.' : 'Complete the grand test to unlock a full mentor report.',
      comparison: null,
      practiceTopics: (session.incompleteTopics || []).map((t) => t.title).slice(0, 3),
      suggestions: final.recommendations || ['Review incomplete topics.', 'Retry quizzes after prep.'],
      roadmap: [
        { phase: 'Week 1', focus: 'Target weak chapters.' },
        { phase: 'Week 2', focus: 'Mixed review quizzes.' },
        { phase: 'Week 3', focus: 'Application project.' }
      ],
      accuracy: {
        diagnostic: { answered: 0, total: 10, accuracy: 0, correct: 0 },
        topics: [],
        grand: { attempted, accuracy: percent(final.grandScore || 0, grandMax || 1), answered: grandAnswered, total: final.grandTotal || 25 }
      },
      timeManagement: { diagnostic: 'N/A', grand: 'N/A', feedback: 'Timing data unavailable for this archived session.' },
      grandTest: {
        attempted,
        score: final.grandScore || 0,
        maxScore: grandMax,
        answered: grandAnswered,
        total: final.grandTotal || 25,
        correct: 0,
        status: attempted ? 'needs_review' : 'not_attempted'
      },
      recommendations: final.recommendations || []
    });
  }

  showPhase('completionStage');
}

subjectForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  state.subject = subjectInput.value.trim() || 'AI Foundations';
  state.reason = reasonInput.value.trim() || 'General knowledge';
  state.note = noteInput.value.trim();
  setMission(state.subject, state.reason);
  persistSessionPatch({ subject: state.subject, reason: state.reason, note: state.note });
  await startDiagnostic();
});

submitAnswerBtn.addEventListener('click', async () => {
  const current = state.diagnosticQuestions[state.diagnosticIndex];
  if (!state.selectedChoice) return;
  const selected = state.selectedChoice;
  const maxScore = maxOptionScore(current.options);
  const correct = (selected.score || 0) >= maxScore && maxScore > 0;
  state.diagnosticResponses.push({
    answered: true,
    correct,
    score: selected.score || 0,
    maxScore,
    prompt: current.prompt
  });
  state.answers.push(selected.score);
  state.score += selected.score || 0;
  state.diagnosticIndex += 1;
  state.selectedChoice = null;
  if (state.diagnosticIndex >= state.diagnosticQuestions.length) {
    await startLesson();
    return;
  }
  const scoreProgress = Math.round((state.score / Math.max(1, state.diagnosticIndex * 2)) * 100);
  diagnosticHint.textContent = `Adaptive confidence ${scoreProgress}%`;
  renderCurrentDiagnosticQuestion();
});

skipBtn.addEventListener('click', async () => {
  const current = state.diagnosticQuestions[state.diagnosticIndex];
  state.diagnosticResponses.push({
    answered: false,
    correct: false,
    score: 0,
    maxScore: maxOptionScore(current?.options || []),
    prompt: current?.prompt || ''
  });
  state.diagnosticIndex += 1;
  state.selectedChoice = null;
  if (state.diagnosticIndex >= state.diagnosticQuestions.length) {
    await startLesson();
    return;
  }
  renderCurrentDiagnosticQuestion();
});

topicSubmitBtn.addEventListener('click', finishTopicQuiz);

grandSubmitBtn.addEventListener('click', finishGrandQuestion);

lessonNextBtn?.addEventListener('click', async () => {
  state.activeTopicIndex = 0;
  await startPrepForCurrentTopic();
});

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const userText = chatInput.value.trim();
  if (!userText) return;
  chatInput.value = '';
  addChatMessage('user', userText);
  state.chatTurns += 1;
  updateDashboard();
  const reply = await maybeGroqReply(userText);
  addChatMessage('ai', reply);
  maybeUnlockTest();
});

prepMoreBtn.addEventListener('click', async () => {
  if (state.activeTopicIndex >= state.plan.length) {
    addChatMessage('user', 'Prep me more before the grand test.');
    state.chatTurns += 1;
    updateDashboard();
    const reply = await maybeGroqReply('Prep me more before the grand test.');
    addChatMessage('ai', reply);
    return;
  }

  if (prepMoreBtn.disabled) return;
  const skippedTopic = state.plan[state.activeTopicIndex];
  try {
    await apiRequest(`/api/sessions/${state.sessionId}/topic-progress`, {
      uid: getAuthUid(),
      topicTitle: skippedTopic.title,
      completed: true,
      score: 0,
      maxScore: 0
    });
  } catch (error) {
    console.warn('Could not persist skipped topic progress', error);
  }
  addChatMessage('ai', `Skipping ${skippedTopic.title} test. Moving to the next chapter.`);
  state.activeTopicIndex += 1;
  await startPrepForCurrentTopic();
});

takeTestBtn.addEventListener('click', async () => {
  if (state.activeTopicIndex >= state.plan.length) {
    await startGrandTest();
    return;
  }

  if (takeTestBtn.disabled) return;
  await startTopicQuiz(state.activeTopicIndex);
});

phaseButtons.forEach((button) => {
  button.addEventListener('click', async () => {
    const map = {
      intake: 'intake',
      diagnostic: 'diagnosticStage',
      lesson: 'lessonStage',
      prep: 'prepStage',
      grand: 'grandStage',
      history: 'historyStage'
    };
    const targetId = map[button.dataset.jump] || 'intake';
    if (targetId === 'intake') {
      state.phase = 'intake';
      updateDashboard();
      showPhase('intake');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (button.dataset.jump === 'history') {
      state.phase = 'history';
      updateDashboard();
      showPhase('historyStage');
      await refreshHistory();
      document.getElementById('historyStage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (button.dataset.jump === 'grand') {
      if (!state.subject || !state.plan.length) {
        state.phase = 'intake';
        updateDashboard();
        showPhase('intake');
        return;
      }
      state.phase = 'grand';
      updateDashboard();
      showPhase('grandStage');
      if (!state.currentGrandQuestions.length) {
        await ensureGrandTestReady();
      }
      if (!state.currentGrandQuestions.length) {
        grandQuestionPrompt.textContent = 'Use “Take grand test” from prep after all chapters, or finish loading the lesson plan first.';
        grandProgressLabel.textContent = '0 / 0';
        grandSubmitBtn.disabled = true;
        return;
      }
      renderGrandQuestion();
      document.getElementById('grandStage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    state.phase = button.dataset.jump || 'intake';
    updateDashboard();
    showPhase(targetId);
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

function logout() {
  try {
    localStorage.removeItem('adaptiveStudySession');
  } catch {
    // ignore storage errors
  }
  window.location.href = '/login-page/';
}

document.getElementById('logoutBtn')?.addEventListener('click', logout);

state.phase = 'intake';
updateDashboard();
showPhase('intake');
addChatMessage('ai', 'Choose a subject and reason to generate the right learning path.');
refreshHistory();
