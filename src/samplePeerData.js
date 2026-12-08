/**
 * Firebase 연동 전(2단계) 학생 화면에서 지문 등록·학우 문항 풀이 흐름을
 * 바로 시험해 볼 수 있도록 제공하는 로컬 샘플 데이터입니다.
 * 3단계 이후 실제 학급 공유 문항은 Firestore에서 불러오게 됩니다.
 */

export const SAMPLE_CAREER_PASSAGE = {
  careerField: '보건·의료 / 바이오',
  source: '연습용 진로 지문 예시 (수능형 독해)',
  passage: `In modern clinical research, the promise of precision medicine often centers on tailoring treatments to a patient's genetic profile. However, focusing exclusively on molecular data can overlook an equally decisive factor: how patients actually interpret health information in daily life. When physicians deliver complex risk probabilities without connecting them to a patient's lived context, even scientifically accurate guidance frequently fails to change behavior. Therefore, effective medical communication requires translating statistical evidence into actionable narratives that respect a patient's values, cultural background, and emotional readiness. Only when scientific precision is paired with empathetic communication can diagnostic insights truly improve long-term health outcomes.`,
  analysis: {
    mainIdea: '정밀 의학이 장기적인 건강 개선으로 이어지려면 유전·통계 정보의 정확성뿐 아니라 환자의 삶과 가치관에 맞춘 공감적 소통이 함께 필요하다.',
    details: '분자 데이터나 복잡한 위험 확률만 전달하면 행동 변화로 이어지기 어렵고, 환자의 문화적 배경과 정서적 준비도를 고려한 실행 가능한 설명이 요구된다.',
    logic: '대조 및 조건 관계(However ~ Therefore ~ Only when): 과학적 정확성만 강조하는 접근의 한계를 제시한 뒤, 공감적 소통과의 결합이 필수 조건임을 결론으로 도출한다.',
    evidence: 'Only when scientific precision is paired with empathetic communication can diagnostic insights truly improve long-term health outcomes.',
  },
}

export const SAMPLE_PEER_ITEMS = [
  {
    id: 'peer-ai-ethics',
    authorLabel: '학우 A (샘플 문항)',
    careerField: '컴퓨터공학 / AI 윤리',
    source: '학급 공유 샘플 · 2025학년도 대비 진로 지문',
    passage: `As autonomous recommendation systems increasingly shape what citizens read and purchase, transparency is often proposed as the primary safeguard against algorithmic bias. Yet simply publishing a model's source code rarely empowers ordinary users, because technical complexity turns openness into a mere formality. Meaningful accountability demands "interpretability in context"—explaining why a specific decision was made for an individual user and offering clear channels to contest automated outcomes. Without practical explainability, algorithmic transparency risks protecting platforms from criticism rather than protecting the public from unfairness.`,
    question:
      '필자가 단순한 소스 코드 공개(단순 투명성)만으로는 알고리즘 편향을 막기 어렵다고 보는 이유와, 대신 요구하는 핵심 조건 두 가지를 지문 근거를 바탕으로 우리말로 서술하시오.',
    sampleAnswer:
      '기술적 복잡성 때문에 일반 사용자에게는 소스 코드 공개가 형식적인 절차에 그치기 때문이다. 따라서 필자는 개별 사용자에게 특정 결정이 내려진 이유를 설명하는 맥락 속 해석 가능성과, 자동화된 결과를 이의 제기할 수 있는 명확한 경로 제공이 필요하다고 본다.',
    evidence:
      'because technical complexity turns openness into a mere formality / explaining why a specific decision was made for an individual user and offering clear channels to contest automated outcomes',
  },
  {
    id: 'peer-urban-design',
    authorLabel: '학우 B (샘플 문항)',
    careerField: '건축·도시공학 / 환경',
    source: '학급 공유 샘플 · 진로 연계 영어 독해',
    passage: `Many cities invest heavily in planting street trees to lower summer temperatures and reduce energy demand. While tree canopies undeniably cool shaded pavements, poorly planned planting along narrow streets with heavy traffic can trap vehicle exhaust beneath the leaves, temporarily worsening air quality at pedestrian height. Urban ecologists therefore emphasize that green infrastructure must be designed alongside airflow modeling and traffic management rather than treated as an isolated cosmetic upgrade.`,
    question:
      '도심 가로수 조성이 보행자 높이의 대기질에 예상치 못한 부작용을 일으킬 수 있는 조건을 밝히고, 도시 생태학자들이 제안하는 설계 방향을 지문에 근거하여 서술하시오.',
    sampleAnswer:
      '교통량이 많은 좁은 도로에 가로수를 무계획적으로 심으면 나뭇잎 아래에 차량 배기가스가 갇혀 보행자 높이의 대기질이 일시적으로 나빠질 수 있다. 이에 도시 생태학자들은 녹지 기반 시설을 단순한 미관 개선이 아니라 공기 흐름 모델링 및 교통 관리와 함께 설계해야 한다고 강조한다.',
    evidence:
      'poorly planned planting along narrow streets with heavy traffic can trap vehicle exhaust beneath the leaves / green infrastructure must be designed alongside airflow modeling and traffic management',
  },
]
