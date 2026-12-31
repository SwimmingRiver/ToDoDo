import { useId } from "react";
import { Circle, CircleCheck } from "lucide-react";
import DoingIcon from "@/shared/ui/doingIcon/doingIcon";
import { ALL_STATUSES, statusMeta } from "@/styles/statusMeta";
import type { Status } from "@/styles/statusColors";
import { StatusButton, StatusButtonRow, StatusLabel } from "./statusButtons.styles";

const icons: Record<Status, React.ReactNode> = {
  todo: <Circle size={18} aria-hidden="true" />,
  doing: <DoingIcon />,
  done: <CircleCheck size={18} aria-hidden="true" />,
};

interface StatusButtonsProps {
  status: Status;
  /** 저장 중. disabled로 막으면 방금 누른 버튼의 포커스가 사라지므로 누름만 무시한다. */
  busy: boolean;
  onSelect: (status: Status) => void;
}

/** 누르면 바로 저장되는 상태 버튼. 폼 값이 아니라서 "저장"과 무관하다. */
const StatusButtons = ({ status, busy, onSelect }: StatusButtonsProps) => {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId}>
      <StatusLabel id={labelId}>상태</StatusLabel>
      <StatusButtonRow>
        {ALL_STATUSES.map((value) => (
          <StatusButton
            key={value}
            type="button"
            $status={value}
            aria-pressed={value === status}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy && value !== status) onSelect(value);
            }}
          >
            {icons[value]}
            {statusMeta[value].label}
          </StatusButton>
        ))}
      </StatusButtonRow>
    </div>
  );
};

export default StatusButtons;
