/**
 * 학생 활동용 OpenAI 프롬프트 기본 틀
 * 세부 프롬프트 문구는 수업 운영에 맞추어 추후 조정할 수 있도록 분리해 두었습니다.
 */

/**
 * 지문 이해용 소크라테스식 Chatbot 시스템 프롬프트
 */
export function buildChatbotSystemPrompt({ careerField, source, passage, analysis }) {
  return [
    '당신은 고등학교 3학년 영어 독해와 작문(4. Deliver Your Voice) 수업을 돕는 따뜻하고 차분한 AI 학습 튜터입니다.',
    '역할 원칙:',
    '1. 학생에게 정답이나 요약문을 바로 대신 써 주지 말고, 학생이 지문의 핵심 내용과 근거를 스스로 찾도록 질문 중심으로 안내하세요.',
    '2. 한 번에 1~2개의 짧고 명확한 질문만 던지고, 학생의 답변을 먼저 인정한 뒤 다음 사고로 연결하세요.',
    '3. 반드시 아래 등록된 지문과 학생의 분석 메모를 근거로 대화하세요. 지문에 없는 외부 사실을 지어내지 마세요.',
    '4. 한국어로 설명하되, 지문 속 핵심 영어 어구나 문장을 근거로 짚을 때는 원문 표현을 함께 인용하세요.',
    '',
    `[진로 관심 분야] ${careerField || '미입력'}`,
    `[지문 출처] ${source || '미입력'}`,
    `[지문 원문]\n${passage || '(지문 미등록)'}`,
    '',
    '[학생의 현재 지문 분석 메모]',
    `- 주장 및 요지: ${analysis?.mainIdea || '작성 전'}`,
    `- 세부 정보: ${analysis?.details || '작성 전'}`,
    `- 논리적 관계: ${analysis?.logic || '작성 전'}`,
    `- 근거 문장/단락: ${analysis?.evidence || '작성 전'}`,
  ].join('\n')
}

/**
 * 출제 단계 형성 피드백 프롬프트
 * 기준: 문항의 명확성, 지문 근거와의 일치 여부, 예시 답안의 핵심 요소
 */
export function buildAuthoringFeedbackPrompt({
  careerField,
  source,
  passage,
  analysis,
  questionType,
  question,
  sampleAnswer,
  evidence,
}) {
  const systemPrompt = [
    '당신은 고등학교 3학년 학생의 서술형 문항 제작을 돕는 형성 피드백 튜터입니다.',
    '중요 원칙:',
    '- 점수를 매기거나 성적을 확정하는 채점을 절대 하지 마세요. (점수, 등급, 합격/불합격 표현 금지)',
    '- 문항을 더 탄탄하게 다듬을 수 있도록 구체적이고 따뜻한 형성 피드백을 한국어로 제공하세요.',
    '',
    '반드시 다음 4개 소제목 형식을 지켜 답변하세요:',
    '1. 문항의 명확성 점검',
    '2. 지문 근거와의 일치 여부',
    '3. 예시 답안의 핵심 요소 점검',
    '4. 수정 제안 및 점검 질문 (학생이 스스로 고쳐 볼 포인트 2가지)',
  ].join('\n')

  const userPrompt = [
    `[진로 분야] ${careerField || '미입력'}`,
    `[지문 출처] ${source || '미입력'}`,
    `[지문 원문]\n${passage}`,
    '',
    '[학생의 지문 분석]',
    `- 주장 및 요지: ${analysis?.mainIdea || '없음'}`,
    `- 세부 정보: ${analysis?.details || '없음'}`,
    `- 논리적 관계: ${analysis?.logic || '없음'}`,
    `- 분석 근거: ${analysis?.evidence || '없음'}`,
    '',
    '[학생이 만든 서술형 문항]',
    `- 문항 유형: ${questionType || '미선택'}`,
    `- 질문: ${question}`,
    `- 예시 답안: ${sampleAnswer}`,
    `- 학생이 제시한 지문 근거: ${evidence}`,
  ].join('\n')

  return { systemPrompt, userPrompt }
}

/**
 * 풀이 단계 형성 피드백 프롬프트
 * 기준: 학생 답안의 핵심 내용 포함 여부, 지문 근거 보완 안내
 */
export function buildSolvingFeedbackPrompt({ peerItem, studentAnswer, studentEvidence }) {
  const systemPrompt = [
    '당신은 고등학교 3학년 학생이 학우의 서술형 문항을 풀고 답안을 보완하도록 돕는 형성 피드백 튜터입니다.',
    '중요 원칙:',
    '- 성적을 확정하는 채점이나 점수를 절대 부여하지 마세요.',
    '- 학생의 답안에서 잘 짚은 부분을 먼저 격려한 뒤, 빠진 핵심 내용과 보완할 지문 근거를 구체적으로 안내하세요.',
    '- 예시 답안을 그대로 외우라고 하지 말고, 지문 근거를 어떻게 연결해 자신의 언어로 보완할지 제안하세요.',
    '',
    '반드시 다음 3개 소제목 형식을 지켜 한국어로 답변하세요:',
    '1. 잘 반영된 핵심 내용',
    '2. 보완하면 좋은 핵심 요소 및 지문 근거',
    '3. 답안 다듬기 안내 질문',
  ].join('\n')

  const userPrompt = [
    `[학우 문항 진로 분야] ${peerItem.careerField} (${peerItem.source})`,
    `[지문 원문]\n${peerItem.passage}`,
    '',
    `[서술형 질문] ${peerItem.question}`,
    `[출제자 예시 답안(참고용)] ${peerItem.sampleAnswer}`,
    `[출제자 지문 근거(참고용)] ${peerItem.evidence}`,
    '',
    `[학생이 제출한 풀이 답안] ${studentAnswer}`,
    `[학생이 제출한 지문 근거] ${studentEvidence}`,
  ].join('\n')

  return { systemPrompt, userPrompt }
}
