import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import * as Sentry from "@sentry/react-native";
import { auth } from "../firebase";
import { addLifecycleBreadcrumb } from "../shared/lib/sentry";

// 앱 시작 진행 단계 breadcrumb은 앱 실행당 한 번만 남긴다. 이 훅은 여러 화면·컴포넌트(20곳 이상)가
// 각자 쓰므로, 훅 인스턴스마다 남기면 탭 이동 때마다 기록이 쌓여 Sentry가 보관하는 최근 100개 안에서
// 정작 시작 직후 기록이 밀려난다(1.0.1 (5) TestFlight에서 탭 이동 한 번에 7쌍씩 쌓인 것을 확인).
let authWaitStartRecorded = false;
let authResolvedRecorded = false;

/** 테스트 전용: 모듈 수준 기록 상태를 비운다. */
export const resetAuthLifecycleForTest = (): void => {
  authWaitStartRecorded = false;
  authResolvedRecorded = false;
};

export const useAuthState = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 로그인 상태 확정을 기다리기 시작한 때와 처음 확정된 때만 남긴다(앱 실행 전체에서 한 번씩).
    if (!authWaitStartRecorded) {
      authWaitStartRecorded = true;
      addLifecycleBreadcrumb("auth_wait_start");
    }
    return onAuthStateChanged(auth, (nextUser) => {
      if (!authResolvedRecorded) {
        authResolvedRecorded = true;
        addLifecycleBreadcrumb("auth_resolved", { signed_in: nextUser !== null });
      }
      // Sentry에는 uid만 넘긴다(이메일 등 금지). 로그아웃하면 비워 이전 사용자가 이벤트에 남지 않게 한다.
      Sentry.setUser(nextUser ? { id: nextUser.uid } : null);
      setUser(nextUser);
      setLoading(false);
    });
  }, []);

  return { user, loading };
};
