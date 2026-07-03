// CBT Study Platform Core Runtime Engine (Hierarchical Edition)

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
// 4. DASHBOARD PAGE (Grouped by Subject -> PDF)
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
  
  // Iterate over each Subject in the Catalog
  Object.keys(CBT_CATALOG).forEach(subject => {
    const pdfs = CBT_CATALOG[subject];
    
    // Subject Section Header
    const subjectSection = document.createElement('div');
    subjectSection.className = 'subject-section';
    subjectSection.innerHTML = `<h3 class="subject-header-title">${subject}</h3>`;
    
    const pdfGrid = document.createElement('div');
    pdfGrid.className = 'pdf-grid';
    
    // Generate card for each PDF source under this Subject
    pdfs.forEach(pdf => {
      const card = document.createElement('div');
      card.className = 'pdf-group-card';
      
      let sheetsHtml = '';
      pdf.sheets.forEach(sheet => {
        sheetsHtml += `
          <div class="sheet-row">
            <div class="sheet-info">
              <span class="sheet-badge-pill">${sheet.qCount} Questions</span>
              <div class="sheet-row-title">${sheet.title}</div>
              <div class="sheet-row-desc">${sheet.description}</div>
            </div>
            <div class="sheet-row-actions">
              <button class="btn btn-secondary btn-sm" onclick="initiateSession('${pdf.id}', '${sheet.key}', 'practice')">Practice</button>
              <button class="btn btn-primary btn-sm" onclick="initiateSession('${pdf.id}', '${sheet.key}', 'exam')">Take Exam</button>
            </div>
          </div>
        `;
      });
      
      card.innerHTML = `
        <div class="pdf-card-header">
          <div class="pdf-card-header-left">
            <h4 class="pdf-card-title">${pdf.pdfTitle}</h4>
            <span class="pdf-card-sub">Source PDF Document</span>
          </div>
          <a href="${pdf.pdfPath}" download="${pdf.pdfFilename}" class="btn btn-secondary btn-sm btn-pdf-download" title="Download original source PDF">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>
            </svg>
            Source PDF
          </a>
        </div>
        <div class="sheets-list-container">
          ${sheetsHtml}
        </div>
      `;
      pdfGrid.appendChild(card);
    });
    
    subjectSection.appendChild(pdfGrid);
    container.appendChild(subjectSection);
  });
}

// ==========================================
// 5. DYNAMIC DATA LOADING ENGINE
// ==========================================

function loadQuestionSheet(pdfId, dataPath, callback) {
  // If the library sheet is already loaded, proceed immediately
  if (window.QUESTIONS_DB && window.QUESTIONS_DB[pdfId]) {
    callback();
    return;
  }
  
  // Inject script element dynamically (Offline-safe dynamic import)
  const script = document.createElement('script');
  script.src = dataPath;
  script.onload = () => {
    console.log(`Successfully loaded question sheet dynamically: ${pdfId}`);
    callback();
  };
  script.onerror = () => {
    alert(`Failed to load the questions data sheet.\nVerify that questions.js exists at:\n${dataPath}`);
  };
  document.head.appendChild(script);
}

// Handler triggered from UI buttons
function initiateSession(pdfId, sheetKey, mode) {
  // Find PDF metadata from Catalog to resolve dataPath
  let targetPdf = null;
  Object.keys(CBT_CATALOG).forEach(subject => {
    const match = CBT_CATALOG[subject].find(p => p.id === pdfId);
    if (match) targetPdf = match;
  });
  
  if (!targetPdf) {
    alert("Subject catalog entry not found.");
    return;
  }
  
  // Dynamically load script and then start the test player session
  loadQuestionSheet(pdfId, targetPdf.dataPath, () => {
    const sheetQuestions = window.QUESTIONS_DB[pdfId][sheetKey].questions;
    const sheetTitle = targetPdf.sheets.find(s => s.key === sheetKey).title;
    
    startTestSession(pdfId, sheetKey, sheetTitle, sheetQuestions, mode);
  });
}

// ==========================================
// 6. TEST PLAYER ENGINE
// ==========================================

