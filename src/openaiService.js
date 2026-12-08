/**
 * OpenAI API 프런트엔드 전용 클라이언트
 *
 * 보안 원칙:
 * - API Key는 코드에 하드코딩하지 않으며 localStorage/sessionStorage 등에도 저장하지 않습니다.
 * - 오직 브라우저 메모리(모듈 변수)에만 임시 보관하며 새로고침 시 초기화됩니다.
 */

export const OPENAI_MODEL = 'gpt-5-mini'
const OPENAI_BASE_URL = 'https://api.openai.com/v1'

let memoryApiKey = ''

export function hasVerifiedApiKey() {
  return memoryApiKey.length > 0
}

export function clearApiKey() {
  memoryApiKey = ''
}

function getAuthHeaders(key) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  }
}

async function parseOpenAIError(response) {
  try {
    const data = await response.json()
    if (data?.error?.message) {
      return data.error.message
    }
  } catch {
    // JSON 파싱 실패 시 상태 코드 기반 메시지 사용
  }
  return `OpenAI 요청 오류 (HTTP ${response.status})`
}

/**
 * 사용자가 입력한 OpenAI API Key 유효성을 확인하고, 성공 시 메모리에만 보관합니다.
 */
export async function verifyApiKey(rawKey) {
  const trimmed = (rawKey || '').trim()
  if (!trimmed || !trimmed.startsWith('sk-')) {
    throw new Error('올바른 형식의 OpenAI API Key(sk-...)를 입력해 주세요.')
  }

  const response = await fetch(`${OPENAI_BASE_URL}/models`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${trimmed}`,
    },
  })

  if (!response.ok) {
    memoryApiKey = ''
    const detail = await parseOpenAIError(response)
    if (response.status === 401) {
      throw new Error('유효하지 않은 API Key입니다. 키 값을 다시 확인해 주세요.')
    }
    throw new Error(`API Key 확인에 실패했습니다: ${detail}`)
  }

  memoryApiKey = trimmed
  return {
    ok: true,
    model: OPENAI_MODEL,
  }
}

/**
 * GPT-5 계열 경량 모델(gpt-5-mini)에 Chat Completions 요청을 보냅니다.
 * GPT-5 계열 추론 모델 호환을 위해 max_completion_tokens를 사용하고 temperature는 생략합니다.
 */
export async function requestChatCompletion(messages, { maxCompletionTokens = 1800 } = {}) {
  if (!memoryApiKey) {
    throw new Error('먼저 OpenAI API Key를 입력하고 확인해 주세요.')
  }

  const response = await fetch(`${OPENAI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: getAuthHeaders(memoryApiKey),
    body: JSON.stringify({
      model: OPENAI_MODEL,
      messages,
      max_completion_tokens: maxCompletionTokens,
    }),
  })

  if (!response.ok) {
    const detail = await parseOpenAIError(response)
    throw new Error(detail)
  }

  const data = await response.json()
  const content = data?.choices?.[0]?.message?.content?.trim()
  if (!content) {
    throw new Error('AI 응답 내용을 가져오지 못했습니다. 다시 시도해 주세요.')
  }
  return content
}
