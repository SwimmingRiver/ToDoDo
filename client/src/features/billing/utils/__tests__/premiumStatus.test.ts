import { describe, it, expect } from "vitest";
import { getPremiumStatus } from "../premiumStatus";

const DAY = new Date(2030, 0, 15, 12);
const store = { kind: "store", store: "apple", until: DAY, canceling: false, pastDue: false } as const;

describe("getPremiumStatus", () => {
  it("이용 중이 아니면 표시하지 않는다", () => {
    expect(getPremiumStatus({ kind: "offer", canTrial: true })).toBeNull();
  });

  it.each([
    [{ kind: "trialing", until: DAY, daysLeft: 3 }, "체험 3일 남음"],
    [{ kind: "active", nextBillingAt: DAY, canManage: true }, "다음 결제일 1월 15일"],
    [{ kind: "active", nextBillingAt: null, canManage: false }, "이용 중"],
    [{ kind: "canceling", until: DAY }, "1월 15일까지 이용"],
    [store, "이용 중"],
    [{ ...store, canceling: true }, "1월 15일까지 이용"],
  ] as const)("%o → %s", (view, text) => {
    expect(getPremiumStatus(view)).toEqual({ text, needsAttention: false });
  });

  it("결제에 실패했으면 어디서 결제했든 확인이 필요하다고 알린다", () => {
    const expected = { text: "결제 확인 필요", needsAttention: true };
    expect(getPremiumStatus({ kind: "pastDue" })).toEqual(expected);
    expect(getPremiumStatus({ ...store, pastDue: true })).toEqual(expected);
  });
});
