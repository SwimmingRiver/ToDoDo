import { useEffect, useState } from "react";
import { kstDayRange } from "@tododo/core/dist/adminStats/index.js";

// 크론(00:10 KST)이 늦게 시작하거나 오래 걸려도 거짓 공백이 생기지 않게 60분 여유를 둔다.
const MARGIN_MS = 60 * 60_000;
const TICK_MS = 60_000;

const compute = (): string =>
  kstDayRange(new Date(Date.now() - MARGIN_MS)).date;

/** KST "어제"(YYYY-MM-DD). 페이지를 열어 둔 채 날이 바뀌어도 따라가도록 주기·포커스 때 다시 계산한다. */
export const useKstYesterday = (): string => {
  const [yesterday, setYesterday] = useState(compute);

  useEffect(() => {
    // 같은 값이면 setState가 리렌더를 일으키지 않는다.
    const refresh = () => setYesterday(compute());
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const id = setInterval(refresh, TICK_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return yesterday;
};
