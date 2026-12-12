/**
 * Firebase 연동 전(2단계) 학생 화면에서 지문 등록·학우 문항 풀이 흐름을
 * 바로 시험해 볼 수 있도록 제공하는 로컬 샘플 데이터입니다.
 * 3단계 이후 실제 학급 공유 문항은 Firestore에서 불러오게 됩니다.
 */

export const SAMPLE_CAREER_PASSAGE = {
  careerField: '교육 / 체육교육',
  source: '2027학년도 6월 모의평가',
  passage: `Instructors of physical activities often focus more on the activities themselves than on the participants who perform them. People may believe that training our bodies is unrelated to training our minds. However, participants’ minds determine their attitudes and level of effort toward physical development. In usual practice, instructors may just tell their participants to exercise regularly, warm up before exercising, or use a particular strategy. However, it is not sufficient for instructors to expect participants to blindly follow their directions in physical activities. Instructors must raise participants’ awareness of how these activities enhance their physical performance. For example, an instructor could explicitly explain how warming up before exercising improves their performances. If participants understand the principles of these activities, it enables them to gradually take fuller ownership of their own development.`,
  analysis: {
    mainIdea: '체육 활동 지도자는 동작을 지시하는 데 그치지 않고, 활동의 원리와 신체 발달 효과를 설명해 학습자가 자기 발달을 주도하도록 도와야 한다.',
    details: '참여자의 마음가짐은 태도와 노력에 영향을 준다. 준비운동의 수행 효과를 구체적으로 설명하면 참여자가 활동 원리를 이해하고 점차 자신의 발달을 스스로 이끌 수 있다.',
    logic: '일반적인 지시 중심 지도 방식의 한계를 제시한 뒤, 활동 원리와 효과를 설명하는 지도가 참여자의 이해와 자기주도성으로 이어진다고 전개한다.',
    evidence: 'If participants understand the principles of these activities, it enables them to gradually take fuller ownership of their own development.',
  },
}

export const SAMPLE_PEER_ITEMS = [
  {
    id: 'peer-pharma-ai',
    authorLabel: '학우 샘플 1',
    careerField: '보건·의료 / 제약·바이오',
    source: '2027학년도 대학수학능력시험 6월 모의평가',
    passage: `In the pharmaceutical industry, algorithms are being employed to find treatments and drugs for rare diseases that to date haven’t received much attention. The hard truth has always been that pharma devotes more research and development resources to diseases that affect the rich. The definition of rare has too often been associated with poor ― that is, even if a disease is quite prevalent in a population that cannot afford to pay for it (for example, people living in the developing world), the disease has been neglected compared to First World illnesses. By lowering the cost of data collection, mining, and analysis in drug development and clinical trials, AI can help offset imbalances in the pharmaceutical industry that direct attention to diseases that “pay,” whether because the disease is more common or because it is prevalent among demographics that can pay more. We see the democratizing power of AI to broaden the attention of the medical and research communities to find cures to traditionally neglected health issues and among traditionally neglected populations.`,
    question:
      'AI가 제약 산업의 연구 불균형을 완화하는 데 어떤 역할을 할 수 있는지, 데이터 처리 비용과 연구 관심 대상의 변화를 중심으로 서술하시오.',
    sampleAnswer:
      'AI는 신약 개발과 임상시험에서 데이터 수집·마이닝·분석 비용을 낮춰, 수익성이 높은 질병에 집중되던 연구 관심을 전통적으로 소외된 질병과 인구 집단으로 넓힐 수 있다.',
    evidence:
      'By lowering the cost of data collection, mining, and analysis in drug development and clinical trials, AI can help offset imbalances ... to broaden the attention of the medical and research communities.',
  },
  {
    id: 'peer-performing-arts',
    authorLabel: '학우 샘플 2',
    careerField: '미디어·예술 / 공연예술',
    source: '2026학년도 대학수학능력시험',
    passage: `In modern societies, the performing arts form a distinct category of public entertainment in opposition to the mass distribution through the media of expertly staged performances which have been recorded and edited. By contrast, theater, ballet, circus, concert, rodeo, storytelling, etc., unfold their signs in real space and time, and engage audiences who respond cognitively and emotionally on the spot. Performers and audiences are involved in shared enjoyment. But sometimes frustration occurs within the boundaries of such ritualistic events. In industrialized and computerized cultures, the performing arts become economically unstable because the institutions which sustain them increasingly depend on public and corporate funding. However, they retain their power of fascination for large, if not massive audiences, who prize the experiential, risk-loaded and one-time event quality they afford. In traditional and local cultures, performances still survive and provide their audiences with a unique fulfillment in smaller scale, economically sustainable institutional settings.`,
    question:
      '산업화·컴퓨터화된 사회에서 공연예술이 경제적으로 불안정해지는 이유와, 그럼에도 관객을 끄는 가치를 지문에 근거하여 서술하시오.',
    sampleAnswer:
      '공연예술을 유지하는 기관이 공공 및 기업의 지원에 점점 더 의존하기 때문에 경제적으로 불안정해진다. 그럼에도 관객은 실제 공간과 시간에서 벌어지는 경험적이고 위험을 감수하며 한 번뿐인 공연의 특성을 가치 있게 여기므로 공연예술은 계속 매력을 지닌다.',
    evidence:
      'the institutions which sustain them increasingly depend on public and corporate funding / audiences ... prize the experiential, risk-loaded and one-time event quality they afford.',
  },
]
