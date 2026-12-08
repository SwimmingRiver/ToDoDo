// KST(UTC+9) 하루 경계 테스트. 로컬 타임존에 의존하면 안 되므로
// `TZ=America/New_York npx vitest run`에서도 통과해야 한다.
import { describe, it, expect } from "vitest";
import { kstDayRange, kstDateOf } from "../kstDate.js";

describe("kstDayRange", () => {
  it("00:10 KST 실행 시 어제(KST) 하루 범위를 돌려준다", () => {
    expect(kstDayRange(new Date("2026-12-28T15:10:00Z"))).toEqual({
      date: "2026-12-28",
      startMs: Date.parse("2026-12-27T15:00:00Z"),
      endMs: Date.parse("2026-12-28T15:00:00Z"),
    });
  });

  it("KST 23:59에는 어제가 하루 전 날짜다", () => {
    expect(kstDayRange(new Date("2026-12-28T14:59:00Z")).date).toBe("2026-12-27");
  });

  it("offsetDays 0은 KST 오늘이다", () => {
    expect(kstDayRange(new Date("2026-12-28T15:10:00Z"), 0)).toEqual({
      date: "2026-12-29",
      startMs: Date.parse("2026-12-28T15:00:00Z"),
      endMs: Date.parse("2026-12-29T15:00:00Z"),
    });
  });
});

describe("kstDateOf", () => {
  it("UTC 15:00은 KST 다음 날 0시라 해가 넘어간다", () => {
    expect(kstDateOf(Date.parse("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
  });
});
