import './styles.css'
import {
  isFirebaseConfigured,
  isAdminUser,
  resolveGoogleRedirect,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
} from './firebaseConfig.js'

const $ = (id) => document.getElementById(id)

function setAuthMessage(message = '', isInfo = false) {
  const msgEl = $('auth-status-msg')
  if (!message) {
    msgEl.hidden = true
    msgEl.textContent = ''
    return
  }
  msgEl.textContent = message
  msgEl.className = `auth-status-msg${isInfo ? ' is-info' : ''}`
  msgEl.hidden = false
}

function updateAccessByAuth(user) {
  const isSignedIn = Boolean(user)
  const isAdmin = isAdminUser(user)

  $('auth-gate-box').classList.toggle('is-signed-in', isSignedIn)
  $('auth-logged-out-view').hidden = isSignedIn
  $('auth-logged-in-view').hidden = !isSignedIn

  // [임시 개방] 평가 기간 동안 Google 로그인을 완료한 사용자(학생·교사 모두)에게 교사 화면 버튼을 열어 둡니다.
  // 평가 종료 후 관리자 전용으로 되돌리려면 hero-teacher-btn / nav-teacher / role-teacher-btn / footer-teacher에 isAdmin 조건을 복구하세요.
  $('hero-auth-actions').hidden = !isSignedIn
  $('hero-teacher-btn').hidden = !isSignedIn
  $('nav-student').hidden = !isSignedIn
  $('nav-teacher').hidden = !isSignedIn
  $('role-student-btn').hidden = !isSignedIn
  $('role-teacher-btn').hidden = !isSignedIn
  $('role-student-locked').hidden = isSignedIn
  $('role-teacher-locked').hidden = isSignedIn
  $('role-teacher-locked').textContent = '상단에서 Google 로그인 후 이용 가능'
  $('footer-student').hidden = !isSignedIn
  $('footer-teacher').hidden = !isSignedIn

  if (isSignedIn) {
    $('auth-user-name').textContent = user.displayName
      ? `${user.displayName}님으로 로그인됨${isAdmin ? ' (관리자)' : ''}`
      : `Google 계정으로 로그인됨${isAdmin ? ' (관리자)' : ''}`
    $('auth-user-email').textContent = user.email || '인증된 사용자'
    setAuthMessage('')
  }
}

function formatAuthError(error) {
  const code = error?.code || ''
  if (code === 'auth/popup-closed-by-user') {
    return 'Google 로그인 창이 닫혔습니다. 다시 시도해 주세요.'
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Firebase Authentication > 승인된 도메인에 현재 주소를 추가해 주세요.'
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Firebase Console에서 Google 로그인 공급업체를 활성화해 주세요.'
  }
  return error?.message || 'Google 로그인 처리 중 오류가 발생했습니다.'
}

async function initLandingPage() {
  const loginBtn = $('google-login-btn')
  const logoutBtn = $('google-logout-btn')

  if (!isFirebaseConfigured()) {
    loginBtn.disabled = true
    setAuthMessage(
      '프로젝트 루트의 .env 파일에 Firebase 설정값(VITE_FIREBASE_*)을 입력한 뒤 개발 서버를 재시작하면 Google 로그인을 사용할 수 있습니다.'
    )
    updateAccessByAuth(null)
    return
  }

  try {
    await resolveGoogleRedirect()
  } catch (error) {
    setAuthMessage(formatAuthError(error))
  }

  subscribeAuthState((user) => {
    updateAccessByAuth(user)
  })

  loginBtn.addEventListener('click', async () => {
    loginBtn.disabled = true
    setAuthMessage('Google 로그인 창을 여는 중입니다...', true)
    try {
      await signInWithGoogle()
    } catch (error) {
      setAuthMessage(formatAuthError(error))
    } finally {
      loginBtn.disabled = false
    }
  })

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true
    try {
      await signOutUser()
      setAuthMessage('로그아웃되었습니다.', true)
    } catch (error) {
      setAuthMessage(formatAuthError(error))
    } finally {
      logoutBtn.disabled = false
    }
  })
}

document.addEventListener('DOMContentLoaded', initLandingPage)
