import './styles.css'
import {
  isAdminUser,
  isFirebaseConfigured,
  resolveGoogleRedirect,
  signOutUser,
  subscribeAuthState,
} from './firebaseConfig.js'
import {
  downloadPassageFile,
  deleteStudentActivity,
  loadAllStudentLabs,
  saveStudentClass,
  saveTeacherReview,
} from './studentFirestoreService.js'
import { SAMPLE_CAREER_PASSAGE, SAMPLE_PEER_ITEMS } from './samplePeerData.js'

const $ = (id) => document.getElementById(id)
const activityTypeLabels = {
  authoring: '문항 제작',
  review: '문항 검토 요청',
  solving: '학우 문항 풀이',
  other: '학습 활동',
}
const reviewLabels = {
  pending: '검토 대기',
  approved: '공개 승인',
  revision_requested: '보완 요청',
}

const state = {
  user: null,
  isSampleFallback: false,
  labs: [],
  activities: [],
  selectedDates: new Set(),
  selectedActivityId: null,
  loading: false,
}

function buildFallbackSampleLabs() {
  const now = Date.now()
  const classNames = ['3학년 2반', '3학년 3반', '3학년 4반', '3학년 5반']
  const sampleStudents = ['이서윤', '박민준', '김하은', '정우진', '최서연', '윤지호']
  const baseItems = [
    {
      careerField: SAMPLE_CAREER_PASSAGE.careerField,
      source: SAMPLE_CAREER_PASSAGE.source,
      passage: SAMPLE_CAREER_PASSAGE.passage,
      analysis: SAMPLE_CAREER_PASSAGE.analysis,
      questionType: '논리적 관계·인과 분석 서술형',
      question:
        'Why should instructors explain the principles behind physical activities instead of only giving directions?',
      sampleAnswer:
        'Understanding the principles helps participants grasp how activities improve performance and take fuller ownership of their own development.',
      evidence: SAMPLE_CAREER_PASSAGE.analysis.evidence,
    },
    ...SAMPLE_PEER_ITEMS.slice(0, 5),
  ]

  return baseItems.map((item, index) => {
    const submittedIso = new Date(now - index * 3600 * 1000).toISOString()
    const status = index === 0 ? 'pending' : index % 3 === 0 ? 'revision_requested' : 'approved'
    const name = sampleStudents[index] || `샘플 학생 ${index + 1}`
    return {
      id: `sample-lab-${index + 1}`,
      uid: `sample-uid-${index + 1}`,
      studentName: `${name} (평가 샘플)`,
      studentEmail: `sample${index + 1}@student.class.lab`,
      className: classNames[index % classNames.length],
      careerField: item.careerField || '진로 분야',
      passageSource: item.source || '출처',
      passageText: item.passage || '',
      analysis: item.analysis || {
        mainIdea: '지문의 핵심 주장과 근거를 정리한 예시 분석입니다.',
        details: '주요 개념과 사례를 정리했습니다.',
        logic: '원인-결과 및 대조 구조를 파악했습니다.',
        evidence: item.evidence || '',
      },
      chatMessages: [
        {
          role: 'assistant',
          content: '이 지문에서 글쓴이가 가장 강조하고 싶은 핵심 조건은 무엇인가요?',
          timestamp: submittedIso,
        },
        {
          role: 'user',
          content: '핵심 근거 문장을 바탕으로 핵심 내용을 정리해 보았습니다.',
          timestamp: submittedIso,
        },
      ],
      authoredItem: {
        questionType: item.questionType || '서술형 문항',
        question: item.question || '',
        sampleAnswer: item.sampleAnswer || '',
        evidence: item.evidence || '',
        feedback: '질문이 지문의 핵심을 명확히 묻고 있습니다. 근거 문장과 답안의 핵심 요소를 연결해 확인해 보세요.',
        teacherFeedback: '지문 근거와 예시 답안이 잘 연결되어 있습니다.',
      },
      statuses: {
        teacherReviewStatus: status,
      },
      submittedAt: {
        authoringReviewRequestedAt: submittedIso,
      },
      updatedAt: submittedIso,
    }
  })
}

