import './styles.css'
import {
  isFirebaseConfigured,
  resolveGoogleRedirect,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
} from './firebaseConfig.js'
import {
  OPENAI_MODEL,
  clearApiKey,
  hasVerifiedApiKey,
  requestChatCompletion,
  verifyApiKey,
} from './openaiService.js'
import {
  buildAuthoringFeedbackPrompt,
  buildChatbotSystemPrompt,
  buildSolvingFeedbackPrompt,
} from './prompts.js'
import { SAMPLE_CAREER_PASSAGE, SAMPLE_PEER_ITEMS } from './samplePeerData.js'
import {
  downloadPassageFile,
  loadApprovedPeerItems,
  loadStudentLab,
  saveStudentLab,
  uploadPassageFile,
} from './studentFirestoreService.js'

const state = {
  user: null,
  activeTab: 'authoring',
  apiVerified: false,
  passageSaved: false,
  pendingFile: null,
  passageFile: null,
  passageInputMode: 'text',
  passageData: {
    careerField: '',
    source: '',
    passage: '',
    analysis: {
      mainIdea: '',
      details: '',
      logic: '',
      evidence: '',
    },
  },
  chatMessages: [],
  isChatBusy: false,
  authoringUnlocked: false,
  timings: {
    chatStartedAt: null,
    chatEndedAt: null,
    chatDurationSeconds: 0,
    authoringStartedAt: null,
    authoringRequestedAt: null,
    authoringDurationSeconds: 0,
  },
  authoredItem: {
    questionType: '',
    question: '',
    sampleAnswer: '',
    evidence: '',
    feedback: '',
    draft: null,
    revision: null,
  },
  peerItems: [...SAMPLE_PEER_ITEMS],
  selectedPeerId: SAMPLE_PEER_ITEMS[0].id,
  peerSolves: {},
  revisionHistory: [],
  reflection: {
    authoring: '',
    solving: '',
    career: '',
    completed: false,
    savedAt: null,
  },
  statuses: {
    passageStatus: 'not_started',
    chatStatus: 'not_started',
    authoringStatus: 'not_started',
    solvingStatus: 'not_started',
    reflectionStatus: 'not_started',
    teacherReviewStatus: 'pending',
  },
  submittedAt: {
    passageSavedAt: null,
    authoringReviewRequestedAt: null,
    authoringSubmittedAt: null,
    solvingSubmittedAt: null,
    solvingRevisedAt: null,
    reflectionSavedAt: null,
  },
}

const $ = (id) => document.getElementById(id)

function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(totalSeconds || 0))
  if (sec < 60) return `${sec}초`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  return rem > 0 ? `${min}분 ${rem}초` : `${min}분`
}

