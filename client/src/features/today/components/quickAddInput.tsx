import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useCreateTodo } from "@/features/todo/hooks";
import type { Todo } from "@/features/todo/types";
import { useToast } from "@/shared";
import { parseLocalDateOnly } from "@/shared/utils/date";
import { Form, Input, AddButton } from "./quickAddInput.styles";

// 체험 입력칸(guestAddTodoInput)과 같은 제목 길이 제한
const MAX_TITLE_LENGTH = 100;

interface QuickAddInputProps {
  dateKey: string;
}

/**
 * 제목만 치고 Enter로 "그날 하기로 한 일"을 바로 등록하는 입력칸.
 * 시작일만 그날 로컬 00:00으로 두고 마감은 비워, 마감 지난 일(놓친 일)로 잘못 잡히지 않게 한다.
 */
const QuickAddInput = ({ dateKey }: QuickAddInputProps) => {
  const [title, setTitle] = useState("");
  const createTodo = useCreateTodo();
  const toast = useToast();
  // isPending은 다음 렌더에서야 바뀌므로, 같은 틱의 연타를 막으려면 ref가 먼저 필요하다.
  const inFlightRef = useRef(false);
  const isEmpty = title.trim() === "";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isEmpty || inFlightRef.current || createTodo.isPending) return;

    inFlightRef.current = true;
    const submitted = title;
    createTodo.mutate(
      {
        title: title.trim(),
        description: "",
        priority: "medium",
        startAt: parseLocalDateOnly(dateKey).toISOString(),
        dueAt: null,
      } as Todo,
      {
        // 입력 흐름을 끊지 않도록 성공 토스트는 띄우지 않고, 칸만 비운 채 포커스를 유지한다.
        // 저장 중에 다음 제목을 치기 시작했다면 그 입력은 지우지 않는다.
        onSuccess: () => setTitle((current) => (current === submitted ? "" : current)),
        onError: () => toast.error("추가 실패", "할 일을 추가하지 못했어요. 다시 시도해 주세요"),
        onSettled: () => {
          inFlightRef.current = false;
        },
      },
    );
  };

  return (
    <Form onSubmit={handleSubmit}>
      <Input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="할 일을 입력하고 Enter"
        maxLength={MAX_TITLE_LENGTH}
        aria-label="빠른 할 일 추가"
      />
      <AddButton type="submit" disabled={isEmpty} aria-label="빠른 추가 등록">
        <Plus size={16} aria-hidden="true" />
      </AddButton>
    </Form>
  );
};

export default QuickAddInput;
