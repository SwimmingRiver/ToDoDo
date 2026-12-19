import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { QuickInputKind, QuickInputToken } from "@tododo/core/dist/quickInput/index.js";
import { VisuallyHidden } from "@/shared";
import { Row, Chip, CancelButton, RestoreButton } from "./quickInputChips.styles";

interface QuickInputChipsProps {
  tokens: QuickInputToken[];
  hasDisabled: boolean;
  onCancel: (kind: QuickInputKind) => void;
  onRestore: () => void;
}

const KIND_NAME: Record<QuickInputKind, string> = {
  date: "날짜",
  time: "시간",
  recurrence: "반복",
};

const summarize = (tokens: QuickInputToken[]): string =>
  tokens.length === 0
    ? ""
    : `${tokens.map((t) => `${KIND_NAME[t.kind]} ${t.label}`).join(", ")}로 인식했어요`;

// 칩은 바로 바뀌지만, 보조기기 안내는 입력이 멈춘 뒤 한 번만 읽도록 늦춘다(타자마다 읽지 않게).
const ANNOUNCE_DELAY_MS = 600;

const useDebouncedValue = (value: string, delay: number): string => {
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};

const QuickInputChips = ({ tokens, hasDisabled, onCancel, onRestore }: QuickInputChipsProps) => {
  const announcement = useDebouncedValue(summarize(tokens), ANNOUNCE_DELAY_MS);

  if (tokens.length === 0 && !hasDisabled) return null;

  return (
    <Row>
      {tokens.map((token) => (
        <Chip key={token.kind}>
          {token.label}
          <CancelButton
            type="button"
            aria-label={`${KIND_NAME[token.kind]} 인식 취소`}
            onClick={() => onCancel(token.kind)}
          >
            <X size={14} aria-hidden="true" />
          </CancelButton>
        </Chip>
      ))}
      {hasDisabled && (
        <RestoreButton type="button" onClick={onRestore}>
          되돌린 칩 다시 켜기
        </RestoreButton>
      )}
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
    </Row>
  );
};

export default QuickInputChips;