function formatTimeLabel(isoOrMs) {
  if (!isoOrMs) return ''
  const d = new Date(isoOrMs)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function getResolvedCareerField() {
  const selectVal = $('career-select').value
  if (selectVal === '__custom__') {
    return $('career-custom').value.trim()
  }
  return selectVal.trim()
}

function showToast(el, message, isWarn = false) {
  el.textContent = message
  el.classList.toggle('is-warn', isWarn)
  el.hidden = false
}

function setStatusBadge(el, text, variant) {
  el.textContent = text
  el.className = `status-badge status-badge--${variant}`
}

function addRevisionEntry(action, summary, snapshot) {
  state.revisionHistory.push({
    action,
    timestamp: new Date().toISOString(),
    summary,
    snapshot,
  })
}

/* ==========================================================
   시간 계산 및 배지 동기화
   ========================================================== */
function getLiveChatSeconds() {
  if (state.timings.chatEndedAt && state.timings.chatStartedAt) {
    return state.timings.chatDurationSeconds
  }
  if (state.timings.chatStartedAt) {
    return Math.max(0, Math.round((Date.now() - state.timings.chatStartedAt) / 1000))
  }
  return state.timings.chatDurationSeconds || 0
}

function getLiveAuthoringSeconds() {
  if (state.timings.authoringRequestedAt && state.timings.authoringStartedAt) {
    return state.timings.authoringDurationSeconds
  }
  if (state.timings.authoringStartedAt) {
    return Math.max(0, Math.round((Date.now() - state.timings.authoringStartedAt) / 1000))
  }
  return state.timings.authoringDurationSeconds || 0
}

function syncTimingBadges() {
  const chatSec = getLiveChatSeconds()
  const authSec = getLiveAuthoringSeconds()
  const chatText = formatDuration(chatSec)
  const authText = formatDuration(authSec)

  $('chat-duration-badge').textContent = `대화 시간 ${chatText}`
  $('header-chat-time-pill').textContent = `챗봇 대화 ${chatText}`
  $('authoring-duration-badge').textContent = `작성 시간 ${authText}`
  $('header-author-time-pill').textContent = `문항 작성 ${authText}`
}

/* ==========================================================
   Firestore 저장 페이로드 구성 및 저장
   ========================================================== */
function buildFirestorePayload() {
  const latestPassage = collectPassageForm()
  const latestAuthor = collectAuthoringForm()

  return {
    uid: state.user.uid,
    studentName: state.user.displayName || '이름 미등록 학생',
    studentEmail: state.user.email || '',
    careerField: latestPassage.careerField || state.passageData.careerField,
    passageSource: latestPassage.source || state.passageData.source,
    passageInputMode: state.passageInputMode,
    passageText: latestPassage.passage || state.passageData.passage,
    passageFile: state.passageFile || null,
    analysis: {
      mainIdea: latestPassage.analysis.mainIdea || state.passageData.analysis.mainIdea,
      details: latestPassage.analysis.details || state.passageData.analysis.details,
      logic: latestPassage.analysis.logic || state.passageData.analysis.logic,
      evidence: latestPassage.analysis.evidence || state.passageData.analysis.evidence,
    },
    chatMessages: state.chatMessages,
    timings: {
      ...state.timings,
    },
    authoredItem: {
      questionType: latestAuthor.questionType || state.authoredItem.questionType,
      question: latestAuthor.question || state.authoredItem.question,
      sampleAnswer: latestAuthor.sampleAnswer || state.authoredItem.sampleAnswer,
      evidence: latestAuthor.evidence || state.authoredItem.evidence,
      feedback: state.authoredItem.feedback || '',
      draft: state.authoredItem.draft,
      revision: state.authoredItem.revision || latestAuthor,
    },
    peerSolves: state.peerSolves,
    revisionHistory: state.revisionHistory,
    reflection: {
      authoring: $('reflection-authoring').value.trim() || state.reflection.authoring,
      solving: $('reflection-solving').value.trim() || state.reflection.solving,
      career: $('reflection-career').value.trim() || state.reflection.career,
      completed: state.reflection.completed,
      savedAt: state.reflection.savedAt,
    },
    statuses: {
      ...state.statuses,
    },
    submittedAt: {
      ...state.submittedAt,
    },
  }
}

async function persistToFirestore(reasonLabel) {
  if (!state.user) return false
  const badge = $('firebase-sync-badge')
  setStatusBadge(badge, 'Firestore 저장 중...', 'waiting')

  try {
    if (state.pendingFile) {
      state.passageFile = await uploadPassageFile(state.user.uid, state.pendingFile)
      state.pendingFile = null
      renderUploadedFileInfo()
    }

    const payload = buildFirestorePayload()
    await saveStudentLab(state.user.uid, payload)
    const nowLabel = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    setStatusBadge(badge, `${reasonLabel} 저장됨 (${nowLabel})`, 'ready')
    return true
  } catch (error) {
    setStatusBadge(badge, 'Firestore 저장 실패', 'waiting')
    throw error
  }
}

/* ==========================================================
   Google 인증 및 저장 데이터 복원
   ========================================================== */
function hydrateFromFirestore(data) {
  if (!data) return

  if (data.careerField) {
    const careerSelect = $('career-select')
    const hasOption = [...careerSelect.options].some((opt) => opt.value === data.careerField)
    if (hasOption) {
      careerSelect.value = data.careerField
      $('career-custom-group').hidden = true
    } else {
      careerSelect.value = '__custom__'
      $('career-custom-group').hidden = false
      $('career-custom').value = data.careerField
    }
  }

  $('passage-source').value = data.passageSource || ''
  $('passage-text').value = data.passageText || ''
  $('analysis-main-idea').value = data.analysis?.mainIdea || ''
  $('analysis-details').value = data.analysis?.details || ''
  $('analysis-logic').value = data.analysis?.logic || ''
  $('analysis-evidence').value = data.analysis?.evidence || ''

  state.passageFile = data.passageFile || null
  state.passageInputMode = data.passageInputMode || (state.passageFile ? 'file' : 'text')
  renderUploadedFileInfo()

  state.passageData = {
    careerField: data.careerField || '',
    source: data.passageSource || '',
    passage: data.passageText || '',
    analysis: {
      mainIdea: data.analysis?.mainIdea || '',
      details: data.analysis?.details || '',
      logic: data.analysis?.logic || '',
      evidence: data.analysis?.evidence || '',
    },
  }
  state.passageSaved = Boolean(data.passageSource && (data.passageText || data.passageFile))
  if (state.passageSaved) {
    setStatusBadge($('passage-save-badge'), '지문·분석 저장됨', 'ready')
  }

  if (Array.isArray(data.chatMessages)) {
    state.chatMessages = data.chatMessages
    renderChatMessages()
  }

  if (data.timings) {
    state.timings = { ...state.timings, ...data.timings }
  }

  if (data.authoredItem) {
    state.authoredItem = { ...state.authoredItem, ...data.authoredItem }
    $('question-type').value = data.authoredItem.questionType || ''
    $('question-prompt').value = data.authoredItem.question || ''
    $('sample-answer').value = data.authoredItem.sampleAnswer || ''
    $('item-evidence').value = data.authoredItem.evidence || ''

    if (data.authoredItem.feedback) {
      $('author-feedback-panel').hidden = false
      $('author-feedback-body').textContent = data.authoredItem.feedback
    }

    if (
      data.authoredItem.question ||
      data.authoredItem.sampleAnswer ||
      data.timings?.chatEndedAt
    ) {
      state.authoringUnlocked = true
      $('item-authoring-card').hidden = false
    }
  }

  if (data.peerSolves && typeof data.peerSolves === 'object') {
    state.peerSolves = data.peerSolves
  }
  if (Array.isArray(data.revisionHistory)) {
    state.revisionHistory = data.revisionHistory
  }
  if (data.reflection) {
    state.reflection = { ...state.reflection, ...data.reflection }
    $('reflection-authoring').value = state.reflection.authoring || ''
    $('reflection-solving').value = state.reflection.solving || ''
    $('reflection-career').value = state.reflection.career || ''
    if (state.reflection.completed) {
      setStatusBadge($('reflection-status-badge'), '성찰 저장 완료', 'ready')
    }
  }

  if (data.statuses) {
    state.statuses = { ...state.statuses, ...data.statuses }
    if (state.statuses.authoringStatus === 'submitted') {
      setStatusBadge($('author-submit-badge'), '최종 제출 완료 (Firestore 저장됨)', 'ready')
    } else if (state.statuses.authoringStatus === 'review_requested') {
      setStatusBadge($('author-submit-badge'), '검토 요청 완료 (Firestore 저장됨)', 'ready')
    }
  }
  if (data.submittedAt) {
    state.submittedAt = { ...state.submittedAt, ...data.submittedAt }
  }

  syncTimingBadges()
  syncChatShellVisibility()
  renderPeerWorkspace()
}

function initStudentAuth() {
  const loginBtn = $('student-google-login-btn')
  const logoutBtn = $('student-logout-btn')
  const authErrorEl = $('student-auth-error')

  loginBtn.addEventListener('click', async () => {
    loginBtn.disabled = true
    authErrorEl.hidden = true
    try {
      await signInWithGoogle()
    } catch (error) {
      authErrorEl.textContent = error?.message || 'Google 로그인 중 오류가 발생했습니다.'
      authErrorEl.hidden = false
    } finally {
      loginBtn.disabled = false
    }
  })

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true
    try {
      await signOutUser()
    } finally {
      logoutBtn.disabled = false
    }
  })

  if (!isFirebaseConfigured()) {
    $('student-identity-bar').hidden = true
    $('student-workspace-content').hidden = true
    $('student-auth-required').hidden = false
    loginBtn.disabled = true
    authErrorEl.textContent =
      '.env 파일에 Firebase 설정값(VITE_FIREBASE_*)을 입력한 뒤 개발 서버를 다시 시작해 주세요.'
    authErrorEl.hidden = false
    return
  }

  resolveGoogleRedirect().catch(() => {})

  subscribeAuthState(async (user) => {
    state.user = user || null

    if (!user) {
      $('student-identity-bar').hidden = true
      $('student-workspace-content').hidden = true
      $('student-auth-required').hidden = false
      return
    }

    $('student-auth-required').hidden = true
    $('student-identity-bar').hidden = false
    $('student-workspace-content').hidden = false

    const displayName = user.displayName || '이름 미등록 학생'
    $('student-display-name').textContent = displayName
    $('student-display-email').textContent = user.email || 'Google 계정 이메일 없음'
    $('student-avatar-dot').textContent = displayName.trim().charAt(0) || '학'

    try {
      const [savedLab, approvedPeers] = await Promise.all([
        loadStudentLab(user.uid),
        loadApprovedPeerItems(user.uid),
      ])

      if (approvedPeers.length > 0) {
        state.peerItems = [...approvedPeers, ...SAMPLE_PEER_ITEMS]
        state.selectedPeerId = state.peerItems[0].id
      }
      if (savedLab) {
        hydrateFromFirestore(savedLab)
      } else {
        renderPeerWorkspace()
      }
    } catch {
      renderPeerWorkspace()
    }
  })
}

