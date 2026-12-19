import { useEffect, useState } from "react";
import { toDateKey } from "@/shared/utils/date";

// 오늘 날짜 키를 돌려준다. 화면을 연 채 자정을 넘기거나 탭·창에 돌아오면 새 키로 갱신한다.
export const useTodayKey = (): string => {
  const [todayKey, setTodayKey] = useState(() => toDateKey(new Date()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const sync = () => {
      if (document.visibilityState === "hidden") return;
      setTodayKey(toDateKey(new Date()));
    };

    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => {
        sync();
        scheduleMidnight();
      }, next.getTime() - now.getTime());
    };

    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    scheduleMidnight();
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return todayKey;
};
