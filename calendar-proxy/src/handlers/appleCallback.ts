import { appleAppRedirect } from "../appReturn";

/**
 * 안드로이드 Apple 로그인 콜백(설계 docs/superpowers/specs/2026-12-12-android-apple-login-design.md).
 * 캘린더와 무관하지만 앱 딥링크 복귀 구조(appReturn.ts)를 공유해 이 Worker에 둔다.
 *
 * Apple은 이름·이메일 scope를 요청하면 결과를 https 주소로 form_post만 한다. 받은 값을 그대로
 * tododo://apple로 넘기기만 한다 — 저장·로그·검증 없음(토큰 검증은 앱이 Firebase로 한다,
 * state 대조와 nonce가 위조·가로채기를 막는다). 본문·쿼리를 console에 남기지 말 것.
 */
const PASS_THROUGH = ["id_token", "code", "state", "error"] as const;

// Apple은 첫 동의 때만 user={"name":{"firstName","lastName"},"email"}를 준다. 이름만 꺼낸다.
const readName = (user: string | null): { given?: string; family?: string } => {
  if (!user) return {};
  try {
    const name = (JSON.parse(user) as { name?: { firstName?: unknown; lastName?: unknown } } | null)?.name;
    return {
      given: typeof name?.firstName === "string" ? name.firstName : undefined,
      family: typeof name?.lastName === "string" ? name.lastName : undefined,
    };
  } catch {
    return {};
  }
};

export const handleAppleCallback = async (request: Request): Promise<Response> => {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return appleAppRedirect(new URLSearchParams({ error: "invalid_request" }));
  }
  const params = new URLSearchParams();
  for (const key of PASS_THROUGH) {
    const value = form.get(key);
    if (typeof value === "string" && value) params.set(key, value);
  }
  const user = form.get("user");
  const { given, family } = readName(typeof user === "string" ? user : null);
  if (given) params.set("given_name", given);
  if (family) params.set("family_name", family);
  return appleAppRedirect(params);
};