/* ==========================================================
   API Key 관리 (브라우저 메모리 전용)
   ========================================================== */
function syncApiKeyUI() {
  const verified = hasVerifiedApiKey()
  state.apiVerified = verified

  $('api-gate-card').classList.toggle('is-verified', verified)
  $('clear-key-btn').hidden = !verified
  $('verify-key-btn').textContent = verified ? 'API Key 재확인' : 'API Key 확인'

  const statusBadge = $('api-status-badge')
  if (verified) {
    setStatusBadge(statusBadge, `연결됨 (${OPENAI_MODEL} · 메모리 전용)`, 'ready')
  } else {
    setStatusBadge(statusBadge, '미확인 · AI 기능 잠금', 'waiting')
  }

  $('chatbot-locked').hidden = verified
  $('chatbot-panel').hidden = !verified
  $('request-author-review-btn').hidden = !verified

  const peerState = state.peerSolves[state.selectedPeerId]
  const hasInitialSolve = Boolean(peerState?.initialSubmitted)
  $('solve-feedback-locked').hidden = !hasInitialSolve || verified
  $('solve-feedback-panel').hidden = !hasInitialSolve || !verified

  syncChatShellVisibility()
}

function initApiKeyGate() {
  const input = $('openai-key-input')
  const toggleBtn = $('toggle-key-visibility')
  const form = $('api-key-form')
  const clearBtn = $('clear-key-btn')
  const feedbackEl = $('api-feedback-msg')

  toggleBtn.addEventListener('click', () => {
    const isPassword = input.type === 'password'
    input.type = isPassword ? 'text' : 'password'
    toggleBtn.textContent = isPassword ? '숨기기' : '보기'
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const verifyBtn = $('verify-key-btn')
    feedbackEl.hidden = true
    verifyBtn.disabled = true
    verifyBtn.textContent = '확인 중...'

    try {
      const result = await verifyApiKey(input.value)
      feedbackEl.textContent = `API Key가 확인되었습니다. 이제 ${result.model} 기반 Chatbot과 AI 형성 피드백을 사용할 수 있습니다.`
      feedbackEl.className = 'api-feedback-msg is-success'
      feedbackEl.hidden = false
      syncApiKeyUI()
      if (state.passageSaved && state.chatMessages.length === 0) {
        await startInitialChatbotGreeting()
      }
    } catch (error) {
      feedbackEl.textContent = error.message
      feedbackEl.className = 'api-feedback-msg is-error'
      feedbackEl.hidden = false
      syncApiKeyUI()
    } finally {
      verifyBtn.disabled = false
      verifyBtn.textContent = hasVerifiedApiKey() ? 'API Key 재확인' : 'API Key 확인'
    }
  })

  clearBtn.addEventListener('click', () => {
    clearApiKey()
    input.value = ''
    input.type = 'password'
    toggleBtn.textContent = '보기'
    feedbackEl.textContent = '메모리에 보관 중이던 API Key를 지웠습니다. AI 기능이 다시 숨겨집니다.'
    feedbackEl.className = 'api-feedback-msg is-success'
    feedbackEl.hidden = false
    syncApiKeyUI()
  })
}

/* ==========================================================
   활동 탭 전환
   ========================================================== */
function switchTab(tabName) {
  state.activeTab = tabName
  document.querySelectorAll('.session-tab').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName
    btn.classList.toggle('is-active', isActive)
    btn.setAttribute('aria-selected', String(isActive))
  })

  $('panel-authoring').hidden = tabName !== 'authoring'
  $('panel-solving').hidden = tabName !== 'solving'
  $('panel-reflection').hidden = tabName !== 'reflection'

  if (tabName === 'reflection') {
    renderReflectionSummary()
  }
}

function initTabs() {
  document.querySelectorAll('.session-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab))
  })
}

/* ==========================================================
   1단계: 지문 등록(직접 입력 / Storage 업로드) 및 구조 분석
   ========================================================== */
