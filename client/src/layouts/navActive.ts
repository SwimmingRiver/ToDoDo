import { useLocation } from "react-router-dom";

/**
 * 메뉴 항목이 자기 주소 말고도 "활성"으로 보여야 하는 주소들.
 * 보드(/board)는 목록의 다른 보기라 메인 메뉴에 따로 두지 않고, 보드에 있을 때도 "목록"이 켜진다.
 */
const NAV_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "/todo": ["/board"],
};

// NavLink 기본 규칙과 같다: 대소문자 무시, 자기 주소이거나 그 하위 주소(/todo/:id)면 활성.
const matchesPath = (base: string, pathname: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

export const isNavItemActive = (navPath: string, pathname: string): boolean => {
  const current = pathname.toLowerCase();
  return [navPath, ...(NAV_ALIASES[navPath] ?? [])].some((p) => matchesPath(p, current));
};

/** 메뉴 항목 하나의 활성 여부. NavLink의 isActive로는 별칭 주소를 표현할 수 없어서 쓴다. */
export const useNavItemActive = () => {
  const { pathname } = useLocation();
  return (navPath: string) => isNavItemActive(navPath, pathname);
};