function toDate(value) {
  if (!value) return null
  const date = value instanceof Date ? value : typeof value?.toDate === 'function'
    ? value.toDate()
    : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDateTime(value, includeDate = true) {
  const date = toDate(value)
  if (!date) return '시간 정보 없음'
  return date.toLocaleString('ko-KR', includeDate
    ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
    : { hour: '2-digit', minute: '2-digit' })
}

function dateKey(value) {
  const date = toDate(value)
  if (!date) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function showToast(message, isError = false) {
  const toast = $('teacher-toast')
  toast.textContent = message
  toast.style.background = isError ? '#9b4526' : ''
  toast.hidden = false
  window.clearTimeout(showToast.timeout)
  showToast.timeout = window.setTimeout(() => { toast.hidden = true }, 3600)
}

function appendText(parent, tag, text, className = '') {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.textContent = text || ''
  parent.append(node)
  return node
}

function getClassName(lab) {
  return lab.className || lab.class || lab.gradeClass || lab.studentClass || ''
}

function buildActivities(labs) {
  const activities = []
  const definitions = [
    ['passageSavedAt', 'other', '지문 등록'],
    ['authoringReviewRequestedAt', 'review', '문항 검토 요청'],
    ['authoringSubmittedAt', 'authoring', '문항 제작'],
    ['solvingSubmittedAt', 'solving', '학우 문항 풀이'],
    ['solvingRevisedAt', 'solving', '학우 문항 풀이 보완'],
    ['reflectionSavedAt', 'other', '학습 성찰'],
  ]

  for (const lab of labs) {
    const stamps = lab.submittedAt || {}
    const deletedActivities = new Set(lab.teacherDeletedActivities || [])
    let count = 0
    for (const [field, type, label] of definitions) {
      const timestamp = stamps[field]
      if (!toDate(timestamp)) continue
      const id = `${lab.id}:${field}`
      if (deletedActivities.has(id)) continue
      if (type === 'solving' && Object.values(lab.peerSolves || {}).some((progress) => toDate(progress?.submittedAt) || toDate(progress?.revisedSubmittedAt))) continue
      activities.push({ id, lab, timestamp, type, label })
      count += 1
    }

    for (const [peerId, progress] of Object.entries(lab.peerSolves || {})) {
      const initialDate = toDate(progress?.submittedAt)
      const revisedDate = toDate(progress?.revisedSubmittedAt)
      const timestamp = revisedDate && (!initialDate || revisedDate > initialDate) ? progress.revisedSubmittedAt : progress?.submittedAt
      if (!toDate(timestamp)) continue
      const id = `${lab.id}:peer:${peerId}`
      if (deletedActivities.has(id)) continue
      activities.push({
        id,
        lab,
        timestamp,
        type: 'solving',
        label: revisedDate ? '학우 문항 풀이 보완' : '학우 문항 풀이',
        sublabel: progress.peerAuthorLabel || '',
        peerId,
      })
      count += 1
    }

    if (count === 0 && deletedActivities.size === 0 && toDate(lab.updatedAt)) {
      activities.push({ id: `${lab.id}:updatedAt`, lab, timestamp: lab.updatedAt, type: 'other', label: '학습 기록 저장' })
    }
  }

  return activities.sort((a, b) => toDate(b.timestamp) - toDate(a.timestamp))
}

function renderClassOptions() {
  const select = $('class-filter')
  const current = select.value
  const classes = [...new Set(state.labs.map(getClassName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))
  select.replaceChildren(new Option('모든 학급', ''))
  for (const className of classes) select.add(new Option(className, className))
  if (classes.includes(current)) select.value = current
}

function renderDateOptions() {
  const container = $('activity-dates')
  const dates = [...new Set(state.activities.map((activity) => dateKey(activity.timestamp)).filter(Boolean))].sort().reverse()
  const validDates = new Set(dates)
  state.selectedDates = new Set([...state.selectedDates].filter((date) => validDates.has(date)))
  if (state.selectedDates.size === 0 && dates.length) state.selectedDates = new Set(dates)
  container.replaceChildren()
  $('date-count').textContent = `${dates.length}일`

  for (const date of dates) {
    const label = document.createElement('label')
    label.className = 'date-option'
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.value = date
    checkbox.checked = state.selectedDates.has(date)
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) state.selectedDates.add(date)
      else state.selectedDates.delete(date)
      renderActivityList()
    })
    const dateLabel = new Date(`${date}T00:00:00`).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })
    label.append(checkbox, document.createTextNode(dateLabel))
    container.append(label)
  }
}