function renderUploadedFileInfo() {
  const infoBox = $('uploaded-file-info')
  const nameEl = $('uploaded-file-name')
  const linkEl = $('uploaded-file-link')

  if (state.pendingFile) {
    infoBox.hidden = false
    const kb = Math.max(1, Math.round(state.pendingFile.size / 1024))
    nameEl.textContent = `업로드 대기 중: ${state.pendingFile.name} (${kb} KB) — 저장 시 Firebase Storage에 업로드됩니다.`
    linkEl.hidden = true
    return
  }

  if (state.passageFile) {
    infoBox.hidden = false
    const kb = Math.max(1, Math.round((state.passageFile.size || 0) / 1024))
    nameEl.textContent = `Storage 저장 완료: ${state.passageFile.name} (${kb} KB) · 경로: ${state.passageFile.storagePath}`
    linkEl.href = '#'
    linkEl.hidden = !state.passageFile.storagePath
    linkEl.onclick = async (event) => {
      event.preventDefault()
      try {
        await downloadPassageFile(state.passageFile.storagePath, state.passageFile.name)
      } catch (error) {
        showToast($('passage-toast'), `파일을 열지 못했습니다: ${error.message}`, true)
      }
    }
    return
  }

  infoBox.hidden = true
}

function collectPassageForm() {
  return {
    careerField: getResolvedCareerField(),
    source: $('passage-source').value.trim(),
    passage: $('passage-text').value.trim(),
    analysis: {
      mainIdea: $('analysis-main-idea').value.trim(),
      details: $('analysis-details').value.trim(),
      logic: $('analysis-logic').value.trim(),
      evidence: $('analysis-evidence').value.trim(),
    },
  }
}

function initPassageSection() {
  const careerSelect = $('career-select')
  const customGroup = $('career-custom-group')
  const fillSampleBtn = $('fill-sample-passage-btn')
  const fileInput = $('passage-file-input')
  const clearFileBtn = $('clear-file-btn')
  const form = $('passage-analysis-form')
  const toastEl = $('passage-toast')

  careerSelect.addEventListener('change', () => {
    customGroup.hidden = careerSelect.value !== '__custom__'
  })

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file) return

    state.pendingFile = file
    renderUploadedFileInfo()

    const isTextFile =
      file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')
    if (isTextFile && !$('passage-text').value.trim()) {
      try {
        const text = await file.text()
        $('passage-text').value = text.trim()
      } catch {
        // 텍스트 읽기 실패 시 파일 업로드만 진행
      }
    }
  })

  clearFileBtn.addEventListener('click', () => {
    state.pendingFile = null
    state.passageFile = null
    fileInput.value = ''
    renderUploadedFileInfo()
  })

  fillSampleBtn.addEventListener('click', () => {
    careerSelect.value = SAMPLE_CAREER_PASSAGE.careerField
    customGroup.hidden = true
    $('passage-source').value = SAMPLE_CAREER_PASSAGE.source
    $('passage-text').value = SAMPLE_CAREER_PASSAGE.passage
    $('analysis-main-idea').value = SAMPLE_CAREER_PASSAGE.analysis.mainIdea
    $('analysis-details').value = SAMPLE_CAREER_PASSAGE.analysis.details
    $('analysis-logic').value = SAMPLE_CAREER_PASSAGE.analysis.logic
    $('analysis-evidence').value = SAMPLE_CAREER_PASSAGE.analysis.evidence
    showToast(toastEl, '연습용 진로 지문과 분석 예시를 채웠습니다. 저장 버튼을 눌러 Firestore에 반영해 주세요.')
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const collected = collectPassageForm()

    if (!collected.careerField) {
      showToast(toastEl, '진로 관심 분야를 선택하거나 직접 입력해 주세요.', true)
      careerSelect.focus()
      return
    }
    if (!collected.source) {
      showToast(toastEl, '지문 출처를 입력해 주세요.', true)
      $('passage-source').focus()
      return
    }
    if (!collected.passage && !state.pendingFile && !state.passageFile) {
      showToast(toastEl, '지문 원문을 직접 입력하거나 지문 파일을 업로드해 주세요.', true)
      return
    }

    const saveBtn = $('save-passage-btn')
    saveBtn.disabled = true
    saveBtn.textContent = '저장 중...'

    try {
      if (state.pendingFile && state.user) {
        state.passageFile = await uploadPassageFile(state.user.uid, state.pendingFile)
        state.pendingFile = null
        fileInput.value = ''
        renderUploadedFileInfo()
      }

      const hasText = Boolean(collected.passage)
      const hasFile = Boolean(state.passageFile)
      state.passageInputMode = hasText && hasFile ? 'text_and_file' : hasFile ? 'file' : 'text'

      state.passageData = collected
      state.passageSaved = true
      state.statuses.passageStatus = 'saved'
      state.submittedAt.passageSavedAt = new Date().toISOString()

      await persistToFirestore('지문·분석')

      setStatusBadge($('passage-save-badge'), '지문·분석 저장됨', 'ready')
      showToast(
        toastEl,
        hasFile
          ? '지문 파일은 Firebase Storage에, 출처·파일 경로·분석 내용은 Firestore에 저장되었습니다.'
          : '지문 원문과 출처·분석 내용이 Firestore에 저장되었습니다.'
      )

      syncChatShellVisibility()
      if (hasVerifiedApiKey() && state.chatMessages.length === 0) {
        await startInitialChatbotGreeting()
      }
    } catch (error) {
      showToast(toastEl, `저장 중 오류가 발생했습니다: ${error.message}`, true)
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = '지문 및 분석 내용 저장하기'
    }
  })
}

/* ==========================================================
   2단계: 지문 이해 Chatbot (무제한 대화 + 시간 측정)
   ========================================================== */
function syncChatShellVisibility() {
  const showShell = hasVerifiedApiKey() && state.passageSaved
  $('chat-need-passage').hidden = state.passageSaved
  $('chat-shell').hidden = !showShell
  $('reset-chat-btn').hidden = !showShell || state.chatMessages.length === 0
}

