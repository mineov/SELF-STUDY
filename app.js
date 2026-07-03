// CBT Study Platform Core Runtime Engine

// Global State
let state = {
  activeView: 'dashboard',
  settings: {
    timeLimit: 20, // in minutes
    shuffleQuestions: true,
    shuffleOptions: true,
    theme: 'dark'
  },
  currentTest: null, // Holds active session state
  bookmarks: [],     // Array of bookmarked question objects
  history: []        // Array of past test attempts
};

// Initial Setup on Document Load
document.addEventListener('DOMContentLoaded', () => {
  loadDataFromStorage();
  syncThemeUI();
  renderDashboardStats();
  renderDashboardSheets();
  setupKeyboardNavigation();
  
  // Handle theme switch binding
  const themeSwitch = document.getElementById('theme-switch');
  if (themeSwitch) {
    themeSwitch.checked = state.settings.theme === 'light';
  }
});

// ==========================================
// 1. DATA PERSISTENCE & STORAGE
// ==========================================

function loadDataFromStorage() {
  try {
    const savedSettings = localStorage.getItem('cbt_settings');
    if (savedSettings) state.settings = { ...state.settings, ...JSON.parse(savedSettings) };
    
    const savedBookmarks = localStorage.getItem('cbt_bookmarks');
    if (savedBookmarks) state.bookmarks = JSON.parse(savedBookmarks);
    
    const savedHistory = localStorage.getItem('cbt_history');
    if (savedHistory) state.history = JSON.parse(savedHistory);
  } catch (e) {
    console.error("Error reading localStorage:", e);
  }
  updateBookmarksBadge();
}

function saveDataToStorage() {
  try {
    localStorage.setItem('cbt_settings', JSON.stringify(state.settings));
    localStorage.setItem('cbt_bookmarks', JSON.stringify(state.bookmarks));
    localStorage.setItem('cbt_history', JSON.stringify(state.history));
  } catch (e) {
    console.error("Error writing localStorage:", e);
  }
  updateBookmarksBadge();
}