function getFilteredActivities() {
  const classFilter = $('class-filter').value
  const search = $('student-search').value.trim().toLocaleLowerCase()
  const typeFilter = $('activity-type-filter').value
  return state.activities.filter((activity) => {
    const lab = activity.lab
    if (state.selectedDates.size && !state.selectedDates.has(dateKey(activity.timestamp))) return false
    if (!state.selectedDates.size) return false
    if (classFilter && getClassName(lab) !== classFilter) return false
    if (typeFilter && activity.type !== typeFilter) return false
    if (search) {
      const haystack = `${lab.studentName || ''} ${lab.studentEmail || ''} ${lab.uid || ''}`.toLocaleLowerCase()
      if (!haystack.includes(search)) return false
    }
    return true
  })
}

function reviewStatusFor(lab) {
  return lab.statuses?.teacherReviewStatus || 'pending'
}

function renderActivityList() {
  const list = $('activity-list')
  const activities = getFilteredActivities()
  $('activity-summary').textContent = `${activities.length}개 활동 · ${state.selectedDates.size}개 날짜 선택`
  list.replaceChildren()

  if (state.loading) {
    appendText(list, 'p', '활동 기록을 불러오는 중입니다…', 'empty-list')
    return
  }
  if (!activities.length) {
    appendText(list, 'p', state.activities.length ? '선택한 조건에 맞는 활동이 없습니다.' : '아직 저장된 학생 활동이 없습니다.', 'empty-list')
    return
  }

  for (const activity of activities) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `activity-card${activity.id === state.selectedActivityId ? ' is-selected' : ''}`
    const top = document.createElement('span')
    top.className = 'activity-card-top'
    appendText(top, 'span', activity.lab.studentName || '이름 미등록 학생', 'activity-card-name')
    appendText(top, 'time', formatDateTime(activity.timestamp), 'activity-card-time')
    const bottom = document.createElement('span')
    bottom.className = 'activity-card-bottom'
    appendText(bottom, 'span', activity.label, 'activity-type-tag')
    const status = reviewStatusFor(activity.lab)
    const statusTag = appendText(bottom, 'span', reviewLabels[status] || reviewLabels.pending, `review-status-tag ${status === 'approved' ? 'is-approved' : status === 'revision_requested' ? 'is-revision' : 'is-pending'}`)
    statusTag.title = '문항 공개 검토 상태'
    button.append(top, bottom)
    if (activity.sublabel) button.title = activity.sublabel
    button.addEventListener('click', () => {
      state.selectedActivityId = activity.id
      renderActivityList()
      renderDetail(activity)
    })
    list.append(button)
  }
}

function renderAnalysis(analysis = {}) {
  const container = $('detail-analysis')
  container.replaceChildren()
  const entries = [
    ['핵심 주장', analysis.mainIdea],
    ['세부 내용', analysis.details],
    ['글의 논리', analysis.logic],
    ['근거', analysis.evidence],
  ]
  for (const [label, value] of entries) {
    const item = document.createElement('div')
    item.className = 'analysis-item'
    appendText(item, 'strong', label)
    appendText(item, 'div', value || '작성된 내용이 없습니다.')
    container.append(item)
  }
}

function renderChat(messages = []) {
  const container = $('detail-chat')
  container.replaceChildren()
  if (!Array.isArray(messages) || messages.length === 0) {
    appendText(container, 'p', '저장된 대화가 없습니다.', 'empty-list')
    return
  }
  for (const message of messages) {
    const isAssistant = message.role === 'assistant'
    const item = document.createElement('article')
    item.className = `transcript-message${isAssistant ? ' is-assistant' : ''}`
    appendText(item, 'strong', isAssistant ? 'Chatbot' : '학생')
    appendText(item, 'div', message.content || message.text || '')
    if (message.timestamp || message.createdAt) appendText(item, 'time', formatDateTime(message.timestamp || message.createdAt))
    container.append(item)
  }
}

