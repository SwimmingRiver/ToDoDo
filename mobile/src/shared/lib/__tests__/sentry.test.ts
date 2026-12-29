import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import type { ErrorEvent } from "@sentry/react-native";
import { addLifecycleBreadcrumb, addNavigationBreadcrumb, filterBreadcrumb, initSentry, reportError, scrubEvent } from "../sentry";

const sentry = jest.requireMock("@sentry/react-native") as {
  init: jest.Mock;
  captureException: jest.Mock;
  addBreadcrumb: jest.Mock;
  setTags: jest.Mock;
};
const updates = jest.requireMock("expo-updates") as {
  isEmbeddedLaunch: boolean;
  updateId: string | null;
  channel: string | null;
};

const g = globalThis as unknown as { __DEV__: boolean };

describe("scrubEvent", () => {
  it("허용 필드만 남기고 extra·user.email·contexts.device는 버린다", () => {
    const out = scrubEvent({
      type: undefined,
      event_id: "e1",
      message: "m",
      level: "error",
      release: "r",
      dist: "1",
      exception: { values: [{ type: "Error", value: "boom" }] },
      extra: { todo: { title: "비밀" } },
      user: { id: "u1", email: "a@b.c" },
      contexts: {
        os: { name: "iOS" },
        app: { app_version: "1.0.0" },
        device: { model: "iPhone18,1" },
        todo: { title: "비밀" },
      },
    } as ErrorEvent);

    expect(out.extra).toBeUndefined();
    expect(out.user).toEqual({ id: "u1" });
    expect(out.contexts).toEqual({ os: { name: "iOS" }, app: { app_version: "1.0.0" }, react: undefined });
    expect(out.release).toBe("r");
    expect(out.dist).toBe("1");
    expect(out.exception).toEqual({ values: [{ type: "Error", value: "boom" }] });
    expect(JSON.stringify(out)).not.toContain("비밀");
    expect(JSON.stringify(out)).not.toContain("iPhone18,1");
  });

  it("breadcrumb은 navigation/fetch/xhr만, url 쿼리 제거, message 제거", () => {
    const out = scrubEvent({
      type: undefined,
      breadcrumbs: [
        { category: "fetch", message: "x", data: { url: "https://a.dev/p?token=1", method: "POST", body: "비밀" } },
        { category: "touch", message: "할 일 제목" },
        { category: "console", message: "비밀" },
        { category: "navigation", data: { from: "Home", to: "TodoDetail" } },
      ],
    } as ErrorEvent);

    expect(out.breadcrumbs).toHaveLength(2);
    expect(out.breadcrumbs?.[0]).toMatchObject({ category: "fetch", data: { url: "https://a.dev/p", method: "POST" } });
    expect(out.breadcrumbs?.[0].message).toBeUndefined();
    expect(out.breadcrumbs?.[0].data).not.toHaveProperty("body");
    expect(out.breadcrumbs?.[1]).toMatchObject({ category: "navigation", data: { from: "Home", to: "TodoDetail" } });
  });

  it("소스맵 매칭용 debug_meta는 그대로 둔다", () => {
    const debugMeta = { images: [{ type: "sourcemap", code_file: "app:///index.bundle", debug_id: "abc" }] };
    const out = scrubEvent({ type: undefined, debug_meta: debugMeta } as ErrorEvent);
    expect(out.debug_meta).toEqual(debugMeta);
  });

  it("url의 #fragment도 제거한다", () => {
    const out = scrubEvent({
      type: undefined,
      breadcrumbs: [{ category: "navigation", data: { from: "tododo://calendar#code=secret", to: "Home" } }],
    } as ErrorEvent);
    expect(out.breadcrumbs?.[0].data).toEqual({ from: "tododo://calendar", to: "Home" });
  });

  it("request는 보내지 않는다", () => {
    const out = scrubEvent({ type: undefined, request: { url: "x", data: "비밀" } } as ErrorEvent);
    expect(out.request).toBeUndefined();
  });
});

