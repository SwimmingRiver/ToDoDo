export interface MakeNowOptions {
  weekday?: number; // 0=일 ~ 6=토
  month?: number; // 1~12
  day?: number; // 1~31
  hour?: number;
  minute?: number;
}

/**
 * 실제 오늘 이후(오늘 포함) 조건을 만족하는 가장 가까운 날짜의 로컬 시각을 만든다.
 * 테스트가 절대 날짜 리터럴에 의존하지 않도록 하는 헬퍼.
 */
export const makeNow = (opts: MakeNowOptions = {}): Date => {
  const { weekday, month, day, hour = 12, minute = 0 } = opts;
  const today = new Date();
  for (let i = 0; i < 366 * 8; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    if (weekday !== undefined && d.getDay() !== weekday) continue;
    if (month !== undefined && d.getMonth() + 1 !== month) continue;
    if (day !== undefined && d.getDate() !== day) continue;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute);
  }
  throw new Error("makeNow: 조건을 만족하는 날짜가 없습니다");
};
