import { useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { parseQuickInput } from "@tododo/core/dist/quickInput/index.js";
import type { QuickInputKind } from "@tododo/core/dist/quickInput/index.js";
import { useCreateRecurringTodo, useCreateTodo } from "@/features/todo/hooks";
import { WEEKDAY_LABELS } from "@/features/todo/components/recurrence/weekdayConstants";
import type { Todo } from "@/features/todo/types";
import { useToast } from "@/shared";
import { parseLocalDateOnly, toDateKeyFromISO } from "@/shared/utils/date";
import { MAX_TITLE_LENGTH, toQuickAddRequest } from "../utils/quickAddPayload";
import QuickInputChips from "./quickInputChips";
import { Container, Form, Input, AddButton } from "./quickAddInput.styles";

const NONE_DISABLED: ReadonlySet<QuickInputKind> = new Set();

/** "yyyy-MM-dd" → "12월 20일 (일)" */
const formatLandingDate = (dateKey: string): string => {
  const date = parseLocalDateOnly(dateKey);
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAY_LABELS[date.getDay()]})`;
};

/** 반복 저장 결과의 첫 회차 날짜(실제로 만들어진 회차가 기준이고, 없으면 미리 계산한 값을 쓴다). */
const firstOccurrenceDateKey = (created: Todo[] | undefined): string | null => {
  const first = created?.[0];
  const iso = first?.startAt ?? first?.dueAt;
  return iso ? toDateKeyFromISO(iso) : null;
};

interface QuickAddInputProps {
  dateKey: string;
}

/**
 * 한 줄로 치고 Enter로 "그날 하기로 한 일"을 바로 등록하는 입력칸.
 * "내일 오후 3시", "매주 월" 같은 날짜·시간·반복을 알아보면 입력창 아래 칩으로 보여 주고,
 * 제출할 때 칩이 된 글을 제목에서 빼고 그 날짜·시각·반복으로 저장한다.
 * 아무것도 인식되지 않으면 예전과 같다: 시작일만 그날 로컬 00:00, 마감은 비워 놓친 일로 잡히지 않게 한다.
 */
const QuickAddInput = ({ dateKey }: QuickAddInputProps) => {
  // text: 입력창 원문. parsedText: 마지막으로 한글 조합이 끝난 원문(칩은 이것으로만 파싱한다).
  const [text, setText] = useState("");
  const [parsedText, setParsedText] = useState("");
  // ×로 끈 인식 종류. 입력이 바뀌면 모두 풀린다(입력창 글 자체는 칩 때문에 바뀌지 않는다).
  const [disabled, setDisabled] = useState<ReadonlySet<QuickInputKind>>(NONE_DISABLED);
  const composingRef = useRef(false);
  // 저장 완료 시점의 입력창 글(콜백은 제출 시점 렌더의 값을 보므로 ref로 최신 값을 본다)
  const textRef = useRef("");
  const inputRef = useRef<HTMLInputElement>(null);
  const createTodo = useCreateTodo();
  const createRecurringTodo = useCreateRecurringTodo();
  const toast = useToast();
  // isPending은 다음 렌더에서야 바뀌므로, 같은 틱의 연타를 막으려면 ref가 먼저 필요하다.
  const inFlightRef = useRef(false);
  const isEmpty = text.trim() === "";

  const parseOptions = useMemo(
    () => ({ baseDate: parseLocalDateOnly(dateKey), disabled }),
    [dateKey, disabled],
  );
  // new Date()는 파싱할 때만 부른다(파싱 기준 문구·날짜·끈 종류가 바뀔 때).
  const parsed = useMemo(() => parseQuickInput(parsedText, new Date(), parseOptions), [parsedText, parseOptions]);

  const applyParsedText = (value: string) => {
    if (value !== parsedText) setDisabled(NONE_DISABLED);
    setParsedText(value);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    textRef.current = e.target.value;
    setText(e.target.value);
    // 조합 중("내ㅇ", "오후 3")에는 칩을 바꾸지 않는다. compositionend에서 한 번에 반영한다.
    if (!composingRef.current) applyParsedText(e.target.value);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false;
    applyParsedText(e.currentTarget.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // 조합을 확정하는 Enter는 제출로 쓰지 않는다.
    if (e.key === "Enter" && (composingRef.current || e.nativeEvent.isComposing)) e.preventDefault();
  };

  const handleCancel = (kind: QuickInputKind) => {
    setDisabled((prev) => new Set([...prev, kind]));
    inputRef.current?.focus();
  };

  const handleRestore = () => {
    setDisabled(NONE_DISABLED);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isEmpty || composingRef.current || inFlightRef.current) return;
    if (createTodo.isPending || createRecurringTodo.isPending) return;

    // 칩과 같은 결과로 저장한다. 조합 확정 직후처럼 아직 반영 전이면 원문으로 다시 파싱한다.
    const result = parsedText === text ? parsed : parseQuickInput(text, new Date(), parseOptions);
    const request = toQuickAddRequest(result, dateKey);
    // 4주 안에 회차가 없는 반복은 저장이 항상 실패하므로 보내지 않고 글을 남긴 채 이유를 알린다.
    if (request.kind === "recurring" && !request.hasOccurrence) {
      toast.error("추가 실패", "4주 안에 첫 일정이 없어서 반복을 만들 수 없어요. 날짜나 반복을 바꿔 주세요");
      return;
    }
    // 반복은 시작 시각이 매 회차 마감이 된다. 추가 창(todoForm)과 같이 시각 없는 반복은 막는다.
    if (request.kind === "recurring" && !request.hasTime) {
      toast.error("추가 실패", "반복할 시각도 함께 적어 주세요. 예: 매일 오전 9시 운동");
      return;
    }
    const submitted = text;
    inFlightRef.current = true;

    const handlers = {
      // 입력 흐름을 끊지 않도록 칸만 비운 채 포커스를 유지한다.
      // 저장 중에 다음 제목을 치기 시작했다면 그 입력은 지우지 않는다.
      // 선택한 날짜가 아닌 날에 저장됐을 때만 어디로 갔는지 알려 준다(목록에서 사라져 보이므로).
      onSuccess: (landingDateKey: string, suffix: string) => {
        if (textRef.current === submitted) {
          textRef.current = "";
          setText("");
          setParsedText("");
          setDisabled(NONE_DISABLED);
        }
        if (landingDateKey !== dateKey) {
          toast.success("추가 완료", `${formatLandingDate(landingDateKey)}${suffix}`);
        }
      },
      onError: () => toast.error("추가 실패", "할 일을 추가하지 못했어요. 다시 시도해 주세요"),
      onSettled: () => {
        inFlightRef.current = false;
      },
    };

    if (request.kind === "recurring") {
      createRecurringTodo.mutate(request.todo, {
        ...handlers,
        onSuccess: (created) => handlers.onSuccess(firstOccurrenceDateKey(created) ?? request.landingDateKey, "부터 반복해요"),
      });
    } else {
      createTodo.mutate(request.todo, {
        ...handlers,
        onSuccess: () => handlers.onSuccess(request.landingDateKey, "에 추가했어요"),
      });
    }
  };

  return (
    <Container>
      <Form onSubmit={handleSubmit}>
        <Input
          ref={inputRef}
          type="text"
          value={text}
          onChange={handleChange}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={handleCompositionEnd}
          onKeyDown={handleKeyDown}
          placeholder="할 일을 입력하고 Enter"
          maxLength={MAX_TITLE_LENGTH}
          aria-label="빠른 할 일 추가"
        />
        <AddButton type="submit" disabled={isEmpty} aria-label="빠른 추가 등록">
          <Plus size={16} aria-hidden="true" />
        </AddButton>
      </Form>
      <QuickInputChips
        tokens={parsed.tokens}
        hasDisabled={disabled.size > 0}
        onCancel={handleCancel}
        onRestore={handleRestore}
      />
    </Container>
  );
};

export default QuickAddInput;
