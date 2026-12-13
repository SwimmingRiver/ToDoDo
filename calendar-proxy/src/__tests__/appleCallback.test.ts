import { describe, it, expect } from "vitest";
import { handleAppleCallback } from "../handlers/appleCallback";

const post = (body: Record<string, string>) =>
  new Request("https://proxy.example.com/apple/callback", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });

// tododo://apple?… — 커스텀 스킴이라 host가 "apple"로 파싱된다.
const location = (response: Response) => new URL(response.headers.get("Location") ?? "");

describe("handleAppleCallback", () => {
  it("id_token·code·state를 tododo://apple로 넘긴다", async () => {
    const response = await handleAppleCallback(post({ id_token: "tok", code: "c", state: "s" }));
    expect(response.status).toBe(302);
    const url = location(response);
    expect(url.protocol).toBe("tododo:");
    expect(url.host).toBe("apple");
    expect(url.searchParams.get("id_token")).toBe("tok");
    expect(url.searchParams.get("code")).toBe("c");
    expect(url.searchParams.get("state")).toBe("s");
    expect(url.searchParams.has("given_name")).toBe(false);
  });

  it("user JSON의 이름을 given_name·family_name으로 넘기고 email은 넘기지 않는다", async () => {
    const user = JSON.stringify({ name: { firstName: "수영", lastName: "강" }, email: "a@b.c" });
    const url = location(await handleAppleCallback(post({ id_token: "tok", state: "s", user })));
    expect(url.searchParams.get("given_name")).toBe("수영");
    expect(url.searchParams.get("family_name")).toBe("강");
    expect(url.searchParams.has("email")).toBe(false);
    expect(url.searchParams.has("user")).toBe(false);
  });

  it("user가 깨진 JSON이면 이름 없이 토큰은 넘긴다", async () => {
    const url = location(await handleAppleCallback(post({ id_token: "tok", state: "s", user: "{not json" })));
    expect(url.searchParams.get("id_token")).toBe("tok");
    expect(url.searchParams.has("given_name")).toBe(false);
  });

  it("Apple error를 그대로 넘긴다", async () => {
    const url = location(await handleAppleCallback(post({ error: "user_cancelled_authorize", state: "s" })));
    expect(url.searchParams.get("error")).toBe("user_cancelled_authorize");
    expect(url.searchParams.get("state")).toBe("s");
  });

  it("허용하지 않은 키는 넘기지 않는다", async () => {
    const url = location(await handleAppleCallback(post({ id_token: "tok", state: "s", redirect: "https://evil" })));
    expect(url.searchParams.has("redirect")).toBe(false);
  });

  it("본문이 form이 아니면 error=invalid_request만 넘긴다", async () => {
    const request = new Request("https://proxy.example.com/apple/callback", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "x",
    });
    const url = location(await handleAppleCallback(request));
    expect([...url.searchParams.keys()]).toEqual(["error"]);
    expect(url.searchParams.get("error")).toBe("invalid_request");
  });

  it("응답에 CORS 헤더가 없다", async () => {
    const response = await handleAppleCallback(post({ id_token: "tok", state: "s" }));
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
