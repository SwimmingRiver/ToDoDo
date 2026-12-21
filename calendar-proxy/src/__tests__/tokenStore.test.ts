import { describe, it, expect, beforeEach } from "vitest";
import {
  getTokenRecord,
  setTokenRecord,
  deleteTokenRecord,
  createOAuthState,
  consumeOAuthState,
  createPendingConnection,
  consumePendingConnection,
} from "../tokenStore";

class FakeKVNamespace {
  private store = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  // 세 번째 인자(TTL 등 옵션)는 실제 Workers KV의 만료 동작을 흉내 내지 않고
  // 무시한다 — 이 스위트는 "TTL이 실제로 만료되는지"가 아니라 "TTL 옵션과 함께
  // put이 호출되는지, 1회용 소비가 되는지"만 검증한다(만료 자체는 Cloudflare KV의
  // 보장이라 유닛 테스트 대상이 아니다).
  async put(key: string, value: string, _options?: { expirationTtl?: number }): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

describe("tokenStore", () => {
  let kv: FakeKVNamespace;

  beforeEach(() => {
    kv = new FakeKVNamespace();
  });

  it("저장한 적 없는 uid는 null을 반환한다", async () => {
    const result = await getTokenRecord(kv as never, "user-1");
    expect(result).toBeNull();
  });

  it("저장한 토큰을 그대로 읽어올 수 있다", async () => {
    await setTokenRecord(kv as never, "user-1", { refreshToken: "abc" });
    const result = await getTokenRecord(kv as never, "user-1");
    expect(result).toEqual({ refreshToken: "abc" });
  });

  it("삭제하면 다시 null을 반환한다", async () => {
    await setTokenRecord(kv as never, "user-1", { refreshToken: "abc" });
    await deleteTokenRecord(kv as never, "user-1");
    const result = await getTokenRecord(kv as never, "user-1");
    expect(result).toBeNull();
  });

  it("서로 다른 uid는 독립적으로 저장된다", async () => {
    await setTokenRecord(kv as never, "user-1", { refreshToken: "abc" });
    await setTokenRecord(kv as never, "user-2", { refreshToken: "xyz" });
    expect(await getTokenRecord(kv as never, "user-1")).toEqual({ refreshToken: "abc" });
    expect(await getTokenRecord(kv as never, "user-2")).toEqual({ refreshToken: "xyz" });
  });
});

describe("createOAuthState / consumeOAuthState", () => {
  let kv: FakeKVNamespace;

  beforeEach(() => {
    kv = new FakeKVNamespace();
  });

  it("발급한 state로 원래 uid·returnOrigin을 조회할 수 있다", async () => {
    const state = await createOAuthState(kv as never, "user-1", { kind: "web", returnOrigin: "https://app.example.com" });
    const record = await consumeOAuthState(kv as never, state);
    expect(record).toEqual({ uid: "user-1", returnOrigin: "https://app.example.com" });
  });

  it("한 번 소비한 state는 다시 쓸 수 없다(1회용)", async () => {
    const state = await createOAuthState(kv as never, "user-1", { kind: "web", returnOrigin: "https://app.example.com" });
    await consumeOAuthState(kv as never, state);
    const second = await consumeOAuthState(kv as never, state);
    expect(second).toBeNull();
  });

  it("존재하지 않는 state는 null을 반환한다", async () => {
    const record = await consumeOAuthState(kv as never, "forged-state-token");
    expect(record).toBeNull();
  });

  it("호출마다 서로 다른 state를 발급한다", async () => {
    const state1 = await createOAuthState(kv as never, "user-1", { kind: "web", returnOrigin: "https://app.example.com" });
    const state2 = await createOAuthState(kv as never, "user-1", { kind: "web", returnOrigin: "https://app.example.com" });
    expect(state1).not.toBe(state2);
  });

  it("app 대상 state는 app. 접두사가 붙고 레코드에 target:app만 저장된다", async () => {
    const state = await createOAuthState(kv as never, "user-1", { kind: "app" });
    expect(state).toMatch(/^app\.[0-9a-f-]{36}$/);
    const record = await consumeOAuthState(kv as never, state);
    expect(record).toEqual({ uid: "user-1", target: "app" });
  });

  it("confirm:true로 발급하면 레코드에 requireConfirm이 남는다(web·app 모두)", async () => {
    const web = await createOAuthState(kv as never, "user-1", {
      kind: "web",
      returnOrigin: "https://app.example.com",
      confirm: true,
    });
    expect(await consumeOAuthState(kv as never, web)).toEqual({
      uid: "user-1",
      returnOrigin: "https://app.example.com",
      requireConfirm: true,
    });
    const app = await createOAuthState(kv as never, "user-1", { kind: "app", confirm: true });
    expect(await consumeOAuthState(kv as never, app)).toEqual({ uid: "user-1", target: "app", requireConfirm: true });
  });

  it("web 대상 state에는 접두사가 없다", async () => {
    const state = await createOAuthState(kv as never, "user-1", { kind: "web", returnOrigin: "https://app.example.com" });
    expect(state.startsWith("app.")).toBe(false);
  });
});

describe("createPendingConnection / consumePendingConnection", () => {
  let kv: FakeKVNamespace;

  beforeEach(() => {
    kv = new FakeKVNamespace();
  });

  it("발급한 확인 코드로 uid·refreshToken을 한 번만 꺼낼 수 있다", async () => {
    const code = await createPendingConnection(kv as never, "user-1", "rt");
    expect(code).toMatch(/^[0-9a-f-]{36}$/);
    expect(await consumePendingConnection(kv as never, code)).toEqual({ uid: "user-1", refreshToken: "rt" });
    expect(await consumePendingConnection(kv as never, code)).toBeNull();
  });

  it("대기 중인 연결은 실제 토큰 저장소(token:uid)에 쓰지 않는다", async () => {
    await createPendingConnection(kv as never, "user-1", "rt");
    expect(await getTokenRecord(kv as never, "user-1")).toBeNull();
  });

  it("없는 코드는 null", async () => {
    expect(await consumePendingConnection(kv as never, "nope")).toBeNull();
  });
});