function renderPeerSolves(peerSolves = {}) {
  const container = $('detail-peer-solves')
  container.replaceChildren()
  const entries = Object.entries(peerSolves)
  if (!entries.length) {
    appendText(container, 'p', '저장된 학우 문항 풀이가 없습니다.', 'empty-list')
    return
  }
  for (const [peerId, progress] of entries) {
    const item = document.createElement('article')
    item.className = 'peer-solve-item'
    appendText(item, 'strong', progress.peerAuthorLabel || progress.peerCareerField || `학우 문항 (${peerId})`)
    if (progress.initialAnswer) appendText(item, 'p', `초안 답안: ${progress.initialAnswer}`)
    if (progress.initialEvidence) appendText(item, 'p', `초안 근거: ${progress.initialEvidence}`)
    if (progress.solvingFeedback) appendText(item, 'p', `풀이 단계 피드백: ${progress.solvingFeedback}`)
    if (progress.revisedAnswer) appendText(item, 'p', `보완 답안: ${progress.revisedAnswer}`)
    if (progress.revisedEvidence) appendText(item, 'p', `보완 근거: ${progress.revisedEvidence}`)
    if (progress.revisionFeedback) appendText(item, 'p', `보완 피드백: ${progress.revisionFeedback}`)
    container.append(item)
  }
}

function renderRevisions(revisions = []) {
  const container = $('detail-revisions')
  container.replaceChildren()
  if (!Array.isArray(revisions) || !revisions.length) {
    appendText(container, 'p', '수정 이력이 없습니다.', 'empty-list')
    return
  }
  for (const revision of [...revisions].reverse()) {
    const item = document.createElement('article')
    item.className = 'revision-item'
    appendText(item, 'strong', revision.summary || revision.action || '활동 기록')
    if (revision.snapshot) {
      for (const [key, value] of Object.entries(revision.snapshot)) {
        const printable = typeof value === 'string' ? value : JSON.stringify(value)
        if (printable) appendText(item, 'p', `${key}: ${printable}`)
      }
    }
    if (revision.timestamp) appendText(item, 'time', formatDateTime(revision.timestamp))
    container.append(item)
  }
}

function renderPassage(lab) {
  const passage = $('detail-passage')
  passage.replaceChildren()
  const text = lab.passageText || ''
  const file = lab.passageFile
  if (text) appendText(passage, 'div', text)
  if (file?.storagePath) {
    const link = document.createElement('a')
    link.href = '#'
    link.textContent = `첨부 파일 다운로드: ${file.name || '지문 파일'}`
    link.className = 'passage-file-link'
    link.addEventListener('click', async (event) => {
      event.preventDefault()
      try {
        await downloadPassageFile(file.storagePath, file.name)
      } catch (error) {
        showToast(`파일을 열지 못했습니다: ${error.message}`, true)
      }
    })
    passage.append(link)
  }
  if (!text && !file) passage.textContent = '저장된 지문이 없습니다.'
  passage.classList.toggle('is-empty', !text && !file)
}

function renderDetail(activity) {
  const lab = activity.lab
  $('detail-empty').hidden = true
  $('detail-content').hidden = false
  $('detail-activity-type').textContent = `${activity.label}${activity.sublabel ? ` · ${activity.sublabel}` : ''}`
  $('detail-student-name').textContent = lab.studentName || '이름 미등록 학생'
  $('detail-activity-time').textContent = formatDateTime(activity.timestamp)
  $('detail-class-input').value = getClassName(lab)
  $('detail-career').textContent = lab.careerField || '미입력'
  $('detail-source').textContent = lab.passageSource || '미입력'
  renderPassage(lab)
  renderAnalysis(lab.analysis)
  renderChat(lab.chatMessages)

  const authored = lab.authoredItem || {}
  $('detail-question').textContent = [authored.questionType, authored.question].filter(Boolean).join('\n\n') || '저장된 문항이 없습니다.'
  $('detail-question').classList.toggle('is-empty', !authored.question)
  setContent('detail-sample-answer', authored.sampleAnswer)
  setContent('detail-evidence', authored.evidence)
  setContent('detail-author-feedback', authored.feedback)
  renderPeerSolves(lab.peerSolves)
  renderRevisions(lab.revisionHistory)
  $('teacher-feedback').value = authored.teacherFeedback || ''
  $('teacher-review-status').value = reviewStatusFor(lab)
  $('review-save-message').textContent = lab.teacherReviewUpdatedAt
    ? `마지막 검토 저장: ${formatDateTime(lab.teacherReviewUpdatedAt)}`
    : ''
}

