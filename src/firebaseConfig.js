import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

/**
 * Vite 환경 변수(.env / .env.local)에서 Firebase 설정값을 불러옵니다.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
  ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim()
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID.trim() }
    : {}),
}

const REQUIRED_KEYS = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
]

export function isFirebaseConfigured() {
  return REQUIRED_KEYS.every((key) => {
    const val = firebaseConfig[key]
    return Boolean(val) && !val.startsWith('your_')
  })
}

let app = null
let auth = null
let db = null
let storage = null
let googleProvider = null

if (isFirebaseConfigured()) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)
  auth = getAuth(app)
  db = getFirestore(app)
  storage = getStorage(app)
  googleProvider = new GoogleAuthProvider()
  googleProvider.setCustomParameters({ prompt: 'select_account' })
}

export { app, auth, db, storage, googleProvider }

/**
 * Google 계정으로 로그인합니다. 팝업이 차단된 브라우저에서는 리다이렉트로 전환합니다.
 */
export async function signInWithGoogle() {
  if (!auth || !googleProvider) {
    throw new Error(
      'Firebase 환경 변수(.env)가 아직 설정되지 않았습니다. VITE_FIREBASE_* 값을 입력한 뒤 서버를 다시 시작해 주세요.'
    )
  }

  try {
    return await signInWithPopup(auth, googleProvider)
  } catch (error) {
    if (error?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider)
      return null
    }
    throw error
  }
}

/**
 * 리다이렉트 로그인 복귀 결과를 확인합니다.
 */
export async function resolveGoogleRedirect() {
  if (!auth) return null
  return getRedirectResult(auth)
}

/**
 * 현재 Google 로그인 세션을 종료합니다.
 */
export async function signOutUser() {
  if (!auth) return
  await signOut(auth)
}

/**
 * 인증 상태 변화를 구독합니다.
 */
export function subscribeAuthState(callback) {
  if (!auth) {
    callback(null)
    return () => {}
  }
  return onAuthStateChanged(auth, callback)
}

/**
 * 환경 변수(VITE_ADMIN_UIDS)에서 관리자 UID 목록을 파싱합니다.
 * 쉼표/공백/줄바꿈 구분자를 모두 허용해 다수의 관리자 UID를 설정할 수 있습니다.
 */
export function getAdminUids() {
  const raw = import.meta.env.VITE_ADMIN_UIDS || ''
  return raw
    .split(/[,\s;]+/)
    .map((uid) => uid.trim())
    .filter(Boolean)
}

/**
 * 현재 로그인한 사용자가 관리자 UID 목록에 포함되는지 확인합니다.
 */
export function isAdminUser(user) {
  if (!user?.uid) return false
  const adminUids = getAdminUids()
  return adminUids.includes(user.uid)
}