describe("initSentry", () => {
  const originalDev = g.__DEV__;
  const originalDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  const originalUpdates = { ...updates };

  beforeEach(() => {
    sentry.init.mockClear();
    sentry.setTags.mockClear();
  });
  afterEach(() => {
    Object.assign(updates, originalUpdates);
    g.__DEV__ = originalDev;
    if (originalDsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    else process.env.EXPO_PUBLIC_SENTRY_DSN = originalDsn;
  });

  it("__DEV__에서는 DSN이 있어도 init하지 않는다", () => {
    g.__DEV__ = true;
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://k@o0.ingest.sentry.io/0";
    initSentry();
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it("DSN이 없으면 init하지 않는다", () => {
    g.__DEV__ = false;
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    initSentry();
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it("운영+DSN이면 sendDefaultPii:false로 init하고 beforeSend가 스크러빙한다", () => {
    g.__DEV__ = false;
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://k@o0.ingest.sentry.io/0";
    initSentry();

    expect(sentry.init).toHaveBeenCalledTimes(1);
    const options = sentry.init.mock.calls[0][0] as {
      dsn: string;
      sendDefaultPii: boolean;
      beforeSend: (e: ErrorEvent) => ErrorEvent;
    };
    expect(options.dsn).toBe("https://k@o0.ingest.sentry.io/0");
    expect(options.sendDefaultPii).toBe(false);
    const sent = options.beforeSend({ type: undefined, extra: { title: "비밀" }, message: "m" } as ErrorEvent);
    expect(sent.extra).toBeUndefined();
    expect(sent.message).toBe("m");
  });

  it("beforeBreadcrumb로 네이티브에 동기화되기 전에 breadcrumb을 거른다", () => {
    g.__DEV__ = false;
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://k@o0.ingest.sentry.io/0";
    initSentry();
    const { beforeBreadcrumb } = sentry.init.mock.calls[0][0] as {
      beforeBreadcrumb: (b: Record<string, unknown>) => Record<string, unknown> | null;
    };
    expect(beforeBreadcrumb({ category: "touch", message: "할 일 제목" })).toBeNull();
    expect(beforeBreadcrumb({ category: "console", message: "비밀" })).toBeNull();
    const kept = beforeBreadcrumb({ category: "fetch", message: "x", data: { url: "https://a.dev/p?t=1", body: "비밀" } });
    expect(kept).toMatchObject({ category: "fetch", data: { url: "https://a.dev/p" } });
    expect(kept?.message).toBeUndefined();
  });

  it("내려받은 업데이트로 실행 중이면 업데이트 id와 채널을 태그로 남긴다", () => {
    g.__DEV__ = false;
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://k@o0.ingest.sentry.io/0";
    Object.assign(updates, { isEmbeddedLaunch: false, updateId: "u-1", channel: "production" });
    initSentry();
    expect(sentry.setTags).toHaveBeenCalledWith({ ota_update_id: "u-1", ota_channel: "production" });
  });

  it("빌드에 든 원본으로 실행 중이면 embedded로 남긴다(원본에도 id가 있어 구분이 필요하다)", () => {
    g.__DEV__ = false;
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://k@o0.ingest.sentry.io/0";
    Object.assign(updates, { isEmbeddedLaunch: true, updateId: "u-0", channel: "production" });
    initSentry();
    expect(sentry.setTags).toHaveBeenCalledWith({ ota_update_id: "embedded", ota_channel: "production" });
  });
});

describe("reportError", () => {
  let warn: ReturnType<typeof jest.spyOn>;
  beforeEach(() => {
    sentry.captureException.mockReset();
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("console.warn을 남기고 feature 태그로 captureException한다", () => {
    const error = new Error("x");
    reportError(error, "iap");
    expect(warn).toHaveBeenCalledWith("[iap]", error);
    expect(sentry.captureException).toHaveBeenCalledWith(error, { tags: { feature: "iap" } });
  });

  it("추가 태그를 feature와 함께 보낸다", () => {
    const error = new Error("x");
    reportError(error, "maintenance", { sweep: "archive" });
    expect(sentry.captureException).toHaveBeenCalledWith(error, { tags: { feature: "maintenance", sweep: "archive" } });
  });

  it("feature가 없으면 태그 없이 보고한다", () => {
    const error = new Error("x");
    reportError(error);
    expect(warn).toHaveBeenCalledWith("[error]", error);
    expect(sentry.captureException).toHaveBeenCalledWith(error, undefined);
  });

  it("captureException이 던져도 reportError는 던지지 않는다", () => {
    sentry.captureException.mockImplementation(() => {
      throw new Error("sdk");
    });
    expect(() => reportError(new Error("x"), "calendar")).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});

describe("앱 진행 단계·화면 이동 breadcrumb", () => {
  beforeEach(() => {
    sentry.addBreadcrumb.mockClear();
  });

  it("app.lifecycle은 허용 목록을 통과하고 stage·reason·signed_in만 남는다", () => {
    const kept = filterBreadcrumb({
      category: "app.lifecycle",
      message: "비밀",
      data: { stage: "splash_hide", reason: "failsafe", signed_in: true, title: "비밀" },
    });
    expect(kept).toMatchObject({ category: "app.lifecycle", data: { stage: "splash_hide", reason: "failsafe", signed_in: true } });
    expect(kept?.message).toBeUndefined();
    expect(JSON.stringify(kept)).not.toContain("비밀");
  });

  it("addLifecycleBreadcrumb는 data에 단계를 담아 기록한다(message는 스크러빙되므로 쓰지 않는다)", () => {
    addLifecycleBreadcrumb("auth_resolved", { signed_in: false });
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: "app.lifecycle",
      type: "info",
      level: "info",
      data: { stage: "auth_resolved", signed_in: false },
    });
  });

  it("addNavigationBreadcrumb는 화면 이름(from/to)만 기록한다", () => {
    addNavigationBreadcrumb(undefined, "오늘");
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: "navigation",
      type: "navigation",
      data: { from: undefined, to: "오늘" },
    });
    expect(filterBreadcrumb(sentry.addBreadcrumb.mock.calls[0][0] as never)).toMatchObject({ data: { to: "오늘" } });
  });

  it("addBreadcrumb가 던져도 밖으로 던지지 않는다", () => {
    sentry.addBreadcrumb.mockImplementationOnce(() => {
      throw new Error("native");
    });
    expect(() => addLifecycleBreadcrumb("nav_ready")).not.toThrow();
  });
});