function setContent(id, value) {
  const element = $(id)
  element.textContent = value || '저장된 내용이 없습니다.'
  element.classList.toggle('is-empty', !value)
}

async function loadActivities() {
  state.loading = true
  state.isSampleFallback = false
  renderActivityList()
  try {
    let loaded = []
    let usedFallback = false
    try {
      loaded = await loadAllStudentLabs()
    } catch {
      usedFallback = true
    }

    if ((usedFallback || loaded.length === 0) && !isAdminUser(state.user)) {
      state.labs = buildFallbackSampleLabs()
      state.isSampleFallback = true
      if (usedFallback) {
        showToast('평가용 임시 개방 모드: Firestore 권한 제한으로 샘플 데이터를 표시합니다.')
      }
    } else {
      state.labs = loaded
    }

    if (!state.isSampleFallback) {
      const legacyApprovals = state.labs.filter((lab) =>
        lab.statuses?.teacherReviewStatus === 'approved' &&
        !lab.sharedPeerItemId &&
        lab.passageText &&
        lab.authoredItem?.question
      )
      for (const lab of legacyApprovals) {
        try {
          lab.sharedPeerItemId = await saveTeacherReview(
            lab.uid || lab.id,
            lab.authoredItem?.teacherFeedback || '',
            'approved',
            lab
          )
        } catch (error) {
          showToast(`기존 승인 문항 공개 자료를 갱신하지 못했습니다: ${error.message}`, true)
        }
      }
    }

    state.activities = buildActivities(state.labs)
    renderClassOptions()
    renderDateOptions()
    renderActivityList()
  } catch (error) {
    renderActivityList()
    showToast(`활동 기록을 불러오지 못했습니다: ${error.message}`, true)
  } finally {
    state.loading = false
    renderActivityList()
  }
}

function setupDashboard(user) {
  state.user = user
  const isAdmin = isAdminUser(user)
  const name = user.displayName || '교사 계정'
  $('teacher-name').textContent = name
  $('teacher-email').textContent = user.email || ''
  $('teacher-avatar').textContent = name.trim().charAt(0) || '교'
  const badge = document.querySelector('.teacher-admin-badge')
  if (badge) {
    badge.textContent = isAdmin ? '관리자 인증됨' : '임시 개방 (로그인 확인됨)'
  }
  $('teacher-logout-btn').hidden = false
  $('teacher-dashboard').hidden = false
  loadActivities()
}

