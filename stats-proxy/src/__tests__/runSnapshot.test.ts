import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import { runSnapshot } from "../runSnapshot";
import type { Env } from "../env";

const NOW = new Date("2026-12-28T15:10:00Z");

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

// 실제 서명 경로(token 단계)를 태우기 위해 테스트용 RSA 키를 만든다.
let SA = "";
let env: Env;
beforeAll(async () => {
  const kp = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", kp.privateKey)) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`;
  SA = JSON.stringify({ client_email: "sa@p.iam.gserviceaccount.com", private_key: pem });
  env = { FIREBASE_PROJECT_ID: "p", GOOGLE_SERVICE_ACCOUNT: SA, DISCORD_WEBHOOK_URL: "https://discord.test/hook", EXCLUDED_UIDS: "" };
});

interface Opts {
  entitlementsStatus?: number;
  usersStatus?: number;
  todosStatus?: number;
  patchStatus?: number;
  discordStatus?: number;
}
const makeFetch = (opts: Opts = {}) =>
  vi.fn(async (input: any, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("oauth2.googleapis.com")) return json({ access_token: "tok", expires_in: 3600 });
    if (url.includes("accounts:batchGet")) return json({ users: [] }, opts.usersStatus ?? 200);
    if (url.includes("/entitlements")) return json({ documents: [] }, opts.entitlementsStatus ?? 200);
    if (url.includes(":runAggregationQuery"))
      return json([{ result: { aggregateFields: { n: { integerValue: "7" } } } }], opts.todosStatus ?? 200);
    if (url.includes("/adminStats/")) return json({}, opts.patchStatus ?? 200);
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

  it("정상이면 PATCH 1회, ok:true, 저장 뒤 Discord 요약 1회", async () => {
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
    const d = calls(f, (u) => u.startsWith("https://discord.test"));
    expect(d).toHaveLength(1);
    // 요약은 문서 저장이 끝난 뒤에 보낸다.
    expect(f.mock.calls.indexOf(d[0])).toBeGreaterThan(f.mock.calls.indexOf(patches[0]));
    const content = JSON.parse((d[0][1] as RequestInit).body as string).content as string;
    expect(content).toContain("관리자 통계 (2026-12-28)");
    expect(content).toContain("할 일 생성 7");
  });

  it("요약 전송이 실패해도 ok:true를 돌려준다", async () => {
    const f = makeFetch({ discordStatus: 500 });
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toEqual({ ok: true, date: "2026-12-28" });
  });

  it("웹훅 URL이 비어 있으면 성공 요약도 건너뛴다", async () => {
    const f = makeFetch();
    const r = await runSnapshot({ ...env, DISCORD_WEBHOOK_URL: "" }, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toEqual({ ok: true, date: "2026-12-28" });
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

  const discordCalls = (f: ReturnType<typeof makeFetch>) => calls(f, (u) => u.startsWith("https://discord.test"));
  const patchCalls = (f: ReturnType<typeof makeFetch>) => calls(f, (u, i) => i?.method === "PATCH");

  it("durationMs·generatedAt은 clockMs(실제 시계)를 쓴다", async () => {
    const f = makeFetch();
    const ticks = [1000, 1250];
    const r = await runSnapshot(env, NOW, {
      fetchFn: f as unknown as typeof fetch,
      clockMs: () => ticks.shift() ?? 1250,
    });
    expect(r.ok).toBe(true);
    const fields = JSON.parse((patchCalls(f)[0][1] as RequestInit).body as string).fields;
    expect(fields.meta.mapValue.fields.durationMs).toEqual({ integerValue: "250" });
    expect(fields.meta.mapValue.fields.generatedAt).toEqual({ stringValue: new Date(1000).toISOString() });
  });

  it("서비스 계정 JSON이 깨지면 token 실패, 비밀 조각이 Discord·로그에 없고 PATCH 없음", async () => {
    const f = makeFetch();
    const secret = "SECRET-PRIVATE-KEY-FRAGMENT";
    const r = await runSnapshot({ ...env, GOOGLE_SERVICE_ACCOUNT: `{"private_key": "${secret}` }, NOW, {
      fetchFn: f as unknown as typeof fetch,
    });
    expect(r).toMatchObject({ ok: false, step: "token", error: "서비스 계정 JSON을 읽을 수 없음" });
    expect(patchCalls(f)).toHaveLength(0);
    const d = discordCalls(f);
    expect(d).toHaveLength(1);
    expect((d[0][1] as RequestInit).body as string).not.toContain(secret);
    expect(JSON.stringify((console.error as any).mock.calls)).not.toContain(secret);
  });

  it.each([
    ["users", { usersStatus: 502 }, "502"],
    ["todos", { todosStatus: 503 }, "503"],
  ] as const)("%s 실패면 PATCH 없이 Discord 1회", async (stepName, opts, status) => {
    const f = makeFetch(opts);
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, step: stepName });
    expect(patchCalls(f)).toHaveLength(0);
    const d = discordCalls(f);
    expect(d).toHaveLength(1);
    const content = JSON.parse((d[0][1] as RequestInit).body as string).content as string;
    expect(content).toContain(stepName);
    expect(content).toContain(status);
  });

  it("write 실패면 PATCH 1회 시도, step write, Discord 1회", async () => {
    const f = makeFetch({ patchStatus: 500 });
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, step: "write" });
    expect(patchCalls(f)).toHaveLength(1);
    expect(discordCalls(f)).toHaveLength(1);
  });

  it("어느 단계에도 속하지 않은 예외는 unknown 단계로 알린다", async () => {
    const f = makeFetch();
    const r = await runSnapshot(env, NOW, {
      fetchFn: f as unknown as typeof fetch,
      clockMs: () => {
        throw new Error("clock boom");
      },
    });
    expect(r).toMatchObject({ ok: false, step: "unknown", error: "clock boom" });
    expect(patchCalls(f)).toHaveLength(0);
    const d = discordCalls(f);
    expect(d).toHaveLength(1);
    expect(JSON.parse((d[0][1] as RequestInit).body as string).content).toContain("단계: unknown");
  });

  it("올바르지 않은 Date여도 throw하지 않고 build 실패를 돌려준다", async () => {
    const f = makeFetch();
    const r = await runSnapshot(env, new Date(NaN), { fetchFn: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, date: "unknown", step: "build" });
    expect(patchCalls(f)).toHaveLength(0);
  });

  it("응답 본문이 JSON이 아니면 본문 조각 없이 고정 문구로 실패한다", async () => {
    const base = makeFetch();
    const secret = "BODY-FRAGMENT-xyz";
    const f = vi.fn(async (input: any, init?: RequestInit) =>
      String(input).includes("accounts:batchGet") ? new Response(`<html>${secret}`, { status: 200 }) : base(input, init),
    );
    const r = await runSnapshot(env, NOW, { fetchFn: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, step: "users", error: "users 응답 형식 오류" });
    const d = f.mock.calls.filter(([u]) => String(u).startsWith("https://discord.test"));
    expect(d).toHaveLength(1);
    expect((d[0][1] as RequestInit).body as string).not.toContain(secret);
    expect(JSON.stringify((console.error as any).mock.calls)).not.toContain(secret);
  });
});
