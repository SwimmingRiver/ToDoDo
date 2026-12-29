import { useId } from "react";
import { Circle, CircleCheck } from "lucide-react";
import { ALL_STATUSES, statusMeta } from "@/styles/statusMeta";
import type { Status } from "@/styles/statusColors";
import { StatusButton, StatusButtonRow, StatusLabel } from "./statusButtons.styles";

/** 목록의 상태 링과 같은 "반쯤 찬 원". lucide에는 같은 모양이 없다. */
const HalfCircle = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" stroke="none" />
  </svg>
);

const icons: Record<Status, React.ReactNode> = {
  todo: <Circle size={18} aria-hidden="true" />,
  doing: <HalfCircle />,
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