function startTestSession(pdfId, sheetKey, sheetTitle, rawQuestions, mode) {
  // Clear any existing timer active state
  if (state.currentTest && state.currentTest.timerInterval) {
    clearInterval(state.currentTest.timerInterval);
  }

  let questions = JSON.parse(JSON.stringify(rawQuestions)); // Deep clone questions

  // Shuffle questions if enabled
  if (state.settings.shuffleQuestions) {
    questions = shuffleArray(questions);
  }

  // Shuffle options if enabled
  if (state.settings.shuffleOptions) {
    questions = questions.map(q => shuffleOptions(q));
  }

  state.currentTest = {
    pdfId: pdfId,
    sheetKey: sheetKey,
    sheetTitle: sheetTitle,
    mode: mode,
    questions: questions,
    currentIndex: 0,
    userAnswers: {},  // Key: question ID, Value: selected option index
    flags: new Set(),
    timeLeft: state.settings.timeLimit * 60, // Convert to seconds
    isPaused: false,
    isFinished: false,
    startTime: Date.now(),
    duration: 0,
    timerInterval: null
  };

  // Initialize Player UI
  document.getElementById('test-title-display').textContent = sheetTitle;
  document.getElementById('test-mode-badge').textContent = mode === 'practice' ? 'Practice Mode' : 'Exam Mode';
  document.getElementById('test-mode-badge').className = `test-badge ${mode}`;
  
  const timerWrapper = document.getElementById('test-timer-wrapper');
  if (mode === 'practice') {
    timerWrapper.style.display = 'none';
  } else {
    timerWrapper.style.display = 'flex';
    timerWrapper.classList.remove('low-time');
    updateTimerDigits();
    
    state.currentTest.timerInterval = setInterval(() => {
      if (!state.currentTest.isPaused && !state.currentTest.isFinished) {
        state.currentTest.timeLeft--;
        state.currentTest.duration++;
        updateTimerDigits();
        
        if (state.currentTest.timeLeft <= 0) {
          clearInterval(state.currentTest.timerInterval);
          alert("Time is up! Your test has been submitted automatically.");
          submitTest(true);
        }
      }
    }, 1000);
  }

  updateBookmarkButtonUI();
  renderQuestion();
  renderQuestionGrid();
  
  // Transition to test player view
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

// Shuffles options while adjusting answerIndex correctly
function shuffleOptions(question) {
  const options = [...question.options];
  const correctText = options[question.answerIndex];
  
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  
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
  
  const timerWrapper = document.getElementById('test-timer-wrapper');
  if (state.currentTest.timeLeft <= 120) {
    timerWrapper.classList.add('low-time');
  }
}

function renderQuestion() {
  const test = state.currentTest;
  if (!test) return;
  
  const question = test.questions[test.currentIndex];
  
  document.getElementById('question-index-display').textContent = `Question ${test.currentIndex + 1} of ${test.questions.length}`;
  document.getElementById('question-text-display').innerHTML = question.question.replace(/\n/g, '<br>');
  
  const progressPercent = ((test.currentIndex + 1) / test.questions.length) * 100;
  document.getElementById('test-progress-fill').style.width = `${progressPercent}%`;
  
  const optionsContainer = document.getElementById('options-cards-list');
  optionsContainer.innerHTML = '';
  
  const savedAnswer = test.userAnswers[question.id];
  const hasBeenAnswered = savedAnswer !== undefined;

  question.options.forEach((option, index) => {
    const card = document.createElement('div');
    card.className = 'option-card';
    card.dataset.index = index;
    
    const letter = String.fromCharCode(65 + index);
    card.innerHTML = `
      <div class="option-letter">${letter}</div>
      <div class="option-text">${option}</div>
      <span class="option-shortcut">Key ${index + 1}</span>
    `;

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

  const feedbackCard = document.getElementById('practice-feedback-card');
  if (test.mode === 'practice' && hasBeenAnswered) {
    feedbackCard.style.display = 'block';
    const isCorrect = savedAnswer === question.answerIndex;
    
    feedbackCard.className = `feedback-card ${isCorrect ? 'correct-feedback' : 'incorrect-feedback'}`;
    document.getElementById('feedback-status-text').textContent = isCorrect ? 'Correct!' : 'Incorrect';
    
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

  document.getElementById('btn-prev-question').disabled = test.currentIndex === 0;
  
  const nextBtn = document.getElementById('btn-next-question');
  if (test.currentIndex === test.questions.length - 1) {
    nextBtn.innerHTML = `Finish Test <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon"><path d="M5 12h14M12 5l7 7-7 7"/></svg>`;
  } else {
    nextBtn.innerHTML = `Next <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon"><polyline points="9 18 15 12 9 6"/></svg>`;
  }

  updateBookmarkButtonUI();
}

function selectOption(index) {
  const test = state.currentTest;
  if (!test || test.isFinished) return;
  
  const question = test.questions[test.currentIndex];
  test.userAnswers[question.id] = index;
  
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

function renderQuestionGrid() {
  const container = document.getElementById('question-grid-container');
  if (!container || !state.currentTest) return;
  
  container.innerHTML = '';
  const test = state.currentTest;

  test.questions.forEach((q, index) => {
    const btn = document.createElement('div');
    btn.className = 'grid-num';
    btn.textContent = index + 1;
    
    if (index === test.currentIndex) {
      btn.classList.add('current');
    }
    
    if (test.userAnswers[q.id] !== undefined) {
      btn.classList.add('answered');
    }
    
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
// 7. BOOKMARKS MANAGEMENT
// ==========================================

function toggleCurrentBookmark() {
  const test = state.currentTest;
  if (!test) return;
  
  const question = test.questions[test.currentIndex];
  const bookmarkIdx = state.bookmarks.findIndex(b => b.question.id === question.id);
  
  if (bookmarkIdx > -1) {
    state.bookmarks.splice(bookmarkIdx, 1);
  } else {
    state.bookmarks.push({
      pdfId: test.pdfId,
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
    
    // Attempt to locate PDF name from catalog mapping
    let pdfTitle = "Syllabus";
    Object.keys(CBT_CATALOG).forEach(subject => {
      const match = CBT_CATALOG[subject].find(p => p.id === item.pdfId);
      if (match) pdfTitle = match.pdfTitle;
    });
    
    card.innerHTML = `
      <div class="bookmark-card-left">
        <span class="bookmark-meta">${pdfTitle}</span>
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
  
  const bookmarkQuestions = state.bookmarks.map(b => b.question);
  
  // Inject dynamic temporary holder
  if (!window.QUESTIONS_DB) window.QUESTIONS_DB = {};
  window.QUESTIONS_DB["temp_bookmarks"] = {
    "temp_sheets": {
      "questions": bookmarkQuestions
    }
  };
  
  startTestSession("temp_bookmarks", "temp_sheets", "Bookmarked Questions Practice", bookmarkQuestions, "practice");
}

// ==========================================
// 8. TEST TIMER CONTROLS & MODALS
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
// 9. SCORING & REPORT SUMMARY
// ==========================================

function submitTest(silent = false) {
  closeSubmitModal();
  const test = state.currentTest;
  if (!test || test.isFinished) return;
  
  test.isFinished = true;
  if (test.timerInterval) clearInterval(test.timerInterval);
  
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
  
  if (test.pdfId !== 'temp_bookmarks') {
    state.history.unshift({
      date: new Date().toLocaleString(),
      pdfId: test.pdfId,
      sheetKey: test.sheetKey,
      sheetTitle: test.sheetTitle,
      mode: test.mode,
      score: correctCount,
      totalQuestions: totalQ,
      accuracy: scorePercent,
      duration: duration,
      userAnswers: test.userAnswers,
      questions: test.questions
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
  
  document.getElementById('results-score-percent').textContent = `${percent}%`;
  document.getElementById('results-score-fraction').textContent = `${correct}/${total} Correct`;
  
  const offset = 314.16 - (314.16 * percent) / 100;
  document.getElementById('results-ring-progress').style.strokeDashoffset = offset;
  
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

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  document.getElementById('results-time-spent').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  document.getElementById('results-total-q').textContent = total;
  document.getElementById('results-correct-q').textContent = correct;
  document.getElementById('results-incorrect-q').textContent = total - correct;
  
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
  
  state.currentTest = null;
}

// ==========================================
// 10. HISTORY MANAGEMENT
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
  if (confirm("Are you sure you want to clear all history records?")) {
    state.history = [];
    saveDataToStorage();
    renderHistory();
  }
}

// ==========================================
// 11. SETTINGS & FACTORY RESET
// ==========================================

function loadSettingsIntoUI() {
  document.getElementById('settings-time-limit').value = state.settings.timeLimit;
  document.getElementById('settings-shuffle-questions').checked = state.settings.shuffleQuestions;
  document.getElementById('settings-shuffle-options').checked = state.settings.shuffleOptions;
  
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
  if (confirm("🚨 WARNING: This will completely erase all history, progress, analytics, bookmarks, and settings. Do you want to proceed?")) {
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
// 12. KEYBOARD CONTROLLER SHORTCUTS
// ==========================================

function setupKeyboardNavigation() {
  document.addEventListener('keydown', (e) => {
    const test = state.currentTest;
    if (!test || test.isPaused || test.isFinished || state.activeView !== 'test-player') return;
    
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;

    if (e.key === 'ArrowLeft') {
      prevQuestion();
    }
    else if (e.key === 'ArrowRight') {
      nextQuestion();
    }
    else if (e.key.toLowerCase() === 'a' || e.key === '1') {
      triggerOptionSelect(0);
    }
    else if (e.key.toLowerCase() === 'b' || e.key === '2') {
      triggerOptionSelect(1);
    }
    else if (e.key.toLowerCase() === 'c' || e.key === '3') {
      triggerOptionSelect(2);
    }
    else if (e.key.toLowerCase() === 'd' || e.key === '4') {
      triggerOptionSelect(3);
    }
    else if (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'v') {
      toggleCurrentBookmark();
    }
  });
}

function triggerOptionSelect(optionIndex) {
  const test = state.currentTest;
  if (!test) return;
  const question = test.questions[test.currentIndex];
  
  if (test.mode === 'practice' && test.userAnswers[question.id] !== undefined) return;
  
  if (optionIndex < question.options.length) {
    selectOption(optionIndex);
  }
}
