// 관리자 통계 일별 스냅샷. Firestore `adminStats/{YYYY-MM-DD}` 문서 스키마.
export interface AdminStatsSnapshot {
  version: 1;
  date: string; // "YYYY-MM-DD" KST
  signups: { total: number; google: number; apple: number };
  active: { d1: number; d7: number; d30: number };
  returning: { cohortSize: number; returned: number }; // D-7 가입자
  users: { total: number };
  billing: {
    trialStarted: { web: number; apple: number; google: number };
    trialing: { web: number; apple: number; google: number };
    activePaid: { paddle: number; apple: number; google: number };
    cancelScheduled: number;
  };
  todos: { created: number };
  meta: { generatedAt: string; durationMs: number };
}
