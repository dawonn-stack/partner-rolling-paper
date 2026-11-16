// 온기를 나눠요 — 설정 파일
// BACKEND: 'local'    → 브라우저 localStorage (프로토타입/데모용)
//          'supabase' → Supabase Postgres (빌링 없이 무료 운영용, 아래 SUPABASE 설정 필요)
//          'firebase' → Cloud Firestore (Firebase 운영용, 아래 FIREBASE 설정 필요)
window.WARM_CONFIG = {
  BACKEND: 'supabase',

  // [추천] Vercel + Supabase 무료 운영 시: Supabase 대시보드 > Project Settings > API 값 입력
  SUPABASE: {
    url: 'https://jxliqjmxujudoulbxgrl.supabase.co',
    anonKey: 'sb_publishable_lKKuV7vOsZz-7wMtlw4pXA_7tTU9x6c',
  },

  // Firebase 사용 시: Firebase 콘솔 > 프로젝트 설정 > 웹 앱 구성값 입력
  FIREBASE: {
    apiKey: '',
    authDomain: '',
    projectId: '',
    appId: '',
  },
  COLLECTION: 'warm_messages_2026',

  EVENT_NAME: '2026 Google Cloud Partner Appreciation Day',
  MAX_LENGTH: 100,
  // 이 개수만큼 모이면 난로 온도가 100°C 에 도달
  GOAL_COUNT: 200,
  // 난로 곁 카드 목록: 한 번에 불러와 보여줄 장수 ("카드 더 보기"로 이어서 불러옴)
  PAGE_SIZE: 48,
  // local 모드에서 첫 화면이 비어 보이지 않도록 샘플 메시지 노출 (운영 시 false)
  SEED_SAMPLES: false,

  RECIPIENTS: [
    { id: 'all', label: '모두에게' },
    { id: 'google', label: 'Google Cloud 파트너팀에게' },
    { id: 'partner', label: '특정 파트너사에게' },
  ],

  PARTNERS: [
    '메가존소프트', '메가존클라우드', '클루커스', 'GS 네오텍', 'LG CNS',
    '베스핀 글로벌', '삼성 SDS', '클로잇', '에이클런', 'SBC Tech',
    '골든플래닛', 'TPCG', 'HIST',
  ],

  SNACKS: [
    { id: 'hotteok', name: '꿀호떡', img: 'assets/snack_hotteok.jpg', emoji: '🥞', tone: '#E9A86B',
      line: '한 입 베어 물면 꿀처럼 번지는 고마움' },
    { id: 'mandu', name: '손만두', img: 'assets/snack_mandu.jpg', emoji: '🥟', tone: '#E8C9A0',
      line: '한 알 한 알 빚은 정성 어린 고마움' },
    { id: 'hoppang', name: '호빵', img: 'assets/snack_hoppang.jpg', emoji: '🍡', tone: '#F0D6B8',
      line: '속까지 따끈한 포근한 안부' },
    { id: 'bungeoppang', name: '붕어빵', img: 'assets/snack_bungeoppang.jpg', emoji: '🐟', tone: '#D99A55',
      line: '함께라서 더 바삭했던 한 해' },
    { id: 'goguma', name: '군고구마', img: 'assets/snack_goguma.jpg', emoji: '🍠', tone: '#B5653F',
      line: '호호 불어 나눠 먹고 싶은 마음' },
    { id: 'hotchoco', name: '핫초코', img: 'assets/snack_hotchoco.jpg', emoji: '☕', tone: '#8A5A3C',
      line: '달콤하게 채워줄 내년의 에너지' },
  ],
};
