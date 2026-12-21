import { describe, it, expect, vi } from "vitest";
import worker from "../index";
import type { Env } from "../env";

vi.mock("../handlers/disconnect", () => ({
  handleDisconnect: vi.fn().mockRejectedValue(new Error("KV binding missing")),
}));

const makeEnv = (): Env => ({
  CALENDAR_TOKENS: {} as never,
  FIREBASE_PROJECT_ID: "tododo-test",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  CLIENT_APP_URL: "https://app.example.com",
  APPLE_SERVICES_ID: "com.example.web",
  APPLE_TEAM_ID: "TEAM123",
  APPLE_SIGNIN_KEY_ID: "KEY123",
  APPLE_SIGNIN_PRIVATE_KEY: "unused",
});

describe("fetch", () => {
  it("/oauth/confirm은 POST만 받는다 — GET은 404", async () => {
    const res = await worker.fetch(new Request("https://proxy.example.com/oauth/confirm"), makeEnv());
    expect(res.status).toBe(404);
  });

  it("/oauth/confirm POST는 핸들러로 가고 허용 origin에 CORS를 붙인다(인증 없으면 401)", async () => {
    const res = await worker.fetch(
      new Request("https://proxy.example.com/oauth/confirm", {
        method: "POST",
        headers: { Origin: "https://app.example.com" },
        body: "{}",
      }),
      makeEnv(),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://app.example.com");
  });

  it("/apple/callback은 POST만 받는다 — GET은 404", async () => {
    const response = await worker.fetch(new Request("https://proxy.example.com/apple/callback"), makeEnv());
    expect(response.status).toBe(404);
  });

  it("/apple/callback POST는 앱 딥링크로 302하고 CORS 헤더를 붙이지 않는다", async () => {
    const request = new Request("https://proxy.example.com/apple/callback", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: "https://appleid.apple.com" },
      body: new URLSearchParams({ id_token: "tok", state: "s" }),
    });
    const response = await worker.fetch(request, makeEnv());
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(/^tododo:\/\/apple\?/);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("/apple/revoke는 POST만 받는다 — GET은 404", async () => {
    const response = await worker.fetch(new Request("https://proxy.example.com/apple/revoke"), makeEnv());
    expect(response.status).toBe(404);
  });

  it("/apple/revoke POST는 핸들러로 가고 CORS 헤더를 붙이지 않는다(인증 없으면 401)", async () => {
    const request = new Request("https://proxy.example.com/apple/revoke", {
      method: "POST",
      headers: { Origin: "https://app.example.com" },
      body: JSON.stringify({ code: "c" }),
    });
    const response = await worker.fetch(request, makeEnv());
    expect(response.status).toBe(401);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("핸들러가 예외를 던져도 CORS 헤더가 붙은 500 응답으로 변환한다", async () => {
    const request = new Request("https://proxy.example.com/disconnect", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", Origin: "https://app.example.com" },
    });
    const response = await worker.fetch(request, makeEnv());
    expect(response.status).toBe(500);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://app.example.com");
  });

  it("localhost 개발 서버 origin은 어떤 포트든 그대로 반사한다", async () => {
    const request = new Request("https://proxy.example.com/disconnect", {
      method: "OPTIONS",
      headers: { Origin: "http://localhost:5174" },
    });
    const response = await worker.fetch(request, makeEnv());
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5174");
  });

  it("FIREBASE_PROJECT_ID로부터 유도된 firebaseapp.com 기본 도메인 origin도 허용한다", async () => {
    const request = new Request("https://proxy.example.com/disconnect", {
      method: "OPTIONS",
      headers: { Origin: "https://tododo-test.firebaseapp.com" },
    });
    const response = await worker.fetch(request, makeEnv());
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://tododo-test.firebaseapp.com",
    );
  });

  it("허용 목록에 없는 origin은 Access-Control-Allow-Origin을 붙이지 않는다", async () => {
    const request = new Request("https://proxy.example.com/disconnect", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example.com" },
    });
    const response = await worker.fetch(request, makeEnv());
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
