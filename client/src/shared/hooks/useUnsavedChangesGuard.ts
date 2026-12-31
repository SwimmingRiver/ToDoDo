import { useCallback, useRef } from "react";
import { useBlocker } from "react-router-dom";

/**
 * 저장하지 않은 내용이 있을 때 다른 화면으로 나가는 것을 멈춘다. 닫기 버튼뿐 아니라
 * 브라우저 뒤로 가기(폰의 밀어서 뒤로 가기)와 화면 안 링크도 같은 길로 막힌다.
 *
 * hasChanges는 렌더 때가 아니라 이동하려는 순간에 부른다.
 */
const useUnsavedChangesGuard = (hasChanges: () => boolean) => {
  const allowedRef = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !allowedRef.current && currentLocation.pathname !== nextLocation.pathname && hasChanges(),
  );

  /** 저장·삭제를 마치고 나갈 때, 이동하기 직전에 부른다. */
  const allowLeave = useCallback(() => {
    allowedRef.current = true;
  }, []);

  return {
    isBlocked: blocker.state === "blocked",
    stay: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
    allowLeave,
  };
};

export default useUnsavedChangesGuard;
