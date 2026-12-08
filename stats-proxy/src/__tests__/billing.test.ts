import { describe, it, expect, vi } from "vitest";
import { kstDayRange } from "@tododo/core/dist/adminStats/index.js";
import { normalizeEntitlement, type EntitlementDoc } from "@tododo/core/dist/entitlement/index.js";
import { createBillingCounter, scanEntitlements } from "../billing";

// 시스템 시간 대신 명시적 기준: D = KST 어제, now = D 다음 날 00:10 KST.
const day = kstDayRange(new Date("2026-12-28T15:10:00Z"), -1);
const NOW = day.endMs + 10 * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const inDay = iso(day.startMs + 3_600_000);
const future = iso(NOW + 5 * 86_400_000);
const past = iso(NOW - 86_400_000);

const rec = (o: Record<string, unknown> = {}) => ({
  status: "active", premiumUntil: future, cancelAt: null, currentPeriodEnd: null,
  autoRenew: true, startedAt: null, updatedAt: "", ...o,
});
const mk = (sources: Record<string, unknown>) =>
  ({ uid: "u", doc: { sources } as unknown as EntitlementDoc });
const run = (docs: { uid: string; doc: EntitlementDoc }[], excluded = new Set<string>()) => {
  const counter = createBillingCounter(day, NOW, excluded);
  for (const { uid, doc } of docs) counter.add(uid, doc);
  return counter.result();
};

describe("createBillingCounter", () => {
  it("web 체험은 상태가 canceled여도 D에 시작했으면 trialStarted로 센다(trialing은 0)", () => {
    const r = run([mk({ trial: rec({ status: "canceled", startedAt: inDay }) })]);
    expect(r.trialStarted.web).toBe(1);
    expect(r.trialing.web).toBe(0);
  });

  it("apple·google 체험은 상태가 canceled면 trialStarted로 세지 않는다(알려진 한계)", () => {
    const r = run([
      mk({ apple: rec({ status: "canceled", startedAt: inDay, environment: "Production" }) }),
      mk({ google: rec({ status: "active", startedAt: inDay, environment: "Production" }) }),
    ]);
    expect(r.trialStarted).toEqual({ web: 0, apple: 0, google: 0 });
  });

  it("add를 여러 번 호출해 누적 집계한다", () => {
    const c = createBillingCounter(day, NOW, new Set());
    c.add("a", mk({ paddle: rec() }).doc);
    c.add("b", mk({ paddle: rec() }).doc);
    expect(c.result().activePaid.paddle).toBe(2);
  });

  it("trial source 체험 시작·진행 중은 web으로 센다", () => {
    const r = run([mk({ trial: rec({ status: "trialing", startedAt: inDay }) })]);
    expect(r.trialStarted.web).toBe(1);
    expect(r.trialing.web).toBe(1);
  });

  it("apple Production 체험은 세고 Sandbox는 모두 무시한다", () => {
    const a = (environment: string) => mk({ apple: rec({ status: "trialing", startedAt: inDay, environment }) });
    const r = run([a("Production")]);
    expect(r.trialStarted.apple).toBe(1);
    expect(r.trialing.apple).toBe(1);
    expect(run([a("Sandbox")])).toEqual({
      trialStarted: { web: 0, apple: 0, google: 0 },
      trialing: { web: 0, apple: 0, google: 0 },
      activePaid: { paddle: 0, apple: 0, google: 0 },
      cancelScheduled: 0,
    });
  });

  it("google Sandbox는 무시한다", () => {
    const r = run([mk({ google: rec({ environment: "Sandbox", autoRenew: false }) })]);
    expect(r.activePaid.google).toBe(0);
    expect(r.cancelScheduled).toBe(0);
  });

  it("체험이 D 밖에서 시작했으면 trialStarted는 0, trialing은 유지", () => {
    const r = run([mk({ trial: rec({ status: "trialing", startedAt: iso(day.startMs - 1) }) })]);
    expect(r.trialStarted.web).toBe(0);
    expect(r.trialing.web).toBe(1);
  });

  it("paddle active·past_due는 세고 만료·trialing은 안 센다", () => {
    expect(run([mk({ paddle: rec() })]).activePaid.paddle).toBe(1);
    expect(run([mk({ paddle: rec({ status: "past_due" }) })]).activePaid.paddle).toBe(1);
    expect(run([mk({ paddle: rec({ premiumUntil: past }) })]).activePaid.paddle).toBe(0);
    expect(run([mk({ paddle: rec({ status: "trialing" }) })]).activePaid.paddle).toBe(0);
  });

  it("해지 예약: apple autoRenew false, paddle cancelAt, 사용자당 1", () => {
    expect(run([mk({ apple: rec({ environment: "Production", autoRenew: false }) })]).cancelScheduled).toBe(1);
    expect(run([mk({ paddle: rec({ cancelAt: future }) })]).cancelScheduled).toBe(1);
    const both = mk({
      apple: rec({ environment: "Production", autoRenew: false }),
      paddle: rec({ cancelAt: future }),
    });
    expect(run([both]).cancelScheduled).toBe(1);
  });

  it("manual은 어디에도 안 세고 excluded uid는 전부 0", () => {
    const m = run([mk({ manual: rec() })]);
    expect(m.activePaid).toEqual({ paddle: 0, apple: 0, google: 0 });
    expect(m.cancelScheduled).toBe(0);
    const ex = run([{ uid: "me", doc: mk({ paddle: rec(), trial: rec({ status: "trialing", startedAt: inDay }) }).doc }], new Set(["me"]));
    expect(ex.activePaid.paddle).toBe(0);
    expect(ex.trialStarted.web).toBe(0);
  });

  it("google Production: 체험·유료·해지 예약을 센다", () => {
    const t = run([mk({ google: rec({ status: "trialing", startedAt: inDay, environment: "Production" }) })]);
    expect(t.trialStarted.google).toBe(1);
    expect(t.trialing.google).toBe(1);
    expect(run([mk({ google: rec({ environment: "Production" }) })]).activePaid.google).toBe(1);
    expect(run([mk({ google: rec({ environment: "Production", autoRenew: false }) })]).cancelScheduled).toBe(1);
  });

  it("apple Production active는 activePaid.apple로 센다", () => {
    expect(run([mk({ apple: rec({ environment: "Production" }) })]).activePaid.apple).toBe(1);
  });

  it("web 체험이 trialing이어도 premiumUntil이 과거면 trialing.web 0", () => {
    const r = run([mk({ trial: rec({ status: "trialing", premiumUntil: past, startedAt: inDay }) })]);
    expect(r.trialing.web).toBe(0);
  });

  it("excluded uid의 apple·google Production 기록도 전부 0", () => {
    const doc = mk({
      apple: rec({ environment: "Production", autoRenew: false }),
      google: rec({ status: "trialing", startedAt: inDay, environment: "Production" }),
    }).doc;
    expect(run([{ uid: "me", doc }], new Set(["me"]))).toEqual({
      trialStarted: { web: 0, apple: 0, google: 0 },
      trialing: { web: 0, apple: 0, google: 0 },
      activePaid: { paddle: 0, apple: 0, google: 0 },
      cancelScheduled: 0,
    });
  });

  it("sources가 비어 있거나 없어도 예외가 없다", () => {
    expect(() => run([{ uid: "u", doc: {} as EntitlementDoc }, mk({})])).not.toThrow();
  });
});

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const scan = async (args: Parameters<typeof scanEntitlements>[0]) => {
  const out: { uid: string; doc: EntitlementDoc }[] = [];
  await scanEntitlements({ ...args, onDoc: (uid, doc) => out.push({ uid, doc }) });
  return out;
};

