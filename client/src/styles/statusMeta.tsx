import type { ReactNode } from "react";
import { Circle, CheckCircle } from "lucide-react";
import DoingIcon from "@/shared/ui/doingIcon/doingIcon";
import { statusColors, type Status } from "./statusColors";

export interface StatusMeta {
  label: string;
  icon: ReactNode;
}

// 상태값 → 라벨/아이콘(18px) 매핑. 목록·보드의 상태 선택 창과 상세의 상태 버튼이 함께 쓴다.
export const statusMeta: Record<Status, StatusMeta> = {
  todo: {
    label: "할 일",
    icon: <Circle size={18} color={statusColors.todo.main} />,
  },
  doing: {
    label: "진행 중",
    icon: <DoingIcon size={18} color={statusColors.doing.main} />,
  },
  done: {
    label: "완료",
    icon: <CheckCircle size={18} color={statusColors.done.main} />,
  },
};

export const ALL_STATUSES = Object.keys(statusMeta) as Status[];
