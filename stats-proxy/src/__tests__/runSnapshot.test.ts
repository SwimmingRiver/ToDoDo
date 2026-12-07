import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { runSnapshot } from "../runSnapshot";
import type { Env } from "../env";

const NOW = new Date("2026-12-28T15:10:00Z");
const SA = JSON.stringify({
  client_email: "sa@p.iam.gserviceaccount.com",
  private_key: "unused",
  token_uri: "https://oauth2.googleapis.com/token",
});

const env: Env = {
  FIREBASE_PROJECT_ID: "p",
  GOOGLE_SERVICE_ACCOUNT: SA,
  DISCORD_WEBHOOK_URL: "https://discord.test/hook",
  EXCLUDED_UIDS: "",
};

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

// getToken을 우회하기 위해 googleAuth를 목으로 대체한다.
vi.mock("../googleAuth", async (orig) => {
  const actual = await orig<typeof import("../googleAuth")>();
  return {
    ...actual,
    parseServiceAccount: vi.fn(() => ({})),
    GoogleTokenProvider: class {
      getToken = async () => "tok";
    },
  };
});

const makeFetch = (opts: { entitlementsStatus?: number; discordStatus?: number } = {}) =>
  vi.fn(async (input: any, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("accounts:batchGet")) return json({ users: [] });
    if (url.includes("/entitlements")) {
      return opts.entitlementsStatus && opts.entitlementsStatus !== 200
        ? json({}, opts.entitlementsStatus)
        : json({ documents: [] });
    }
    if (url.includes(":runAggregationQuery"))
      return json([{ result: { aggregateFields: { n: { integerValue: "7" } } } }]);
    if (url.includes("/adminStats/")) return json({});
    if (url.startsWith("https://discord.test")) return new Response(null, { status: opts.discordStatus ?? 204 });
    throw new Error(`unexpected ${url} ${init?.method}`);
  });

const calls = (f: ReturnType<typeof makeFetch>, pred: (u: string, init?: RequestInit) => boolean) =>
  f.mock.calls.filter(([u, i]) => pred(String(u), i as RequestInit | undefined));

describe("runSnapshot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("정상이면 PATCH 1회, ok:true, Discord 0회", async () => {
    const f = makeFetch();
    let t = 1000;
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch, nowMs: () => (t += 50) });
    expect(r).toEqual({ ok: true, date: "2026-12-28" });
    const patches = calls(f, (u, i) => i?.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(String(patches[0][0])).toContain("/adminStats/2026-12-28");
    const body = JSON.parse((patches[0][1] as RequestInit).body as string);
    expect(body.fields.todos.mapValue.fields.created).toEqual({ integerValue: "7" });
    expect(body.fields.meta.mapValue.fields.durationMs.integerValue).toMatch(/^\d+$/);
    expect(calls(f, (u) => u.startsWith("https://discord.test"))).toHaveLength(0);
  });

  it("entitlements 500이면 billing 실패, PATCH 없음, Discord 1회(uid 없음)", async () => {
    const f = makeFetch({ entitlementsStatus: 500 });
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, date: "2026-12-28", step: "billing" });
    expect(calls(f, (u, i) => i?.method === "PATCH")).toHaveLength(0);
    const d = calls(f, (u) => u.startsWith("https://discord.test"));
    expect(d).toHaveLength(1);
    const content = JSON.parse((d[0][1] as RequestInit).body as string).content as string;
    expect(content).toContain("billing");
    expect(content).toContain("500");
  });

  it("Discord도 실패하면 예외 없이 같은 결과를 돌려준다", async () => {
    const f = makeFetch({ entitlementsStatus: 500, discordStatus: 500 });
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, step: "billing" });
  });

  it("웹훅 URL이 비어 있으면 알림을 건너뛴다", async () => {
    const f = makeFetch({ entitlementsStatus: 500 });
    const r = await runSnapshot({ ...env, DISCORD_WEBHOOK_URL: "" }, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r.ok).toBe(false);
    expect(calls(f, (u) => u.startsWith("https://discord.test"))).toHaveLength(0);
  });
});