describe("scanEntitlements", () => {
  it("nextPageToken으로 이어 받고 이름 끝 세그먼트를 uid로 쓴다", async () => {
    const base = "projects/p/databases/(default)/documents/entitlements";
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        jsonRes({
          documents: [{ name: `${base}/uidA`, fields: { plan: { stringValue: "premium" }, status: { stringValue: "active" } } }],
          nextPageToken: "T2",
        }),
      )
      .mockResolvedValueOnce(jsonRes({ documents: [{ name: `${base}/uidB` }] }));
    const out = await scan({ projectId: "p", getToken: async () => "tok", fetchFn: fetchFn as unknown as typeof fetch, onDoc: () => {} });
    expect(out.map((d) => d.uid)).toEqual(["uidA", "uidB"]);
    expect(out[0].doc).toEqual(normalizeEntitlement({ plan: "premium", status: "active" }));
    expect(out[1].doc.sources).toEqual({});
    const [u1, i1] = fetchFn.mock.calls[0];
    expect(u1).toContain("/documents/entitlements?pageSize=300");
    expect(u1).not.toContain("pageToken");
    expect(i1.headers.Authorization).toBe("Bearer tok");
    expect(fetchFn.mock.calls[1][0]).toContain("pageToken=T2");
  });

  it("문서가 없으면 onDoc을 호출하지 않는다", async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonRes({}));
    expect(await scan({ projectId: "p", getToken: async () => "t", fetchFn: fetchFn as unknown as typeof fetch, onDoc: () => {} })).toEqual([]);
  });

  it("200이 아니면 상태만 담아 던진다", async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonRes({}, 503));
    await expect(
      scan({ projectId: "p", getToken: async () => "t", fetchFn: fetchFn as unknown as typeof fetch, onDoc: () => {} }),
    ).rejects.toThrow("entitlements 조회 실패 (503)");
  });
});
