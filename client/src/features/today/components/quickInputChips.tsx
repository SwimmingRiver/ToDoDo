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

const QuickInputChips = ({ tokens, hasDisabled, onCancel, onRestore }: QuickInputChipsProps) => {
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
      <VisuallyHidden aria-live="polite">{summarize(tokens)}</VisuallyHidden>
    </Row>
  );
};

export default QuickInputChips;
