import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AI_PLAN_DAILY_LIMIT, PREMIUM_BENEFITS } from "../config";

describe("PREMIUM_BENEFITS", () => {
  it("프리미엄 혜택 3가지를 순서대로 가진다", () => {
    expect(PREMIUM_BENEFITS.map((b) => b.title)).toEqual([
      "AI 할 일 플랜",
      "구글 캘린더 연동",
      "완료 통계",
    ]);
    for (const benefit of PREMIUM_BENEFITS) {
      expect(benefit.description.length).toBeGreaterThan(0);
      expect(benefit.icon).toBeDefined();
    }
  });

  // 결제 전에 조건을 알려야 "생각과 다르다"는 실망·환불이 줄어든다.
  it("AI 플랜은 하루 사용 한도를, 캘린더 연동은 한 방향이라는 점을 적는다", () => {
    const [ai, calendar] = PREMIUM_BENEFITS;
    expect(ai.description).toContain(`하루 ${AI_PLAN_DAILY_LIMIT}회`);
    expect(calendar.description).toContain("할 일을 구글 캘린더로 보내고");
    // Google OAuth 검증: 홈페이지에 일정을 읽어 보여 준다는 목적이 있어야 한다
    expect(calendar.description).toContain("구글 일정도 ToDoDo 캘린더에서 함께 봐요");
    expect(calendar.description).toContain("구글에서 고친 할 일은 ToDoDo에 반영되지 않아요");
  });
});

describe("AI_PLAN_DAILY_LIMIT", () => {
  // 실제 한도는 ai-proxy가 정한다. 표시 값이 서버 한도와 어긋나면 약속과 다른 안내가 된다.
  it("ai-proxy wrangler.toml의 DAILY_LIMIT와 같다", () => {
    const toml = readFileSync(path.resolve(__dirname, "../../../../../ai-proxy/wrangler.toml"), "utf8");
    const match = toml.match(/^DAILY_LIMIT\s*=\s*"(\d+)"/m);
    expect(match).not.toBeNull();
    expect(AI_PLAN_DAILY_LIMIT).toBe(Number(match![1]));
  });
});