function updateBookmarksBadge() {
  const badge = document.getElementById('bookmarks-badge');
  if (badge) {
    if (state.bookmarks.length > 0) {
      badge.textContent = state.bookmarks.length;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }
}

// ==========================================
// 2. VIEW ROUTER & NAVIGATION
// ==========================================

function switchView(viewName) {
  // Prevent leaving active exam without confirmation
  if (state.currentTest && !state.currentTest.isFinished && viewName !== 'test-player') {
    const confirmLeave = confirm("An exam session is currently active. If you navigate away, your test will be submitted as-is. Do you want to proceed?");
    if (!confirmLeave) return;
    submitTest(true); // Auto-submit silently
  }

  state.activeView = viewName;
  
  // Hide all views
  document.querySelectorAll('.content-view').forEach(view => {
    view.style.display = 'none';
  });
  
  // Show target view
  const targetView = document.getElementById(`view-${viewName}`);
  if (targetView) targetView.style.display = 'block';
  
  // Update sidebar active states
  document.querySelectorAll('.menu-item').forEach(item => {
    item.classList.remove('active');
  });
  const activeNavItem = document.getElementById(`nav-${viewName}`);
  if (activeNavItem) activeNavItem.classList.add('active');

  // Trigger page-specific renders
  if (viewName === 'dashboard') {
    renderDashboardStats();
    renderDashboardSheets();
  } else if (viewName === 'bookmarks') {
    renderBookmarks();
  } else if (viewName === 'history') {
    renderHistory();
  } else if (viewName === 'settings') {
    loadSettingsIntoUI();
  }
  
  // Scroll to top
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================
// 3. THEME MANAGEMENT
// ==========================================

function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  saveDataToStorage();
  syncThemeUI();
}

function syncThemeUI() {
  document.documentElement.setAttribute('data-theme', state.settings.theme);
  const themeSwitch = document.getElementById('theme-switch');
  if (themeSwitch) {
    themeSwitch.checked = state.settings.theme === 'light';
  }
}

// ==========================================
// 4. DASHBOARD PAGE
// ==========================================

function renderDashboardStats() {
  const completed = state.history.length;
  
  // Calculate average accuracy
  let avgAccuracy = 0;
  let totalSolved = 0;
  let totalMinutes = 0;
  
  if (completed > 0) {
    let accuracySum = 0;
    state.history.forEach(attempt => {
      accuracySum += attempt.accuracy;
      totalSolved += attempt.totalQuestions;
      totalMinutes += Math.round(attempt.duration / 60);
    });
    avgAccuracy = Math.round(accuracySum / completed);
  }

  document.getElementById('stat-tests-completed').textContent = completed;
  document.getElementById('stat-avg-accuracy').textContent = `${avgAccuracy}%`;
  document.getElementById('stat-questions-solved').textContent = totalSolved;
  document.getElementById('stat-time-spent').textContent = `${totalMinutes}m`;
}

function renderDashboardSheets() {
  const container = document.getElementById('sheets-container');
  if (!container) return;
  
  container.innerHTML = '';
  
  // Generate cards for every subject category in the library
  Object.keys(QUESTIONS_LIBRARY).forEach(key => {
    const sheet = QUESTIONS_LIBRARY[key];
    const card = document.createElement('div');
    card.className = 'sheet-card';
    
    card.innerHTML = `
      <div>
        <span class="sheet-badge">${sheet.questions.length} Questions</span>
        <h3 class="sheet-name">${sheet.title}</h3>
        <p class="sheet-description">${sheet.description}</p>
      </div>
      <div class="sheet-actions">
        <button class="btn btn-secondary" onclick="startTest('${key}', 'practice')">Practice</button>
        <button class="btn btn-primary" onclick="startTest('${key}', 'exam')">Take Exam</button>
      </div>
    `;
    container.appendChild(card);
  });
}

// ==========================================
// 5. TEST PLAYER RUNTIME (PRACTICE / EXAM)
// ==========================================

function startTest(sheetKey, mode) {
  // Clear any existing test active state
  if (state.currentTest && state.currentTest.timerInterval) {
    clearInterval(state.currentTest.timerInterval);
  }

  const sheet = QUESTIONS_LIBRARY[sheetKey];
  let questions = JSON.parse(JSON.stringify(sheet.questions)); // Deep clone questions database

  // Shuffle questions if enabled
  if (state.settings.shuffleQuestions) {
    questions = shuffleArray(questions);
  }

  // Shuffle options if enabled, maintaining correct index references
  if (state.settings.shuffleOptions) {
    questions = questions.map(q => shuffleOptions(q));
  }

  state.currentTest = {
    sheetKey: sheetKey,
    sheetTitle: sheet.title,
    mode: mode,
    questions: questions,
    currentIndex: 0,
    userAnswers: {},  // Key: question ID, Value: selected option index
    flags: new Set(),  // Set of flagged/bookmarked question IDs
    timeLeft: state.settings.timeLimit * 60, // Convert to seconds
    isPaused: false,
    isFinished: false,
    startTime: Date.now(),
    duration: 0,
    timerInterval: null
  };

  // Initialize UI elements
  document.getElementById('test-title-display').textContent = sheet.title;
  document.getElementById('test-mode-badge').textContent = mode === 'practice' ? 'Practice Mode' : 'Exam Mode';
  document.getElementById('test-mode-badge').className = `test-badge ${mode}`;
  
  const timerWrapper = document.getElementById('test-timer-wrapper');
  if (mode === 'practice') {
    timerWrapper.style.display = 'none'; // Hide timer in practice mode
  } else {
    timerWrapper.style.display = 'flex';
    timerWrapper.classList.remove('low-time');
    updateTimerDigits();
    
    // Start interval
    state.currentTest.timerInterval = setInterval(() => {
      if (!state.currentTest.isPaused && !state.currentTest.isFinished) {
        state.currentTest.timeLeft--;
        state.currentTest.duration++;
        updateTimerDigits();
        
        // Check for timeout
        if (state.currentTest.timeLeft <= 0) {
          clearInterval(state.currentTest.timerInterval);
          alert("Time's up! Your exam is being submitted.");
          submitTest(true);
        }
      }
    }, 1000);
  }

  // Update current bookmark state on player start
  updateBookmarkButtonUI();
  
  // Render question layout
  renderQuestion();
  renderQuestionGrid();
  
  // View transition
  switchView('test-player');
}

// Utility: Fisher-Yates shuffle
function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

// Shuffles MCQ options while adjusting answerIndex correctly
function shuffleOptions(question) {
  const options = [...question.options];
  const correctText = options[question.answerIndex];
  
  // Shuffle options list
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  
  // Find new correct answer index
  const newAnswerIndex = options.indexOf(correctText);
  return {
    ...question,
    options: options,
    answerIndex: newAnswerIndex
  };
}

function updateTimerDigits() {
  const digits = document.getElementById('test-timer-digits');
  if (!digits || !state.currentTest) return;
  
  const minutes = Math.floor(state.currentTest.timeLeft / 60);
  const seconds = state.currentTest.timeLeft % 60;
  
  digits.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  
  // Add pulse class when under 2 minutes (120s)
  const timerWrapper = document.getElementById('test-timer-wrapper');
  if (state.currentTest.timeLeft <= 120) {
    timerWrapper.classList.add('low-time');
  }
}

function renderQuestion() {
  const test = state.currentTest;
  if (!test) return;
  
  const question = test.questions[test.currentIndex];
  
  // Update question index labels
  document.getElementById('question-index-display').textContent = `Question ${test.currentIndex + 1} of ${test.questions.length}`;
  document.getElementById('question-text-display').innerHTML = question.question.replace(/\n/g, '<br>');
  
  // Render progress bar
  const progressPercent = ((test.currentIndex + 1) / test.questions.length) * 100;
  document.getElementById('test-progress-fill').style.width = `${progressPercent}%`;
  
  // Render options list
  const optionsContainer = document.getElementById('options-cards-list');
  optionsContainer.innerHTML = '';
  
  const savedAnswer = test.userAnswers[question.id];
  const hasBeenAnswered = savedAnswer !== undefined;

  question.options.forEach((option, index) => {
    const card = document.createElement('div');
    card.className = 'option-card';
    card.dataset.index = index;
    
    const letter = String.fromCharCode(65 + index); // A, B, C, D
    card.innerHTML = `
      <div class="option-letter">${letter}</div>
      <div class="option-text">${option}</div>
      <span class="option-shortcut">Key ${index + 1}</span>
    `;

    // Apply styles depending on state and practice/exam mode
    if (test.mode === 'practice') {
      if (hasBeenAnswered) {
        if (index === question.answerIndex) {
          card.classList.add('correct');
        } else if (index === savedAnswer) {
          card.classList.add('incorrect');
        }
        card.style.cursor = 'default';
      } else {
        card.onclick = () => selectOption(index);
      }
    } else { // Exam mode
      if (savedAnswer === index) {
        card.classList.add('selected');
      }
      card.onclick = () => selectOption(index);
    }
    
    optionsContainer.appendChild(card);
  });

  // Render practice feedback card
  const feedbackCard = document.getElementById('practice-feedback-card');
  if (test.mode === 'practice' && hasBeenAnswered) {
    feedbackCard.style.display = 'block';
    const isCorrect = savedAnswer === question.answerIndex;
    
    feedbackCard.className = `feedback-card ${isCorrect ? 'correct-feedback' : 'incorrect-feedback'}`;
    document.getElementById('feedback-status-text').textContent = isCorrect ? 'Correct!' : 'Incorrect';
    
    // Set SVG icon inside feedback box
    const feedbackIcon = document.getElementById('feedback-icon');
    if (isCorrect) {
      feedbackIcon.innerHTML = `<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>`;
    } else {
      feedbackIcon.innerHTML = `<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>`;
    }
    document.getElementById('feedback-explanation-text').innerHTML = question.explanation || 'No details provided.';
  } else {
    feedbackCard.style.display = 'none';
  }

  // Update navigation button states
  document.getElementById('btn-prev-question').disabled = test.currentIndex === 0;
  
  const nextBtn = document.getElementById('btn-next-question');
  if (test.currentIndex === test.questions.length - 1) {
    nextBtn.innerHTML = `Finish Test <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon"><path d="M5 12h14M12 5l7 7-7 7"/></svg>`;
  } else {
    nextBtn.innerHTML = `Next <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon"><polyline points="9 18 15 12 9 6"/></svg>`;
  }

  // Sync bookmark toggle UI
  updateBookmarkButtonUI();
}

function selectOption(index) {
  const test = state.currentTest;
  if (!test || test.isFinished) return;
  
  const question = test.questions[test.currentIndex];
  test.userAnswers[question.id] = index;
  
  // Re-render UI
  renderQuestion();
  renderQuestionGrid();
}

function prevQuestion() {
  if (!state.currentTest || state.currentTest.currentIndex === 0) return;
  state.currentTest.currentIndex--;
  renderQuestion();
}

function nextQuestion() {
  const test = state.currentTest;
  if (!test) return;
  
  if (test.currentIndex === test.questions.length - 1) {
    confirmSubmitTest();
  } else {
    test.currentIndex++;
    renderQuestion();
  }
}

// Side Question Navigation Grid
function renderQuestionGrid() {
  const container = document.getElementById('question-grid-container');
  if (!container || !state.currentTest) return;
  
  container.innerHTML = '';
  const test = state.currentTest;

  test.questions.forEach((q, index) => {
    const btn = document.createElement('div');
    btn.className = 'grid-num';
    btn.textContent = index + 1;
    
    // Add conditional classes based on answer status
    if (index === test.currentIndex) {
      btn.classList.add('current');
    }
    
    if (test.userAnswers[q.id] !== undefined) {
      btn.classList.add('answered');
    }
    
    // Check if bookmarked
    const isBookmarked = state.bookmarks.some(b => b.question.id === q.id);
    if (isBookmarked) {
      btn.classList.add('flagged');
    }
    
    btn.onclick = () => {
      test.currentIndex = index;
      renderQuestion();
    };
    
    container.appendChild(btn);
  });
}

// ==========================================
// 6. BOOKMARK MANAGEMENT
// ==========================================

function toggleCurrentBookmark() {
  const test = state.currentTest;
  if (!test) return;
  
  const question = test.questions[test.currentIndex];
  const bookmarkIdx = state.bookmarks.findIndex(b => b.question.id === question.id);
  
  if (bookmarkIdx > -1) {
    // Remove bookmark
    state.bookmarks.splice(bookmarkIdx, 1);
  } else {
    // Add bookmark
    state.bookmarks.push({
      sheetKey: test.sheetKey,
      question: question
    });
  }
  
  saveDataToStorage();
  updateBookmarkButtonUI();
  renderQuestionGrid();
}

function updateBookmarkButtonUI() {
  const btn = document.getElementById('btn-bookmark-question');
  const text = document.getElementById('bookmark-btn-text');
  if (!btn || !state.currentTest) return;
  
  const question = state.currentTest.questions[state.currentTest.currentIndex];
  const isBookmarked = state.bookmarks.some(b => b.question.id === question.id);
  
  if (isBookmarked) {
    btn.classList.add('active');
    text.textContent = 'Bookmarked';
  } else {
    btn.classList.remove('active');
    text.textContent = 'Bookmark';
  }
}

// Render Bookmarks View
function renderBookmarks() {
  const container = document.getElementById('bookmarks-container');
  const practiceBtn = document.getElementById('btn-practice-bookmarks');
  if (!container) return;
  
  if (state.bookmarks.length === 0) {
    practiceBtn.disabled = true;
    container.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="empty-icon">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
        </svg>
        <h3>No Bookmarked Questions Yet</h3>
        <p>During a test, click the bookmark button next to a question to save it here for later review.</p>
      </div>
    `;
    return;
  }
  
  practiceBtn.disabled = false;
  container.innerHTML = '';
  
  state.bookmarks.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'bookmark-card';
    
    const sheetTitle = QUESTIONS_LIBRARY[item.sheetKey]?.title || "Syllabus";
    
    card.innerHTML = `
      <div class="bookmark-card-left">
        <span class="bookmark-meta">${sheetTitle}</span>
        <h4 class="bookmark-q-text">${item.question.question.replace(/\n/g, '<br>')}</h4>
        <div class="bookmark-answer">Correct Answer: <strong>${item.question.options[item.question.answerIndex]}</strong></div>
      </div>
      <button class="btn btn-danger btn-icon-only" onclick="removeBookmarkByIndex(${index})" title="Remove Bookmark">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon">
          <polyline points="3 6 5 6 21 6"/>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
        </svg>
      </button>
    `;
    container.appendChild(card);
  });
}

function removeBookmarkByIndex(index) {
  state.bookmarks.splice(index, 1);
  saveDataToStorage();
  renderBookmarks();
}

function startPracticeBookmarks() {
  if (state.bookmarks.length === 0) return;
  
  // Build a custom category for bookmarked questions
  const bookmarkQuestions = state.bookmarks.map(b => b.question);
  
  // Register temporary library target
  QUESTIONS_LIBRARY["temp_bookmarks"] = {
    title: "Bookmarked Questions Practice",
    description: "Session containing your saved bookmarks.",
    questions: bookmarkQuestions
  };
  
  startTest("temp_bookmarks", "practice");
}

// ==========================================
// 7. TIMER CONTROL & MODALS
// ==========================================

function togglePauseTest() {
  if (!state.currentTest) return;
  
  state.currentTest.isPaused = !state.currentTest.isPaused;
  const overlay = document.getElementById('pause-modal-overlay');
  
  if (state.currentTest.isPaused) {
    overlay.classList.add('active');
  } else {
    overlay.classList.remove('active');
  }
}

function confirmSubmitTest() {
  if (!state.currentTest) return;
  
  // Count unanswered
  const total = state.currentTest.questions.length;
  const answered = Object.keys(state.currentTest.userAnswers).length;
  const unanswered = total - answered;
  
  const msg = document.getElementById('confirm-submit-message');
  if (unanswered > 0) {
    msg.innerHTML = `You have answered <strong>${answered}</strong> of <strong>${total}</strong> questions. <br><span class="red-text" style="font-weight:600;">Warning: ${unanswered} question(s) will be marked incorrect.</span>`;
  } else {
    msg.innerHTML = "You have answered all questions. Are you ready to submit and calculate your score?";
  }
  
  document.getElementById('confirm-modal-overlay').classList.add('active');
}

function closeSubmitModal() {
  document.getElementById('confirm-modal-overlay').classList.remove('active');
}

// ==========================================
// 8. GRADING & PERFORMANCE METRICS
// ==========================================

function submitTest(silent = false) {
  closeSubmitModal();
  const test = state.currentTest;
  if (!test || test.isFinished) return;
  
  test.isFinished = true;
  if (test.timerInterval) clearInterval(test.timerInterval);
  
  // Calculate scoring
  let correctCount = 0;
  test.questions.forEach(q => {
    const userAns = test.userAnswers[q.id];
    if (userAns === q.answerIndex) {
      correctCount++;
    }
  });
  
  const totalQ = test.questions.length;
  const scorePercent = totalQ > 0 ? Math.round((correctCount / totalQ) * 100) : 0;
  
  const duration = test.mode === 'practice' ? Math.round((Date.now() - test.startTime) / 1000) : test.duration;
  
  // Save attempt to history log if not the temp bookmark runner
  if (test.sheetKey !== 'temp_bookmarks') {
    state.history.unshift({
      date: new Date().toLocaleString(),
      sheetKey: test.sheetKey,
      sheetTitle: test.sheetTitle,
      mode: test.mode,
      score: correctCount,
      totalQuestions: totalQ,
      accuracy: scorePercent,
      duration: duration,
      userAnswers: test.userAnswers,
      questions: test.questions // Save questions sequence for exact review (accounts for shuffles)
    });
    saveDataToStorage();
  }
  
  if (!silent) {
    showTestResults(correctCount, totalQ, scorePercent, duration, test.questions, test.userAnswers);
  } else {
    state.currentTest = null;
    switchView('dashboard');
  }
}

function showTestResults(correct, total, percent, seconds, questions, answers) {
  switchView('result-analytics');
  
  // Format score ring
  document.getElementById('results-score-percent').textContent = `${percent}%`;
  document.getElementById('results-score-fraction').textContent = `${correct}/${total} Correct`;
  
  // Update progress stroke offset (dasharray is 314.16 for r=50)
  const offset = 314.16 - (314.16 * percent) / 100;
  document.getElementById('results-ring-progress').style.strokeDashoffset = offset;
  
  // Render feedback titles
  const perfTitle = document.getElementById('results-perf-title');
  const perfMsg = document.getElementById('results-perf-message');
  
  if (percent >= 90) {
    perfTitle.textContent = "Excellent Performance! 🏆";
    perfMsg.textContent = "Outstanding accuracy! You have fully mastered this section.";
    perfTitle.style.color = "var(--success)";
  } else if (percent >= 75) {
    perfTitle.textContent = "Great Progress! 👍";
    perfMsg.textContent = "A strong performance. Just a little more review to get a perfect score.";
    perfTitle.style.color = "var(--info)";
  } else if (percent >= 50) {
    perfTitle.textContent = "Keep Practicing 🎯";
    perfMsg.textContent = "Good effort, but some concepts need revision. Check your mistakes below.";
    perfTitle.style.color = "var(--warning)";
  } else {
    perfTitle.textContent = "Focus Required 📚";
    perfMsg.textContent = "We recommend reviewing the syllabus definitions and retrying in Practice Mode.";
    perfTitle.style.color = "var(--error)";
  }

  // Format stats boxes
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  document.getElementById('results-time-spent').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  document.getElementById('results-total-q').textContent = total;
  document.getElementById('results-correct-q').textContent = correct;
  document.getElementById('results-incorrect-q').textContent = total - correct;
  
  // Render detailed review list
  const listContainer = document.getElementById('results-detailed-review-list');
  listContainer.innerHTML = '';
  
  questions.forEach((q, qIndex) => {
    const card = document.createElement('div');
    const userAns = answers[q.id];
    const isCorrect = userAns === q.answerIndex;
    const isSkipped = userAns === undefined;
    
    let statusClass = 'correct-card';
    let statusText = 'Correct';
    if (isSkipped) {
      statusClass = 'skipped-card';
      statusText = 'Skipped';
    } else if (!isCorrect) {
      statusClass = 'incorrect-card';
      statusText = 'Incorrect';
    }
    
    card.className = `review-item-card ${statusClass}`;
    
    // Build options layout
    let optionsHtml = '';
    q.options.forEach((opt, optIndex) => {
      let optClass = '';
      if (optIndex === q.answerIndex) {
        optClass = 'correct-choice';
      } else if (optIndex === userAns && !isCorrect) {
        optClass = 'user-incorrect-choice';
      }
      optionsHtml += `<div class="review-option ${optClass}"><strong>${String.fromCharCode(65 + optIndex)}:</strong> ${opt}</div>`;
    });

    card.innerHTML = `
      <div class="review-card-header">
        <span class="question-number-indicator">Question ${qIndex + 1}</span>
        <span class="review-status-pill ${statusText.toLowerCase()}">${statusText}</span>
      </div>
      <div class="review-question">${q.question.replace(/\n/g, '<br>')}</div>
      <div class="review-options-layout">
        ${optionsHtml}
      </div>
      <div class="feedback-explanation" style="background-color: var(--bg-app); padding: 15px; border-radius: var(--radius-sm); border: 1px solid var(--border-color);">
        <strong>Explanation:</strong> ${q.explanation || 'No details provided.'}
      </div>
    `;
    listContainer.appendChild(card);
  });
  
  // Nullify active test sessions
  state.currentTest = null;
}

// ==========================================
// 9. HISTORY MANAGEMENT
// ==========================================

function renderHistory() {
  const tableBody = document.getElementById('history-table-body');
  const emptyState = document.getElementById('history-empty-state');
  if (!tableBody) return;
  
  tableBody.innerHTML = '';
  
  if (state.history.length === 0) {
    emptyState.style.display = 'block';
    return;
  }
  
  emptyState.style.display = 'none';
  
  state.history.forEach((attempt, index) => {
    const row = document.createElement('tr');
    
    const mins = Math.floor(attempt.duration / 60);
    const secs = attempt.duration % 60;
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    
    row.innerHTML = `
      <td>${attempt.date}</td>
      <td style="font-weight: 600;">${attempt.sheetTitle}</td>
      <td><span class="test-badge ${attempt.mode}">${attempt.mode}</span></td>
      <td>${attempt.score}/${attempt.totalQuestions}</td>
      <td style="font-weight: bold; color: ${attempt.accuracy >= 75 ? 'var(--success)' : (attempt.accuracy >= 50 ? 'var(--warning)' : 'var(--error)')}">${attempt.accuracy}%</td>
      <td>${timeStr}</td>
      <td style="text-align: right;">
        <button class="btn btn-secondary" onclick="reviewHistoryAttempt(${index})">Review</button>
      </td>
    `;
    tableBody.appendChild(row);
  });
}

function reviewHistoryAttempt(index) {
  const attempt = state.history[index];
  if (!attempt) return;
  
  showTestResults(
    attempt.score,
    attempt.totalQuestions,
    attempt.accuracy,
    attempt.duration,
    attempt.questions,
    attempt.userAnswers
  );
}

function clearAllHistory() {
  if (confirm("Are you sure you want to clear all history records? This will clear your test reports.")) {
    state.history = [];
    saveDataToStorage();
    renderHistory();
  }
}

// ==========================================
// 10. SETTINGS & HARD RESET
// ==========================================

function loadSettingsIntoUI() {
  document.getElementById('settings-time-limit').value = state.settings.timeLimit;
  document.getElementById('settings-shuffle-questions').checked = state.settings.shuffleQuestions;
  document.getElementById('settings-shuffle-options').checked = state.settings.shuffleOptions;
  
  // Attach change event listeners for settings elements
  document.getElementById('settings-time-limit').onchange = (e) => {
    state.settings.timeLimit = Math.max(5, Math.min(180, parseInt(e.target.value) || 20));
    saveDataToStorage();
  };
  document.getElementById('settings-shuffle-questions').onchange = (e) => {
    state.settings.shuffleQuestions = e.target.checked;
    saveDataToStorage();
  };
  document.getElementById('settings-shuffle-options').onchange = (e) => {
    state.settings.shuffleOptions = e.target.checked;
    saveDataToStorage();
  };
}

function factoryReset() {
  if (confirm("🚨 WARNING: This will completely erase all history, progress, analytics, bookmarks, and settings. This cannot be undone. Do you want to proceed?")) {
    localStorage.clear();
    state = {
      activeView: 'dashboard',
      settings: {
        timeLimit: 20,
        shuffleQuestions: true,
        shuffleOptions: true,
        theme: 'dark'
      },
      currentTest: null,
      bookmarks: [],
      history: []
    };
    syncThemeUI();
    saveDataToStorage();
    switchView('dashboard');
    alert("CBT platform has been reset to factory defaults.");
  }
}

// ==========================================
// 11. KEYBOARD CONTROLLER SHORTCUTS
// ==========================================

function setupKeyboardNavigation() {
  document.addEventListener('keydown', (e) => {
    const test = state.currentTest;
    if (!test || test.isPaused || test.isFinished || state.activeView !== 'test-player') return;
    
    // Ignore input events if focusing on a text box (though we don't have text inputs in player)
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;

    // Arrow Left -> Prev Question
    if (e.key === 'ArrowLeft') {
      prevQuestion();
    }
    // Arrow Right -> Next Question
    else if (e.key === 'ArrowRight') {
      nextQuestion();
    }
    // Key A / 1 -> select option 1
    else if (e.key.toLowerCase() === 'a' || e.key === '1') {
      triggerOptionSelect(0);
    }
    // Key B / 2 -> select option 2
    else if (e.key.toLowerCase() === 'b' || e.key === '2') {
      triggerOptionSelect(1);
    }
    // Key C / 3 -> select option 3
    else if (e.key.toLowerCase() === 'c' || e.key === '3') {
      triggerOptionSelect(2);
    }
    // Key D / 4 -> select option 4
    else if (e.key.toLowerCase() === 'd' || e.key === '4') {
      triggerOptionSelect(3);
    }
    // Key F / B -> toggle bookmark
    else if (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'v') {
      toggleCurrentBookmark();
    }
  });
}

function triggerOptionSelect(optionIndex) {
  const test = state.currentTest;
  if (!test) return;
  const question = test.questions[test.currentIndex];
  
  // In practice mode, lock choices once made
  if (test.mode === 'practice' && test.userAnswers[question.id] !== undefined) return;
  
  if (optionIndex < question.options.length) {
    selectOption(optionIndex);
  }
}
