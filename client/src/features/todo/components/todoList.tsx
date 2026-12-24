import TodoChecklist from "./todoChecklist";
import type { Todo } from "../types";
import type { ProjectCardData } from "../utils/projectUtils";
import {
  getProjectProgress,
  getProjectSubtaskInfo,
  getProjectOverdue,
  getRecurringMissedCount,
} from "../utils/projectUtils";
import { buildActiveSearchResult } from "../utils/activeSearch";
import { useTodayKey } from "../hooks/useTodayKey";
import { buildListSections } from "../utils/listSections";
import { isTodoFilterActive, type TodoFilter } from "@tododo/core/dist/todoFilter/index.js";
import { useMemo, useState, useCallback, useEffect, useRef, lazy, Suspense } from "react";
import React from "react";
import { useNavigate } from "react-router-dom";
import useModal from "@/shared/hooks/useModal";
import Modal from "@/shared/ui/modal/modal";
import TodoForm from "./todoForm/todoForm";
import { useDeleteTodo, useDeleteRecurringSeries, useTodoFilterParams } from "../hooks";
import {
  TodoListContainer,
  AddButton,
  AddButtonRow,
  AiPlanButton,
  ListWrapper,
  ProjectListToolbar,
  ProjectCountText,
} from "./todoList.styles";
import { Plus, ClipboardList, Goal } from "lucide-react";
import { EmptyState } from "@/shared";
import { TodoSearch } from "./todoSearch";
import { PriorityFilterChips } from "./priorityFilterChips";
import { SearchEmptyState } from "./searchEmptyState";
import { ListTabs } from "./listTabs";
import { ViewSwitch } from "./viewSwitch";
import { LIST_TAB_PANEL_ID, listTabId } from "./listTabIds";
import CompletedList from "./completedList";
import { RowMoveButton, SectionMoveAllButton } from "./moveToTodayButtons";
import type { ListSection } from "../utils/listSections";
import { ConfirmModal, useToast } from "@/shared";

const EMPTY_IDS: ReadonlySet<string> = new Set();

// 모달은 버튼을 눌러야 필요하므로 초기 번들에 넣지 않는다.
const AiPlanModal = lazy(() => import("@/features/aiPlan/components/aiPlanModal"));

