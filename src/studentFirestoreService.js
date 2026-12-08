import {
  collection,
  arrayUnion,
  deleteField,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { getBlob, ref, uploadBytes } from 'firebase/storage'
import { db, isFirebaseConfigured, storage } from './firebaseConfig.js'

const COLLECTION_NAME = 'studentLabs'
const SHARED_COLLECTION_NAME = 'sharedPeerItems'

function getShareableContent(data = {}) {
  return {
    studentName: data.studentName || '',
    careerField: data.careerField || '',
    passageSource: data.passageSource || '',
    passageText: data.passageText || '',
    questionType: data.authoredItem?.questionType || '',
    question: data.authoredItem?.question || '',
    sampleAnswer: data.authoredItem?.sampleAnswer || '',
    evidence: data.authoredItem?.evidence || '',
  }
}

function hasShareableContentChanged(previous, next) {
  return JSON.stringify(getShareableContent(previous)) !== JSON.stringify(getShareableContent(next))
}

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
  return {
    name: file.name,
    size: file.size,
    contentType: file.type || 'application/octet-stream',
    storagePath,
    uploadedAt: new Date(timestamp).toISOString(),
  }
}

/** Downloads a passage through Firebase Storage rules using the current user's auth token. */
export async function downloadPassageFile(storagePath, fileName = 'passage') {
  if (!isFirebaseConfigured() || !storage || !storagePath) {
    throw new Error('Firebase Storage 파일 경로를 확인할 수 없습니다.')
  }
  const blob = await getBlob(ref(storage, storagePath))
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = fileName || 'passage'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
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
  const existingSnap = await getDoc(docRef)
  const existing = existingSnap.exists() ? existingSnap.data() : null
  const previousReviewStatus = existing?.statuses?.teacherReviewStatus || 'pending'
  const revokeApproval = Boolean(
    existing &&
    previousReviewStatus === 'approved' &&
    hasShareableContentChanged(existing, payload)
  )
  const nextReviewStatus = revokeApproval ? 'pending' : previousReviewStatus
  const nextPayload = {
    ...payload,
    statuses: {
      ...payload.statuses,
      teacherReviewStatus: nextReviewStatus,
    },
    uid,
    updatedAt: serverTimestamp(),
    ...(revokeApproval ? { sharedPeerItemId: deleteField() } : {}),
  }
  if (nextPayload.passageFile?.downloadUrl) {
    nextPayload.passageFile = {
      ...nextPayload.passageFile,
      downloadUrl: deleteField(),
    }
  }

  if (revokeApproval && existing.sharedPeerItemId) {
    const batch = writeBatch(db)
    batch.set(docRef, nextPayload, { merge: true })
    batch.delete(doc(db, SHARED_COLLECTION_NAME, existing.sharedPeerItemId))
    await batch.commit()
    return
  }

  await setDoc(docRef, nextPayload, { merge: true })
}

/** Loads the student activity documents for the teacher dashboard. */
export async function loadAllStudentLabs() {
  if (!isFirebaseConfigured() || !db) return []
  const snapshot = await getDocs(collection(db, COLLECTION_NAME))
  return snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
}

/** Saves teacher feedback and the review decision on a student's lab document. */
export async function saveTeacherReview(uid, feedback, reviewStatus, lab) {
  if (!isFirebaseConfigured() || !db) {
    throw new Error('Firebase Firestore가 설정되지 않았습니다.')
  }
  const labRef = doc(db, COLLECTION_NAME, uid)
  const batch = writeBatch(db)
  const labUpdates = {
    'authoredItem.teacherFeedback': feedback,
    'statuses.teacherReviewStatus': reviewStatus,
    teacherReviewUpdatedAt: new Date().toISOString(),
  }
  let sharedId = null

  if (reviewStatus === 'approved') {
    if (!lab?.passageText || !lab?.authoredItem?.question) {
      throw new Error('지문 원문과 학생 문항이 저장된 기록만 공개 승인할 수 있습니다.')
    }
    sharedId = lab.sharedPeerItemId || doc(collection(db, SHARED_COLLECTION_NAME)).id
    const sharedRef = doc(db, SHARED_COLLECTION_NAME, sharedId)
    const studentName = lab.studentName || '학생'
    labUpdates.sharedPeerItemId = sharedId
    batch.set(sharedRef, {
      authorLabel: `${studentName} (학급 공유 문항)`,
      careerField: lab.careerField || '진로 분야',
      source: lab.passageSource || '출처 미입력',
      passage: lab.passageText,
      questionType: lab.authoredItem.questionType || '서술형 문항',
      question: lab.authoredItem.question,
      sampleAnswer: lab.authoredItem.sampleAnswer || '',
      evidence: lab.authoredItem.evidence || '',
      isFirestoreApproved: true,
    })
  } else if (lab?.sharedPeerItemId) {
    labUpdates.sharedPeerItemId = deleteField()
    batch.delete(doc(db, SHARED_COLLECTION_NAME, lab.sharedPeerItemId))
  }

  batch.update(labRef, labUpdates)
  await batch.commit()
  return sharedId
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
    const [ownLab, snapshot] = await Promise.all([
      getDoc(doc(db, COLLECTION_NAME, currentUid)),
      getDocs(collection(db, SHARED_COLLECTION_NAME)),
    ])
    const ownSharedId = ownLab.exists() ? ownLab.data()?.sharedPeerItemId : null
    const items = []

    snapshot.forEach((docSnap) => {
      const data = docSnap.data()
      if (docSnap.id === ownSharedId) return
      if (!data?.question || !data?.passage) return

      items.push({
        id: `fs-${docSnap.id}`,
        authorLabel: data.authorLabel || '학급 공유 문항',
        careerField: data.careerField || '진로 분야',
        source: data.source || '출처 미입력',
        passage: data.passage,
        questionType: data.questionType || '서술형 문항',
        question: data.question,
        sampleAnswer: data.sampleAnswer || '',
        evidence: data.evidence || '',
        isFirestoreApproved: Boolean(data.isFirestoreApproved),
      })
    })

    return items
  } catch {
    return []
  }
}
