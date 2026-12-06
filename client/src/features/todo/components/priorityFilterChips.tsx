import type { ReactNode } from "react";
import type { TodoPriority } from "@tododo/core/dist/todoFilter/index.js";
import { ChipRow, Chip } from "./priorityFilterChips.styles";

const CHIPS: readonly { value: TodoPriority; label: string }[] = [
  { value: "high", label: "높음" },
  { value: "medium", label: "보통" },
  { value: "low", label: "낮음" },
];

interface PriorityFilterChipsProps {
  selected: readonly TodoPriority[];
  onToggle: (priority: TodoPriority) => void;
  /** 같은 줄 오른쪽 끝에 붙일 요소(목록·보드 전환). 칩 3개가 남기는 빈자리를 써서 한 줄을 아낀다. */
  trailing?: ReactNode;
}

export const PriorityFilterChips = ({ selected, onToggle, trailing }: PriorityFilterChipsProps) => (
  <ChipRow>
    {CHIPS.map(({ value, label }) => (
      <Chip
        key={value}
        type="button"
        aria-pressed={selected.includes(value)}
        onClick={() => onToggle(value)}
      >
        {label}
      </Chip>
    ))}
    {trailing}
  </ChipRow>
);