function setupControls() {
  $('class-filter').addEventListener('change', renderActivityList)
  $('activity-type-filter').addEventListener('change', renderActivityList)
  $('student-search').addEventListener('input', renderActivityList)
  $('refresh-activities-btn').addEventListener('click', loadActivities)
  $('reset-filters-btn').addEventListener('click', () => {
    $('class-filter').value = ''
    $('student-search').value = ''
    $('activity-type-filter').value = ''
    state.selectedDates = new Set(state.activities.map((activity) => dateKey(activity.timestamp)).filter(Boolean))
    renderDateOptions()
    renderActivityList()
  })
  $('teacher-logout-btn').addEventListener('click', async () => {
    try { await signOutUser() } catch (error) { showToast(error.message, true) }
  })
  $('save-review-btn').addEventListener('click', async () => {
    const activity = state.activities.find((item) => item.id === state.selectedActivityId)
    if (!activity) return
    const button = $('save-review-btn')
    button.disabled = true
    try {
      const feedback = $('teacher-feedback').value.trim()
      const status = $('teacher-review-status').value
      if (state.isSampleFallback) {
        activity.lab.authoredItem = { ...activity.lab.authoredItem, teacherFeedback: feedback }
        activity.lab.statuses = { ...activity.lab.statuses, teacherReviewStatus: status }
        activity.lab.teacherReviewUpdatedAt = new Date().toISOString()
        $('review-save-message').textContent = '평가용 샘플 화면에 반영되었습니다.'
        renderActivityList()
        showToast('평가용 임시 미리보기 화면에 검토 상태를 반영했습니다.')
        return
      }
      const sharedId = await saveTeacherReview(activity.lab.uid || activity.lab.id, feedback, status, activity.lab)
      activity.lab.authoredItem = { ...activity.lab.authoredItem, teacherFeedback: feedback }
      activity.lab.statuses = { ...activity.lab.statuses, teacherReviewStatus: status }
      activity.lab.teacherReviewUpdatedAt = new Date().toISOString()
      if (status === 'approved') {
        activity.lab.sharedPeerItemId = sharedId
      } else {
        delete activity.lab.sharedPeerItemId
      }
      $('review-save-message').textContent = '검토 내용이 저장되었습니다.'
      renderActivityList()
      showToast('교사 피드백과 검토 상태를 저장했습니다.')
    } catch (error) {
      showToast(`검토 내용을 저장하지 못했습니다: ${error.message}`, true)
    } finally {
      button.disabled = false
    }
  })
  $('save-class-btn').addEventListener('click', async () => {
    const activity = state.activities.find((item) => item.id === state.selectedActivityId)
    if (!activity) return
    const className = $('detail-class-input').value.trim()
    const button = $('save-class-btn')
    button.disabled = true
    try {
      if (state.isSampleFallback) {
        activity.lab.className = className
        renderClassOptions()
        $('class-filter').value = className
        renderActivityList()
        showToast('평가용 임시 미리보기 화면에 학급을 반영했습니다.')
        return
      }
      await saveStudentClass(activity.lab.uid || activity.lab.id, className)
      activity.lab.className = className
      renderClassOptions()
      $('class-filter').value = className
      renderActivityList()
      showToast(className ? `${className}으로 학급을 저장했습니다.` : '학급 정보를 지웠습니다.')
    } catch (error) {
      showToast(`학급 정보를 저장하지 못했습니다: ${error.message}`, true)
    } finally {
      button.disabled = false
    }
  })
  $('delete-activity-btn').addEventListener('click', async () => {
    const activity = state.activities.find((item) => item.id === state.selectedActivityId)
    if (!activity) return
    const studentName = activity.lab.studentName || '이 학생'
    if (!window.confirm(`${studentName}의 '${activity.label}' 활동 기록을 목록에서 삭제할까요? 학생의 다른 기록과 문항 내용은 유지됩니다.`)) return
    const button = $('delete-activity-btn')
    button.disabled = true
    try {
      if (!state.isSampleFallback) {
        await deleteStudentActivity(activity.lab.uid || activity.lab.id, activity.id)
      }
      activity.lab.teacherDeletedActivities = [...new Set([...(activity.lab.teacherDeletedActivities || []), activity.id])]
      activity.lab.teacherDeletedActivities = [...new Set([...(activity.lab.teacherDeletedActivities || []), activity.id])]
      state.activities = buildActivities(state.labs)
      state.selectedActivityId = null
      $('detail-content').hidden = true
      $('detail-empty').hidden = false
      renderDateOptions()
      renderActivityList()
      showToast(`${studentName}의 활동 기록을 목록에서 삭제했습니다.`)
    } catch (error) {
      showToast(`기록을 삭제하지 못했습니다: ${error.message}`, true)
    } finally {
      button.disabled = false
    }
  })
}

async function initTeacherMonitor() {
  // [임시 개방] 평가 기간 동안 Google 로그인만 완료하면(학생·교사 모두) teacherMonitor.html 접근을 허용합니다.
  // 평가 종료 후 관리자 전용으로 되돌리려면 if (!isAdminUser(user)) 로 복구하세요.
  if (!isFirebaseConfigured()) {
    window.location.replace('./index.html')
    return
  }

  try {
    await resolveGoogleRedirect()
  } catch {
    window.location.replace('./index.html')
    return
  }

  setupControls()
  subscribeAuthState((user) => {
    if (!user) {
      window.location.replace('./index.html')
      return
    }
    setupDashboard(user)
  })
}

document.addEventListener('DOMContentLoaded', initTeacherMonitor)