function renderChatMessages() {
  const container = $('chat-messages')
  container.innerHTML = ''

  state.chatMessages.forEach((msg) => {
    const bubble = document.createElement('div')
    bubble.className = `chat-bubble ${msg.role === 'user' ? 'chat-bubble--user' : 'chat-bubble--bot'}`

    const tag = document.createElement('span')
    tag.className = 'chat-role-tag'
    tag.textContent = msg.role === 'user' ? '나 (학생)' : `AI 학습 튜터 (${OPENAI_MODEL})`

    const body = document.createElement('div')
    body.textContent = msg.content

    bubble.append(tag, body)
    container.appendChild(bubble)
  })

  const userTurns = state.chatMessages.filter((m) => m.role === 'user').length
  $('chat-turn-badge').textContent = `대화 ${userTurns}회`
  $('reset-chat-btn').hidden = !hasVerifiedApiKey() || state.chatMessages.length === 0
  container.scrollTop = container.scrollHeight
}

async function startInitialChatbotGreeting() {
  if (!hasVerifiedApiKey() || !state.passageSaved || state.isChatBusy) return

  state.isChatBusy = true
  const sendBtn = $('send-chat-btn')
  sendBtn.disabled = true

  state.chatMessages = [
    {
      role: 'assistant',
      content: '등록한 지문을 살펴보고 있습니다. 첫 질문을 준비하고 있어요...',
      timestamp: new Date().toISOString(),
    },
  ]
  renderChatMessages()

  try {
    const systemPrompt = buildChatbotSystemPrompt(state.passageData)
    const reply = await requestChatCompletion(
      [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content:
            '지문을 등록했습니다. 제가 이 지문의 핵심 주장과 근거 문장을 스스로 찾을 수 있도록 첫 질문을 해 주세요.',
        },
      ],
      { maxCompletionTokens: 1200 }
    )
    state.chatMessages = [
      { role: 'assistant', content: reply, timestamp: new Date().toISOString() },
    ]
  } catch (error) {
    state.chatMessages = [
      {
        role: 'assistant',
        content: `첫 질문을 불러오는 중 문제가 발생했습니다: ${error.message}`,
        timestamp: new Date().toISOString(),
      },
    ]
  } finally {
    state.isChatBusy = false
    sendBtn.disabled = false
    renderChatMessages()
  }
}

