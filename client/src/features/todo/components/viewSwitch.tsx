import { useSearchParams } from "react-router-dom";
import { List, LayoutGrid } from "lucide-react";
import { SwitchGroup, SwitchLink } from "./viewSwitch.styles";

export type TodoView = "list" | "board";

const VIEWS: readonly { value: TodoView; path: string; label: string; Icon: typeof List }[] = [
  { value: "list", path: "/todo", label: "목록", Icon: List },
  { value: "board", path: "/board", label: "보드", Icon: LayoutGrid },
];

// 두 화면이 함께 쓰는 쿼리만 옮긴다. 목록의 tab(남은 일/완료)은 보드에 없는 개념이라 버린다.
const SHARED_PARAMS = ["q", "p"] as const;

/**
 * 목록 ↔ 보드 전환. 우선순위 칩 줄의 오른쪽 끝(PriorityFilterChips trailing)에 놓인다. 같은 할 일을 다르게 보는 두 화면이라 메인 메뉴에는 "목록" 하나만 두고,
 * 화면 안에서 보기를 바꾼다. 검색어·우선순위 필터는 전환해도 유지된다.
 *
 * 탭(role="tablist")이 아니라 링크 묶음인 이유: 실제로 주소가 바뀌는 페이지 이동이고,
 * 목록 화면에는 이미 `남은 일 | 완료` 탭이 있어 탭을 겹치면 스크린리더에서 구분이 어렵다.
 */
export const ViewSwitch = ({ current }: { current: TodoView }) => {
  const [searchParams] = useSearchParams();
  const shared = new URLSearchParams();
  for (const key of SHARED_PARAMS) {
    const value = searchParams.get(key);
    if (value) shared.set(key, value);
  }
  const search = shared.toString();

  return (
    <SwitchGroup aria-label="보기 전환">
      {VIEWS.map(({ value, path, label, Icon }) => {
        const selected = value === current;
        return (
          <SwitchLink
            key={value}
            to={{ pathname: path, search: search ? `?${search}` : "" }}
            aria-current={selected ? "page" : undefined}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </SwitchLink>
        );
      })}
    </SwitchGroup>
  );
};
