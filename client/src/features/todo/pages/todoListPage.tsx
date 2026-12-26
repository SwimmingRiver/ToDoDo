import TodoList from "@/features/todo/components/todoList";
import { TodoListLoadingColumn } from "@/features/todo/components/todoList.styles";
import { useGetTodos } from "@/features/todo/hooks";
import { CheckboxSkeleton, EmptyState } from "@/shared";
import { AlertCircle } from "lucide-react";

export default function TodoListPage() {
  const { data: todos, isLoading, isError, refetch } = useGetTodos();

  if (isLoading) {
    return (
      <TodoListLoadingColumn>
        <CheckboxSkeleton count={5} />
      </TodoListLoadingColumn>
    );
  }

  if (isError) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="데이터를 불러오지 못했어요"
        description="네트워크 연결을 확인하고 다시 시도해주세요"
        actionLabel="다시 시도"
        onAction={() => refetch()}
      />
    );
  }

  return <TodoList todos={todos ?? []} />;
}