function initChatbotSection() {
  const chatForm = $('chat-form')
  const chatInput = $('chat-input')
  const sendBtn = $('send-chat-btn')
  const resetBtn = $('reset-chat-btn')
  const finishBtn = $('finish-chat-btn')
  const reopenBtn = $('reopen-chat-btn')

  chatForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!hasVerifiedApiKey() || !state.passageSaved || state.isChatBusy) return

    const userText = chatInput.value.trim()
    if (!userText) return

    // 첫 대화 메시지를 보낸 시점 기록
    if (!state.timings.chatStartedAt) {
      state.timings.chatStartedAt = Date.now()
      state.timings.chatEndedAt = null
      state.statuses.chatStatus = 'in_progress'
    }

    chatInput.value = ''
    state.chatMessages.push({
      role: 'user',
      content: userText,
      timestamp: new Date().toISOString(),
    })
    renderChatMessages()
    syncTimingBadges()

    state.isChatBusy = true
    sendBtn.disabled = true
    chatInput.disabled = true

    const systemPrompt = buildChatbotSystemPrompt(state.passageData)
    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...state.chatMessages.map((m) => ({ role: m.role, content: m.content })),
    ]

    try {
      const reply = await requestChatCompletion(apiMessages, { maxCompletionTokens: 1400 })
      state.chatMessages.push({
        role: 'assistant',
        content: reply,
        timestamp: new Date().toISOString(),
      })
    } catch (error) {
      state.chatMessages.push({
        role: 'assistant',
        content: `응답을 생성하지 못했습니다: ${error.message}`,
        timestamp: new Date().toISOString(),
      })
    } finally {
      state.isChatBusy = false
      sendBtn.disabled = false
      chatInput.disabled = false
      chatInput.focus()
      renderChatMessages()
    }
  })

  resetBtn.addEventListener('click', async () => {
    if (state.isChatBusy) return
    state.chatMessages = []
    state.timings.chatStartedAt = null
    state.timings.chatEndedAt = null
    state.timings.chatDurationSeconds = 0
    state.statuses.chatStatus = 'not_started'
    renderChatMessages()
    syncTimingBadges()
    await startInitialChatbotGreeting()
  })

  finishBtn.addEventListener('click', () => {
    const now = Date.now()
    state.timings.chatEndedAt = now
    if (state.timings.chatStartedAt) {
      state.timings.chatDurationSeconds = Math.max(
        0,
        Math.round((now - state.timings.chatStartedAt) / 1000)
      )
    } else {
      state.timings.chatDurationSeconds = 0
    }

    // Chatbot 대화 종료 후 문항 작성 시작 시각 기록
    if (!state.timings.authoringStartedAt) {
      state.timings.authoringStartedAt = now
    }
    state.statuses.chatStatus = 'completed'
    state.authoringUnlocked = true

    syncTimingBadges()
    const authoringCard = $('item-authoring-card')
    authoringCard.hidden = false
    authoringCard.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })

  reopenBtn.addEventListener('click', () => {
    $('chatbot-card-title').scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

/* ==========================================================
   3단계: 서술형 문항·예시 답안 작성, 출제 피드백 및 Firestore 저장
   ========================================================== */
function collectAuthoringForm() {
  return {
    questionType: $('question-type').value.trim(),
    question: $('question-prompt').value.trim(),
    sampleAnswer: $('sample-answer').value.trim(),
    evidence: $('item-evidence').value.trim(),
  }
}

function updateDraftAndRevision(action, summary) {
  const current = collectAuthoringForm()
  const nowIso = new Date().toISOString()

  if (
    !state.authoredItem.draft &&
    (current.question || current.sampleAnswer || current.evidence)
  ) {
    state.authoredItem.draft = { ...current, savedAt: nowIso }
  }
  state.authoredItem.revision = { ...current, savedAt: nowIso }
  state.authoredItem.questionType = current.questionType
  state.authoredItem.question = current.question
  state.authoredItem.sampleAnswer = current.sampleAnswer
  state.authoredItem.evidence = current.evidence

  if (action) {
    addRevisionEntry(action, summary, { ...current })
  }
  return current
}

function initAuthoringSection() {
  const saveDraftBtn = $('save-author-draft-btn')
  const reviewBtn = $('request-author-review-btn')
  const form = $('authoring-form')
  const feedbackPanel = $('author-feedback-panel')
  const feedbackBody = $('author-feedback-body')
  const toastEl = $('author-submit-toast')

  saveDraftBtn.addEventListener('click', () => {
    const current = updateDraftAndRevision('authoring_draft_saved', '서술형 문항 초안/수정본 기록')
    if (!current.question && !current.sampleAnswer) {
      showToast(toastEl, '저장할 질문이나 예시 답안을 먼저 입력해 주세요.', true)
      return
    }
    state.statuses.authoringStatus = 'draft'
    showToast(toastEl, '수정 이력에 현재 문항 내용이 기록되었습니다. (검토 요청 또는 제출 시 Firestore에 저장됩니다.)')
  })

  reviewBtn.addEventListener('click', async () => {
    if (!hasVerifiedApiKey()) {
      showToast(toastEl, '먼저 상단에서 OpenAI API Key를 확인해 주세요.', true)
      return
    }
    if (!state.passageSaved && !$('passage-text').value.trim()) {
      showToast(toastEl, '1단계에서 지문 원문 또는 지문 파일을 먼저 등록해 주세요.', true)
      return
    }

    const current = collectAuthoringForm()
    if (!current.questionType || !current.question || !current.sampleAnswer || !current.evidence) {
      showToast(toastEl, '문항 유형, 질문, 예시 답안, 지문 근거를 모두 작성해 주세요.', true)
      return
    }

    // Chatbot 대화 종료 후 문항 답안 검토 요청까지의 작성 시간 계산
    const now = Date.now()
    state.timings.authoringRequestedAt = now
    if (!state.timings.authoringStartedAt) {
      state.timings.authoringStartedAt = state.timings.chatEndedAt || now
    }
    state.timings.authoringDurationSeconds = Math.max(
      0,
      Math.round((now - state.timings.authoringStartedAt) / 1000)
    )
    syncTimingBadges()

    updateDraftAndRevision('authoring_review_requested', `출제 검토 요청 (${current.questionType})`)

    reviewBtn.disabled = true
    reviewBtn.textContent = '검토 피드백 생성 및 저장 중...'
    feedbackPanel.hidden = false
    feedbackBody.textContent = '문항의 명확성, 지문 근거와의 일치 여부, 예시 답안의 핵심 요소를 점검하고 있습니다...'

    const currentPassage = collectPassageForm()
    try {
      const { systemPrompt, userPrompt } = buildAuthoringFeedbackPrompt({
        careerField: currentPassage.careerField || state.passageData.careerField,
        source: currentPassage.source || state.passageData.source,
        passage: currentPassage.passage || state.passageData.passage || '(지문 파일 업로드됨)',
        analysis: currentPassage.analysis,
        ...current,
      })
      const reply = await requestChatCompletion(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { maxCompletionTokens: 1800 }
      )

      state.authoredItem.feedback = reply
      feedbackBody.textContent = reply

      state.statuses.authoringStatus = 'review_requested'
      if (state.statuses.teacherReviewStatus !== 'approved') {
        state.statuses.teacherReviewStatus = 'pending'
      }
      state.submittedAt.authoringReviewRequestedAt = new Date(now).toISOString()

      await persistToFirestore('검토 요청')
      setStatusBadge($('author-submit-badge'), '검토 요청 완료 (Firestore 저장됨)', 'ready')
      showToast(
        toastEl,
        '출제 단계 형성 피드백이 생성되었으며, 전체 학습 기록이 Firestore에 저장되었습니다.'
      )
    } catch (error) {
      feedbackBody.textContent = `피드백 생성 또는 저장 중 오류가 발생했습니다: ${error.message}`
      showToast(toastEl, error.message, true)
    } finally {
      reviewBtn.disabled = false
      reviewBtn.textContent = '문항 답안 검토 요청'
    }
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const current = updateDraftAndRevision('authoring_final_submitted', '서술형 문항 최종 제출')
    if (!current.questionType || !current.question || !current.sampleAnswer || !current.evidence) {
      showToast(toastEl, '문항 유형, 질문, 예시 답안, 지문 근거를 모두 입력해 주세요.', true)
      return
    }

    const submitBtn = $('submit-author-item-btn')
    submitBtn.disabled = true
    submitBtn.textContent = 'Firestore 저장 중...'

    try {
      state.statuses.authoringStatus = 'submitted'
      if (state.statuses.teacherReviewStatus !== 'approved') {
        state.statuses.teacherReviewStatus = 'pending'
      }
      state.submittedAt.authoringSubmittedAt = new Date().toISOString()

      await persistToFirestore('문항 제출')
      setStatusBadge($('author-submit-badge'), '최종 제출 완료 (Firestore 저장됨)', 'ready')
      showToast(toastEl, '문항과 전체 활동 내역이 Firestore에 저장되었습니다.')
    } catch (error) {
      showToast(toastEl, `Firestore 저장 실패: ${error.message}`, true)
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = '문항 최종 제출 (Firestore 저장)'
    }
  })
}

/* ==========================================================
   4단계: 학우 문항 풀이, 풀이 단계 피드백 및 Firestore 저장
   ========================================================== */
function getSelectedPeerItem() {
  return state.peerItems.find((item) => item.id === state.selectedPeerId) || state.peerItems[0]
}

function getOrCreatePeerProgress(item) {
  if (!state.peerSolves[item.id]) {
    state.peerSolves[item.id] = {
      peerId: item.id,
      peerAuthorLabel: item.authorLabel,
      peerCareerField: item.careerField,
      peerSource: item.source,
      peerQuestion: item.question,
      initialAnswer: '',
      initialEvidence: '',
      solvingFeedback: '',
      revisedAnswer: '',
      revisedEvidence: '',
      initialSubmitted: false,
      finalSubmitted: false,
      submittedAt: null,
      revisedSubmittedAt: null,
      reviewStatus: 'not_started',
    }
  }
  return state.peerSolves[item.id]
}

function renderPeerSelector() {
  const container = $('peer-selector')
  container.innerHTML = ''

  state.peerItems.forEach((item) => {
    const progress = getOrCreatePeerProgress(item)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `peer-choice ${item.id === state.selectedPeerId ? 'is-selected' : ''}`

    const badge = document.createElement('span')
    badge.className = 'pill-badge pill-sage'
    badge.textContent = progress.finalSubmitted
      ? '보완 완료'
      : progress.initialSubmitted
        ? '1차 제출 완료'
        : item.isFirestoreApproved
          ? '교사 승인 학급 문항'
          : item.careerField

    const title = document.createElement('strong')
    title.textContent = `${item.authorLabel} · ${item.careerField}`

    const sub = document.createElement('span')
    sub.textContent = item.source

    button.append(badge, title, sub)
    button.addEventListener('click', () => {
      state.selectedPeerId = item.id
      renderPeerWorkspace()
    })
    container.appendChild(button)
  })
}

function renderPeerWorkspace() {
  renderPeerSelector()

  const item = getSelectedPeerItem()
  const progress = getOrCreatePeerProgress(item)

  $('peer-career-badge').textContent = item.careerField
  $('peer-source-badge').textContent = item.source
  $('peer-passage-box').textContent = item.passage
  $('peer-question-text').textContent = item.question

  $('solve-answer').value = progress.initialAnswer || ''
  $('solve-evidence').value = progress.initialEvidence || ''
  $('solve-revised-answer').value = progress.revisedAnswer || progress.initialAnswer || ''
  $('solve-revised-evidence').value = progress.revisedEvidence || progress.initialEvidence || ''

  $('peer-sample-answer').textContent = item.sampleAnswer
  $('peer-sample-evidence').textContent = item.evidence

  const statusBadge = $('solve-status-badge')
  if (progress.finalSubmitted) {
    setStatusBadge(statusBadge, '보완 답안 저장 완료 (Firestore)', 'ready')
  } else if (progress.initialSubmitted) {
    setStatusBadge(statusBadge, '1차 풀이 제출 완료 · 보완 진행 중', 'waiting')
  } else {
    setStatusBadge(statusBadge, '풀이 전', 'pending')
  }

  $('solve-post-submit').hidden = !progress.initialSubmitted
  $('solve-feedback-locked').hidden = !progress.initialSubmitted || hasVerifiedApiKey()
  $('solve-feedback-panel').hidden = !progress.initialSubmitted || !hasVerifiedApiKey()
  $('solve-feedback-body').textContent =
    progress.solvingFeedback || "우측의 '피드백 다시 요청' 버튼을 누르면 풀이 단계 형성 피드백이 표시됩니다."

  const toastEl = $('solve-final-toast')
  if (progress.finalSubmitted) {
    showToast(toastEl, '보완된 풀이 답안과 수정 이력이 Firestore에 저장되었습니다.')
  } else if (progress.initialSubmitted) {
    showToast(toastEl, '1차 풀이 답안과 지문 근거가 Firestore에 저장되었습니다.')
  } else {
    toastEl.hidden = true
  }
}

async function fetchSolvingFeedback() {
  const item = getSelectedPeerItem()
  const progress = getOrCreatePeerProgress(item)
  if (!hasVerifiedApiKey() || !progress.initialSubmitted) return

  const retryBtn = $('retry-solve-feedback-btn')
  const feedbackBody = $('solve-feedback-body')
  $('solve-feedback-panel').hidden = false
  retryBtn.disabled = true
  retryBtn.textContent = '피드백 생성 중...'
  feedbackBody.textContent = '내 답안에 핵심 내용이 포함되었는지 확인하고, 보완할 지문 근거를 분석하고 있습니다...'

  try {
    const { systemPrompt, userPrompt } = buildSolvingFeedbackPrompt({
      peerItem: item,
      studentAnswer: progress.initialAnswer,
      studentEvidence: progress.initialEvidence,
    })
    const reply = await requestChatCompletion(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { maxCompletionTokens: 1600 }
    )
    progress.solvingFeedback = reply
    feedbackBody.textContent = reply
  } catch (error) {
    feedbackBody.textContent = `풀이 피드백을 불러오지 못했습니다: ${error.message}`
  } finally {
    await persistToFirestore('풀이 답안').catch(() => {})
    retryBtn.disabled = false
    retryBtn.textContent = '피드백 다시 요청'
  }
}

function initSolvingSection() {
  const initialForm = $('solve-initial-form')
  const reviseForm = $('solve-revise-form')
  const retryBtn = $('retry-solve-feedback-btn')
  const submitInitialBtn = $('submit-solve-initial-btn')
  const submitFinalBtn = $('submit-solve-final-btn')
  const toastEl = $('solve-final-toast')

  initialForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    const item = getSelectedPeerItem()
    const progress = getOrCreatePeerProgress(item)

    const ans = $('solve-answer').value.trim()
    const ev = $('solve-evidence').value.trim()
    if (!ans || !ev) return

    const nowIso = new Date().toISOString()
    progress.initialAnswer = ans
    progress.initialEvidence = ev
    progress.initialSubmitted = true
    progress.submittedAt = nowIso
    progress.reviewStatus = 'initial_submitted'
    if (!progress.revisedAnswer) progress.revisedAnswer = ans
    if (!progress.revisedEvidence) progress.revisedEvidence = ev

    state.statuses.solvingStatus = 'initial_submitted'
    state.submittedAt.solvingSubmittedAt = nowIso
    addRevisionEntry('solving_initial_submitted', `학우 문항(${item.authorLabel}) 1차 풀이 제출`, {
      peerId: item.id,
      answer: ans,
      evidence: ev,
    })

    renderPeerWorkspace()

    submitInitialBtn.disabled = true
    submitInitialBtn.textContent = '저장 중...'
    try {
      if (hasVerifiedApiKey()) {
        await fetchSolvingFeedback()
      } else {
        await persistToFirestore('풀이 답안')
      }
      renderPeerWorkspace()
    } catch (error) {
      showToast(toastEl, `Firestore 저장 오류: ${error.message}`, true)
    } finally {
      submitInitialBtn.disabled = false
      submitInitialBtn.textContent = '풀이 답안 제출'
    }
  })

  retryBtn.addEventListener('click', fetchSolvingFeedback)

  reviseForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    const item = getSelectedPeerItem()
    const progress = getOrCreatePeerProgress(item)

    const revAns = $('solve-revised-answer').value.trim()
    const revEv = $('solve-revised-evidence').value.trim()
    if (!revAns || !revEv) return

    const nowIso = new Date().toISOString()
    progress.revisedAnswer = revAns
    progress.revisedEvidence = revEv
    progress.finalSubmitted = true
    progress.revisedSubmittedAt = nowIso
    progress.reviewStatus = 'supplemented_submitted'

    state.statuses.solvingStatus = 'supplemented_submitted'
    state.submittedAt.solvingRevisedAt = nowIso
    addRevisionEntry('solving_revised_submitted', `학우 문항(${item.authorLabel}) 보완 답안 제출`, {
      peerId: item.id,
      revisedAnswer: revAns,
      revisedEvidence: revEv,
    })

    submitFinalBtn.disabled = true
    submitFinalBtn.textContent = 'Firestore 저장 중...'
    try {
      await persistToFirestore('보완 답안')
      renderPeerWorkspace()
    } catch (error) {
      showToast(toastEl, `Firestore 저장 오류: ${error.message}`, true)
    } finally {
      submitFinalBtn.disabled = false
      submitFinalBtn.textContent = '보완 답안 제출 (Firestore 저장)'
    }
  })

  renderPeerWorkspace()
}

