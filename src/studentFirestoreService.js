import {
  collection,
  arrayUnion,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { db, isFirebaseConfigured, storage } from './firebaseConfig.js'

const COLLECTION_NAME = 'studentLabs'

function sanitizeFileName(name) {
  return (name || 'passage')
    .replace(/[^a-zA-Z0-9._-가-힣]/g, '_')
    .slice(0, 80)
}

/**
 * 업로드한 지문 원문 파일을 Firebase Storage에 저장하고 기본 정보를 반환합니다.
 */
export async function uploadPassageFile(uid, file) {
  if (!isFirebaseConfigured() || !storage) {
    throw new Error('Firebase Storage 설정이 완료되지 않았습니다.')
  }
  if (!uid || !file) {
    throw new Error('사용자 인증 정보 또는 업로드할 파일이 없습니다.')
  }

  const timestamp = Date.now()
  const safeName = sanitizeFileName(file.name)
  const storagePath = `passages/${uid}/${timestamp}_${safeName}`
  const fileRef = ref(storage, storagePath)

  await uploadBytes(fileRef, file, {
    contentType: file.type || 'application/octet-stream',
  })
  const downloadUrl = await getDownloadURL(fileRef)

  return {
    name: file.name,
    size: file.size,
    contentType: file.type || 'application/octet-stream',
    storagePath,
    downloadUrl,
    uploadedAt: new Date(timestamp).toISOString(),
  }
}

/**
 * 학생의 활동 데이터를 Firestore에서 불러옵니다.
 */
export async function loadStudentLab(uid) {
  if (!isFirebaseConfigured() || !db || !uid) return null
  const snap = await getDoc(doc(db, COLLECTION_NAME, uid))
  return snap.exists() ? snap.data() : null
}

/**
 * 학생의 활동 전체 데이터를 Firestore에 저장합니다.
 */
export async function saveStudentLab(uid, payload) {
  if (!isFirebaseConfigured() || !db) {
    throw new Error('Firebase Firestore 설정이 완료되지 않았습니다.')
  }
  if (!uid) {
    throw new Error('Google 로그인이 필요합니다.')
  }

  const docRef = doc(db, COLLECTION_NAME, uid)
  await setDoc(
    docRef,
    {
      ...payload,
      uid,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  )
}

/** Loads the student activity documents for the teacher dashboard. */
export async function loadAllStudentLabs() {
  if (!isFirebaseConfigured() || !db) return []
  const snapshot = await getDocs(collection(db, COLLECTION_NAME))
  return snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
}

/** Saves teacher feedback and the review decision on a student's lab document. */
export async function saveTeacherReview(uid, feedback, reviewStatus) {
  if (!isFirebaseConfigured() || !db) {
    throw new Error('Firebase Firestore가 설정되지 않았습니다.')
  }
  await updateDoc(doc(db, COLLECTION_NAME, uid), {
    'authoredItem.teacherFeedback': feedback,
    'statuses.teacherReviewStatus': reviewStatus,
    teacherReviewUpdatedAt: new Date().toISOString(),
  })
}

/** Stores the teacher-assigned class label on a student activity document. */
export async function saveStudentClass(uid, className) {
  if (!isFirebaseConfigured() || !db) {
    throw new Error('Firebase Firestore가 설정되지 않았습니다.')
  }
  await updateDoc(doc(db, COLLECTION_NAME, uid), { className })
}

/** Hides one activity from the teacher activity log without deleting the student's other work. */
export async function deleteStudentActivity(uid, activityId) {
  if (!isFirebaseConfigured() || !db) {
    throw new Error('Firebase Firestore가 설정되지 않았습니다.')
  }
  await updateDoc(doc(db, COLLECTION_NAME, uid), {
    teacherDeletedActivities: arrayUnion(activityId),
  })
}

/**
 * 교사가 공개 승인한 학우 문항 목록을 Firestore에서 불러옵니다.
 * 권한/인덱스 미설정 상태에서도 화면이 멈추지 않도록 실패 시 빈 배열을 반환합니다.
 */
export async function loadApprovedPeerItems(currentUid) {
  if (!isFirebaseConfigured() || !db) return []

  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('statuses.teacherReviewStatus', '==', 'approved')
    )
    const snapshot = await getDocs(q)
    const items = []

    snapshot.forEach((docSnap) => {
      const data = docSnap.data()
      if (data?.uid === currentUid) return
      if (!data?.authoredItem?.question || !data?.passageText) return

      items.push({
        id: `fs-${docSnap.id}`,
        authorLabel: data.studentName ? `${data.studentName} (학급 공유 문항)` : '학급 공유 문항',
        careerField: data.careerField || '진로 분야',
        source: data.passageSource || '출처 미입력',
        passage: data.passageText,
        questionType: data.authoredItem.questionType || '서술형 문항',
        question: data.authoredItem.question,
        sampleAnswer: data.authoredItem.sampleAnswer || '',
        evidence: data.authoredItem.evidence || '',
        isFirestoreApproved: true,
      })
    })

    return items
  } catch {
    return []
  }
}
