/** 이 거리(pt) 이상 가로로 밀어야 주를 넘긴다 — 줄 탭·세로 움직임과 구분한다. */
export const SWIPE_MIN_DISTANCE = 50;

/** 세로 스크롤과 같이 쓸 때 가로 밀기로 판단하는 거리(pt). 스크롤이 먼저 시작하면 밀기를 놓친다. */
export const SWIPE_CLAIM_DISTANCE = 10;

/** 세로보다 가로로 뚜렷하게 움직이기 시작했는지. 주를 넘길지는 손을 뗄 때 swipeDirection으로 정한다. */
export const isHorizontalMove = (dx: number, dy: number): boolean =>
  Math.abs(dx) >= SWIPE_CLAIM_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5;

/** 왼쪽으로 밀면 1(다음 주), 오른쪽이면 -1(이전 주), 짧거나 세로가 더 크면 0. */
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}