/* ==========================================================
   5단계: 학습 과정 성찰
   ========================================================== */
function renderReflectionSummary() {
  $('reflect-q-type').textContent = state.authoredItem.questionType || '미선택'
  $('reflect-draft-q').textContent =
    state.authoredItem.draft?.question || '아직 저장된 초안이 없습니다.'
  $('reflect-rev-q').textContent =
    state.authoredItem.revision?.question || state.authoredItem.question || '아직 작성된 문항이 없습니다.'
  $('reflect-author-fb').textContent = state.authoredItem.feedback
    ? `${state.authoredItem.feedback.slice(0, 140)}...`
    : '아직 출제 검토 피드백 요청 전입니다.'

  const item = getSelectedPeerItem()
  const progress = getOrCreatePeerProgress(item)
  $('reflect-peer-title').textContent = `${item.authorLabel} (${item.careerField})`
  $('reflect-solve-init').textContent = progress.initialAnswer || '제출 전입니다.'
  $('reflect-solve-rev').textContent = progress.revisedAnswer || '보완 전입니다.'
  $('reflect-timings').textContent = `챗봇 대화 ${formatDuration(getLiveChatSeconds())} · 문항 작성 ${formatDuration(getLiveAuthoringSeconds())}`

  const historyList = $('reflect-history-list')
  historyList.innerHTML = ''
  if (state.revisionHistory.length === 0) {
    const li = document.createElement('li')
    li.textContent = '아직 기록된 수정 이력이 없습니다.'
    historyList.appendChild(li)
  } else {
    state.revisionHistory.slice(-8).reverse().forEach((entry) => {
      const li = document.createElement('li')
      li.textContent = `[${formatTimeLabel(entry.timestamp)}] ${entry.summary}`
      historyList.appendChild(li)
    })
  }
}