const TodoList = ({ todos }: { todos: Todo[] }) => {
  const navigate = useNavigate();
  const { isOpen, setIsOpen } = useModal();
  const { isOpen: isEditOpen, setIsOpen: setIsEditOpen } = useModal();
  const { isOpen: isAddChildOpen, setIsOpen: setIsAddChildOpen } = useModal();
  const [isAiPlanOpen, setIsAiPlanOpen] = useState(false);
  const [isAddSubmitting, setIsAddSubmitting] = useState(false);
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const [isAddChildSubmitting, setIsAddChildSubmitting] = useState(false);
  const [editingTodo, setEditingTodo] = React.useState<Todo | null>(null);
  const [parentTodoId, setParentTodoId] = React.useState<string | null>(null);
  const { filter, tab, setQuery, togglePriority, setTab, resetFilter } =
    useTodoFilterParams();
  // 완료 탭의 카드 수(검색 결과 수 표시용). CompletedList가 계산해 알려 준다.
  const [completedCount, setCompletedCount] = useState(0);
  // 검색 칸은 내부 입력값을 들고 있으므로, 바깥(빈 상태의 "검색 취소")에서 지울 때는
  // key를 바꿔 빈 값으로 다시 마운트한다. 이때 initialValue를 filter.query로 주면 안 된다:
  // react-router는 URL 갱신을 startTransition으로 적용하므로 key 변경(긴급 업데이트)이
  // 먼저 렌더돼 옛 q로 다시 마운트되고, 디바운스가 그 검색어를 되살린다. 그래서 다시
  // 마운트한 뒤(key > 0)에는 항상 빈 값으로 시작한다 — URL q로 입력을 채우는 건 첫
  // 마운트(상세 → 뒤로 가기 복원)뿐이다.
  const [searchInputKey, setSearchInputKey] = useState(0);
  const [expandedProjectIds, setExpandedProjectIds] = useState<Set<string>>(
    new Set()
  );
  const [deleteTargetId, setDeleteTargetId] = React.useState<string | null>(
    null
  );
  const deleteTodo = useDeleteTodo();
  const deleteRecurringSeries = useDeleteRecurringSeries();
  const toast = useToast();

  const isFiltering = isTodoFilterActive(filter);

  // 검색·우선순위 필터는 이미 받아온 todos를 거른다(Firestore를 다시 읽지 않음).
  // 필터가 꺼져 있으면 roots는 지금 목록 규칙(루트·미완료·반복 시리즈당 대표 1건) 그대로다.
  const { roots, matchedChildIds, autoExpandIds } = useMemo(
    () => buildActiveSearchResult(todos, filter),
    [todos, filter]
  );

  const todoTree = useMemo(() => {
    return roots.map((rootTodo) => {
      return {
        ...rootTodo,
        childTodos: todos.filter((todo) => todo.parentId === rootTodo.id),
      };
    });
  }, [roots, todos]);

  // 하위만 걸려 자동으로 펼친 카드를 사용자가 접은 경우. 필터가 바뀌면 무효가 되도록
  // 어느 필터에서 접었는지 함께 기억한다.
  const [collapsedAuto, setCollapsedAuto] = useState<{
    filter: TodoFilter | null;
    ids: ReadonlySet<string>;
  }>({ filter: null, ids: EMPTY_IDS });
  const collapsedAutoIds =
    collapsedAuto.filter === filter ? collapsedAuto.ids : EMPTY_IDS;

  // 토글 핸들러의 참조를 고정하기 위해(ChecklistRow memo) 최신 값은 ref로 읽는다.
  const expandContextRef = useRef({ filter, autoExpandIds, collapsedAutoIds });
  useEffect(() => {
    expandContextRef.current = { filter, autoExpandIds, collapsedAutoIds };
  }, [filter, autoExpandIds, collapsedAutoIds]);

  const handleEdit = useCallback((todo: Todo) => {
    setEditingTodo(todo);
    setIsEditOpen(true);
  }, [setIsEditOpen]);

  // TodoSearch는 입력이 비면(마운트 포함) 즉시 onClear를 부른다. URL에 q가 없을 때까지
  // setQuery를 부르면 같은 주소로 replace 내비게이션이 일어나 목록 전체가 한 번 더
  // 렌더되므로, 지울 검색어가 있을 때만 부른다.
  const handleClearQuery = useCallback(() => {
    if (expandContextRef.current.filter.query) setQuery("");
  }, [setQuery]);

  // 검색칸 결과 줄의 "검색 취소/필터 해제"와 빈 상태의 버튼이 함께 쓴다. 검색어만이
  // 아니라 칩까지 한 번에 지운다 — 칩만 켜진 상태에서 검색어만 지우면 아무 일도 없다.
  const handleCancelSearch = useCallback(() => {
    resetFilter();
    setSearchInputKey((k) => k + 1);
  }, [resetFilter]);

  // 펼침 = 사용자가 직접 펼침 || (검색으로 자동 펼침 && 사용자가 접지 않음).
  // 사용자가 펼친 상태(expandedProjectIds)는 검색과 무관하게 유지되므로, 검색을
  // 지우면 자동 펼침만 사라지고 직접 펼친 카드는 계속 펼쳐져 있다.
  const handleToggleExpand = useCallback((id: string) => {
    const { filter: currentFilter, autoExpandIds: auto, collapsedAutoIds: collapsed } =
      expandContextRef.current;
    const isAutoExpanded = auto.has(id) && !collapsed.has(id);

    setExpandedProjectIds((prev) => {
      const isExpanded = prev.has(id) || isAutoExpanded;
      const next = new Set(prev);
      if (isExpanded) next.delete(id);
      else next.add(id);
      return next;
    });

    if (auto.has(id)) {
      const nextCollapsed = new Set(collapsed);
      if (isAutoExpanded) nextCollapsed.add(id);
      else nextCollapsed.delete(id);
      setCollapsedAuto({ filter: currentFilter, ids: nextCollapsed });
    }
  }, []);

  const isProjectExpanded = (id: string) =>
    expandedProjectIds.has(id) ||
    (autoExpandIds.has(id) && !collapsedAutoIds.has(id));

  const highlightedChildIds = isFiltering ? matchedChildIds : undefined;

  const handleCardClick = useCallback((todo: Todo) => {
    navigate(`/todo/${todo.id}`);
  }, [navigate]);

  const handleDeleteProject = useCallback((id: string) => {
    setDeleteTargetId(id);
  }, []);

  const handleAddChild = useCallback((parentId: string) => {
    setParentTodoId(parentId);
    setIsAddChildOpen(true);
  }, [setIsAddChildOpen]);

  // expandedProjectIds는 일부러 의존성에서 뺐다: 카드 하나를 펼쳐도 이 배열
  // 전체가 새로 생성되면 .map()이 바뀌지 않은 프로젝트의 data까지 새 객체로
  // 만들어버려, ChecklistRow(memo)가 전부 리렌더된다. isExpanded는 아래에서
  // ChecklistRow에 별도 prop으로 넘겨 펼친 카드 하나의 prop만 바뀌게 한다.
  const projectCards = useMemo<ProjectCardData[]>(() => {
    return todoTree.map((rootTodo) => ({
      todo: rootTodo,
      childTodos: rootTodo.childTodos,
      progress: getProjectProgress(todos, rootTodo.id),
      subtaskInfo: getProjectSubtaskInfo(todos, rootTodo.id, rootTodo.status),
      overdueInfo: getProjectOverdue(todos, rootTodo),
      recurringMissedCount: getRecurringMissedCount(todos, rootTodo),
    }));
  }, [todoTree, todos]);

  // 필터·검색 결과(projectCards)를 시간 구간으로 묶는다. 구간 안 순서는 기존 order 그대로다.
  // buildListSections가 내부에서 시계를 읽으므로, 날짜가 바뀌면(자정·탭 복귀·포커스) 다시 계산한다.
  const todayKey = useTodayKey();
  const listSections = useMemo(() => {
    const cardById = new Map(projectCards.map((card) => [card.todo.id, card]));
    return buildListSections(projectCards.map((card) => card.todo)).map((section) => ({
      section,
      cards: section.todos.map((todo) => cardById.get(todo.id)!),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectCards, todayKey]);

  // 오늘로 옮기기 버튼은 기한 지남 구간에만 단다(행 동작은 구간을 모르므로 id 집합으로 판별).
  const overdueIds = useMemo(
    () =>
      new Set(
        listSections.find(({ section }) => section.id === "overdue")?.section.todos.map((t) => t.id) ?? [],
      ),
    [listSections],
  );
  const renderSectionAction = useCallback(
    (section: ListSection) =>
      // 검색 중에는 결과 일부만 보이므로 "모두"를 숨기고 행마다 옮기게 한다(12-19 사용자 결정).
      section.id === "overdue" && !filter.query ? <SectionMoveAllButton todos={section.todos} /> : null,
    [filter.query],
  );
  const renderRowAction = useCallback(
    (todo: Todo) => (overdueIds.has(todo.id) ? <RowMoveButton todo={todo} iconOnlyNarrow /> : null),
    [overdueIds],
  );

  const deleteTargetTodo = deleteTargetId
    ? todos.find((t) => t.id === deleteTargetId)
    : null;
  // 루트 삭제는 하위 할 일도 함께 지운다(todoApi.deleteTodo). 되돌릴 수 없으니 확인 창에서 미리 알린다(앱 상세와 같은 취지).
  const deleteTargetChildCount = deleteTargetId
    ? todos.filter((t) => t.parentId === deleteTargetId).length
    : 0;

  return (
    <TodoListContainer>
      <Modal
        title="할 일 추가"
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        disabled={isAddSubmitting}
        submitLabel="추가"
        children={
          <TodoForm
            onClose={() => setIsOpen(false)}
            onSubmittingChange={setIsAddSubmitting}
          />
        }
      />
      <Modal
        title="할 일 수정"
        isOpen={isEditOpen}
        setIsOpen={setIsEditOpen}
        disabled={isEditSubmitting}
        children={
          <TodoForm
            todo={editingTodo || undefined}
            onClose={() => setIsEditOpen(false)}
            onSubmittingChange={setIsEditSubmitting}
          />
        }
      />
      <ConfirmModal
        isOpen={deleteTargetId !== null}
        title="할 일 삭제"
        message={
          deleteTargetTodo?.recurrenceId
            ? `"${deleteTargetTodo?.title ?? ""}"은(는) 반복 일정이에요.\n\n삭제하면 이 반복의 모든 일정이 함께 삭제돼요.`
            : deleteTargetChildCount > 0
              ? `"${deleteTargetTodo?.title ?? ""}"을(를) 삭제할까요?\n\n하위 할 일 ${deleteTargetChildCount}개도 함께 삭제되고, 되돌릴 수 없어요.`
              : `"${deleteTargetTodo?.title ?? ""}"을(를) 삭제할까요?\n\n삭제하면 되돌릴 수 없어요.`
        }
        confirmText="삭제"
        cancelText="취소"
        onConfirm={() => {
          if (deleteTargetId) {
            const title = deleteTargetTodo?.title ?? "";
            if (deleteTargetTodo?.recurrenceId) {
              deleteRecurringSeries.mutate(deleteTargetTodo.recurrenceId, {
                onSuccess: () => toast.success("삭제 완료", `"${title}" 반복 일정이 모두 삭제됐어요`),
                onError: () => toast.error("삭제 실패", "삭제 중 오류가 생겼어요"),
              });
            } else {
              deleteTodo.mutate(deleteTargetId, {
                onSuccess: () => toast.success("삭제 완료", `"${title}" 할 일이 삭제됐어요`),
                onError: () => toast.error("삭제 실패", "삭제 중 오류가 생겼어요"),
              });
            }
          }
          setDeleteTargetId(null);
        }}
        onCancel={() => setDeleteTargetId(null)}
      />
      <Modal
        title="하위 할 일 추가"
        isOpen={isAddChildOpen}
        setIsOpen={setIsAddChildOpen}
        disabled={isAddChildSubmitting}
        submitLabel="추가"
        children={
          <TodoForm
            parentId={parentTodoId ?? undefined}
            onClose={() => { setIsAddChildOpen(false); setParentTodoId(null); }}
            onSubmittingChange={setIsAddChildSubmitting}
          />
        }
      />

      <ListTabs tab={tab} onChange={setTab} />
      {/* 검색창·칩은 두 탭 공용이라 탭 밖(같은 자리)에 둔다 — 탭을 바꿔도 입력이 유지된다. */}
      <TodoSearch
        key={searchInputKey}
        initialValue={searchInputKey === 0 ? filter.query : ""}
        onSearch={setQuery}
        hasPriorityFilter={filter.priorities.length > 0}
        onClear={handleClearQuery}
        onReset={handleCancelSearch}
        resultCount={tab === "done" ? completedCount : projectCards.length}
        isSearching={isFiltering}
      />
      <PriorityFilterChips
        selected={filter.priorities}
        onToggle={togglePriority}
        trailing={<ViewSwitch current="list" />}
      />

      <ListWrapper
        role="tabpanel"
        id={LIST_TAB_PANEL_ID}
        aria-labelledby={listTabId(tab)}
      >
        {tab === "done" ? (
          <CompletedList
            todos={todos}
            filter={filter}
            onCancelSearch={handleCancelSearch}
            onResultCountChange={setCompletedCount}
          />
        ) : isFiltering && projectCards.length === 0 ? (
          <SearchEmptyState
          query={filter.query}
          hasPriorityFilter={filter.priorities.length > 0}
          onCancelSearch={handleCancelSearch}
        />
        ) : projectCards.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="할 일이 없어요"
            description="새로운 할 일을 추가하고 생산적인 하루를 시작해보세요!"
            actionLabel="새 할 일 추가"
            actionIcon={Plus}
            onAction={() => setIsOpen(true)}
          />
        ) : (
          <>
            <ProjectListToolbar>
              <ProjectCountText>
                할 일 {projectCards.length}개
              </ProjectCountText>
            </ProjectListToolbar>
            <TodoChecklist
              sections={listSections}
              isProjectExpanded={isProjectExpanded}
              highlightedChildIds={highlightedChildIds}
              onOpen={handleCardClick}
              onToggleExpand={handleToggleExpand}
              onEdit={handleEdit}
              onDelete={handleDeleteProject}
              onAddChild={handleAddChild}
              sectionAction={renderSectionAction}
              rowAction={renderRowAction}
            />
          </>
        )}
      </ListWrapper>

      {tab === "active" && (
        // 순서·이름은 앱 목록 화면(TodoListScreen)과 같다: 보조(AI) 왼쪽, 주 동작(추가) 오른쪽.
        <AddButtonRow>
          <AiPlanButton onClick={() => setIsAiPlanOpen(true)}>
            <Goal size={16} aria-hidden="true" />
            AI로 계획
          </AiPlanButton>
          <AddButton onClick={() => setIsOpen(true)}>
            <Plus size={16} />
            할 일 추가
          </AddButton>
        </AddButtonRow>
      )}
      {isAiPlanOpen && (
        <Suspense fallback={null}>
          <AiPlanModal onClose={() => setIsAiPlanOpen(false)} />
        </Suspense>
      )}
    </TodoListContainer>
  );
};

export default TodoList;