function initReflectionSection() {
  const form = $('reflection-form')
  const toastEl = $('reflection-toast')
  const saveBtn = $('save-reflection-btn')

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const nowIso = new Date().toISOString()

    state.reflection = {
      authoring: $('reflection-authoring').value.trim(),
      solving: $('reflection-solving').value.trim(),
      career: $('reflection-career').value.trim(),
      completed: true,
      savedAt: nowIso,
    }
    state.statuses.reflectionStatus = 'completed'
    state.submittedAt.reflectionSavedAt = nowIso
    addRevisionEntry('reflection_saved', '학습 과정 성찰 기록 저장', {
      completed: true,
    })

    saveBtn.disabled = true
    saveBtn.textContent = 'Firestore 저장 중...'
    try {
      await persistToFirestore('성찰 기록')
      setStatusBadge($('reflection-status-badge'), '성찰 저장 완료', 'ready')
      showToast(toastEl, '성찰 기록과 수정 이력이 Firestore에 저장되었습니다.')
      renderReflectionSummary()
    } catch (error) {
      showToast(toastEl, `Firestore 저장 실패: ${error.message}`, true)
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = '성찰 기록 저장 (Firestore 반영)'
    }
  })
}

/* ==========================================================
   초기화
   ========================================================== */
document.addEventListener('DOMContentLoaded', () => {
  initStudentAuth()
  initApiKeyGate()
  initTabs()
  initPassageSection()
  initChatbotSection()
  initAuthoringSection()
  initSolvingSection()
  initReflectionSection()
  syncApiKeyUI()
  syncTimingBadges()

  window.setInterval(syncTimingBadges, 1000)
})
