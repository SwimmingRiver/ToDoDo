import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Plus,
  SearchX,
  Goal,
} from "lucide-react-native";
import {
  buildCompletedGroups,
  isTodoFilterActive,
  matchesTodoFilter,
  type Todo,
  type TodoFilter,
  type TodoPriority,
} from "@tododo/core";
import type { TodoListStackParamList } from "../navigation/types";
import { useTodos } from "../hooks/useTodos";
import { useToggleDone } from "../hooks/useToggleDone";
import { FOOTER_BUTTON_HEIGHT, useToast, useToastBottomOffset } from "../shared/ui/toast/ToastProvider";
import { useUpdateTodo } from "../hooks/useUpdateTodo";
import { useArchivedTodos } from "../hooks/useArchivedTodos";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { ProjectCard } from "../shared/ui/projectCard/ProjectCard";
import { EmptyState } from "../shared/ui/emptyState/EmptyState";
import { ListSkeleton } from "../shared/ui/skeleton/ListSkeleton";
import { BottomSheet, type BottomSheetOption } from "../shared/ui/bottomSheet/BottomSheet";
import { ListTabs, type ListTab } from "../shared/ui/listTabs/ListTabs";
import { TodoSearchBar } from "../shared/ui/todoSearchBar/TodoSearchBar";
import { PriorityFilterChips } from "../shared/ui/priorityFilterChips/PriorityFilterChips";
import { CompletedProjectCard } from "../shared/ui/completedProjectCard/CompletedProjectCard";
import { colors } from "../theme/colors";
import { type Status } from "../theme/statusColors";
import { spacing } from "../theme/spacing";
import { buildActiveSearchResult } from "../shared/utils/activeSearch";
import {
  getProjectOverdue,
  getProjectProgress,
  getProjectSubtaskInfo,
  getRecurringMissedCount,
  type ProjectCardData,
} from "../shared/utils/projectUtils";
import { Text } from "../shared/ui/text/Text";

// 기준 소스: client/src/features/todo/components/todoList.tsx + projectCard.tsx +
// childTodoCard.tsx + utils/projectUtils.ts (design/spec.md "### 2. TodoListScreen" 절).
// 이전 버전이 참고했던 todoListItem.tsx는 어디서도 렌더링되지 않는 죽은 코드였다.

const STATUS_OPTIONS: BottomSheetOption<Status>[] = [
  { value: "todo", label: "할 일" },
  { value: "doing", label: "진행 중" },
  { value: "done", label: "완료" },
];

const EMPTY_IDS: ReadonlySet<string> = new Set();

/** "YYYY-MM" → "YYYY년 M월" */
const formatMonth = (monthKey: string) => {
  const [year, month] = monthKey.split("-");
  return `${year}년 ${Number(month)}월`;
};

/** 검색·우선순위 필터 결과가 없을 때(남은 일·완료 탭 공용). 웹 searchEmptyState.tsx 대응(문구는 해요체, 12-06 결정). */
const SearchEmptyState = ({
  filter,
  onReset,
}: {
  filter: TodoFilter;
  onReset: () => void;
}) => {
  const trimmed = filter.query.trim();
  return (
    <EmptyState
      icon={SearchX}
      title="검색 결과가 없어요"
      description={
        trimmed ? `"${trimmed}"에 대한 결과를 찾지 못했어요` : "조건에 맞는 할 일이 없어요"
      }
      actionLabel={filter.priorities.length > 0 || !trimmed ? "필터 해제" : "검색 취소"}
      onAction={onReset}
    />
  );
};

export const TodoListScreen = () => {
  const { data: todos, isLoading, isError, refetch } = useTodos();
  const { mutate: updateTodoMutate, isPending: isTogglingStatus } = useUpdateTodo();
  const toggleDone = useToggleDone({ childRowsStay: true });
  const toast = useToast();
  const [footerExtra, setFooterExtra] = useState(0);
  const [statusSheetTodo, setStatusSheetTodo] = useState<Todo | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const navigation = useNavigation<NativeStackNavigationProp<TodoListStackParamList>>();

  // 탭·검색어·칩은 화면 상태로 둔다 — 스택 내비게이션이라 상세로 갔다 돌아와도 화면이
  // 살아 있어 유지된다(웹은 URL 쿼리, 설계 5.4).
  const [tab, setTab] = useState<ListTab>("active");
  // 큰 글자에서 하단 버튼이 두 줄이 되면 커진 만큼 토스트를 올린다(완료 탭에는 하단 버튼이 없다).
  useToastBottomOffset(tab === "active" ? footerExtra : 0);
  const [query, setQuery] = useState("");
  const [priorities, setPriorities] = useState<TodoPriority[]>([]);
  const filter = useMemo<TodoFilter>(() => ({ query, priorities }), [query, priorities]);
  const isFiltering = isTodoFilterActive(filter);

  // 보관분(archived == true)은 `완료` 탭을 처음 열 때만 1회 읽는다. 탭을 떠나 enabled가
  // 꺼져도 캐시(staleTime·gcTime Infinity)는 남아 다시 열 때 재조회하지 않는다.
  const archived = useArchivedTodos(tab === "done");

  // 보관분은 자동으로 다시 읽지 않으므로(staleTime Infinity) 완료 탭에서 당길 때 함께 읽는다.
  const { refetch: refetchArchived } = archived;
  const refetchTab = useCallback(async () => {
    const results = await Promise.all(tab === "done" ? [refetch(), refetchArchived()] : [refetch()]);
    return { isError: results.some((result) => result.isError) };
  }, [tab, refetch, refetchArchived]);
  const { refreshing, onRefresh } = usePullToRefresh(refetchTab);

  const allTodos = useMemo(() => todos ?? [], [todos]);

  // 검색·우선순위 필터는 이미 받아온 todos를 거른다(Firestore를 다시 읽지 않음). 필터가
  // 꺼져 있으면 roots는 기존 목록 규칙(루트·미완료·반복 시리즈당 대표 1건) 그대로다.
  // 자식은 done이어도 계속 보인다(자식 필터링 없음).
  const { roots, matchedChildIds, autoExpandIds } = useMemo(
    () => buildActiveSearchResult(allTodos, filter),
    [allTodos, filter],
  );

  const projectCards = useMemo<ProjectCardData[]>(
    () =>
      roots.map((root) => ({
        todo: root,
        childTodos: allTodos.filter((todo) => todo.parentId === root.id),
        progress: getProjectProgress(allTodos, root.id),
        subtaskInfo: getProjectSubtaskInfo(allTodos, root.id, root.status),
        overdueInfo: getProjectOverdue(allTodos, root),
        recurringMissedCount: getRecurringMissedCount(allTodos, root),
      })),
    [roots, allTodos],
  );

  // 완료 탭: 받아 둔 todos의 완료 루트 + 보관분을 합쳐 월별로 묶는다(반복은 시리즈·월당 한 장).
  const completedGroups = useMemo(
    () =>
      tab === "done"
        ? buildCompletedGroups(archived.data ? [...allTodos, ...archived.data] : allTodos, filter)
        : [],
    [tab, allTodos, archived.data, filter],
  );
  const completedCount = useMemo(
    () => completedGroups.reduce((sum, group) => sum + group.cards.length, 0),
    [completedGroups],
  );

  // 하위만 걸려 자동으로 펼친 카드를 사용자가 접은 경우. 필터가 바뀌면 무효가 되도록
  // 어느 필터에서 접었는지 함께 기억한다(웹 todoList.tsx와 같은 규칙).
  const [collapsedAuto, setCollapsedAuto] = useState<{
    filter: TodoFilter | null;
    ids: ReadonlySet<string>;
  }>({ filter: null, ids: EMPTY_IDS });
  const collapsedAutoIds = collapsedAuto.filter === filter ? collapsedAuto.ids : EMPTY_IDS;

  const isProjectExpanded = (id: string) =>
    expandedIds.has(id) || (autoExpandIds.has(id) && !collapsedAutoIds.has(id));

  const handleOpenStatusSheet = (todo: Todo) => {
    if (isTogglingStatus) return;
    // "실행 취소" 안내가 시트의 항목을 가리지 않게 닫는다.
    toast.hide();
    setStatusSheetTodo(todo);
  };

  const handleSelectStatus = (status: Status) => {
    if (!statusSheetTodo) return;
    // 실패 시 되돌리기·안내·보고는 useUpdateTodo가 한다.
    updateTodoMutate({
      id: statusSheetTodo.id,
      fields: { status, doneAt: status === "done" ? new Date().toISOString() : null },
    });
  };

  // 펼침 = 사용자가 직접 펼침 || (검색으로 자동 펼침 && 사용자가 접지 않음). 검색을 지우면
  // 자동 펼침만 사라지고 직접 펼친 카드는 계속 펼쳐져 있다.
  const handleToggleExpand = (id: string) => {
    const isAutoExpanded = autoExpandIds.has(id) && !collapsedAutoIds.has(id);
    const isExpanded = expandedIds.has(id) || isAutoExpanded;

    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (isExpanded) next.delete(id);
      else next.add(id);
      return next;
    });

    if (autoExpandIds.has(id)) {
      const nextCollapsed = new Set(collapsedAutoIds);
      if (isAutoExpanded) nextCollapsed.add(id);
      else nextCollapsed.delete(id);
      setCollapsedAuto({ filter, ids: nextCollapsed });
    }
  };

  const handleTogglePriority = (priority: TodoPriority) => {
    setPriorities((prev) =>
      prev.includes(priority) ? prev.filter((p) => p !== priority) : [...prev, priority],
    );
  };

  // 결과 줄·빈 상태 버튼: 검색어만이 아니라 칩까지 한 번에 지운다.
  const handleResetFilter = () => {
    setQuery("");
    setPriorities([]);
  };

  const handleOpenDetail = (todo: Todo) => {
    navigation.navigate("TodoDetail", { id: todo.id });
  };

  const handleAddChild = (parentId: string) => {
    navigation.navigate("TodoForm", { parentId });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.screen} edges={[]}>
        <ListSkeleton count={5} />
      </SafeAreaView>
    );
  }

  // 받아 둔 목록이 있으면 재조회가 실패해도 계속 보여준다.
  if (isError && !todos) {
    return (
      <SafeAreaView style={styles.screen} edges={[]}>
        <EmptyState
          icon={AlertCircle}
          title="할 일을 불러오지 못했어요"
          description="네트워크 연결을 확인하고 다시 시도해주세요"
          actionLabel="다시 시도"
          onAction={() => void refetch()}
        />
      </SafeAreaView>
    );
  }

  const highlightedChildIds = isFiltering ? matchedChildIds : undefined;

  // 빈 상태 판정은 allTodos.length가 아니라 필터링·반복 축약을 마친 뒤의 프로젝트
  // 카드 개수 기준이어야 한다 — 루트가 전부 done이면 allTodos는 비어있지 않아도
  // 화면에 보일 카드는 0개다(design/spec.md "빈 상태 판정 정정" 절).
  const renderActive = () => {
    if (projectCards.length === 0) {
      if (isFiltering) return <SearchEmptyState filter={filter} onReset={handleResetFilter} />;
      return (
        <EmptyState
          icon={ClipboardList}
          title="할 일이 없어요"
          description="새로운 할 일을 추가하고 생산적인 하루를 시작해보세요!"
          actionLabel="새 할 일 추가"
          onAction={() => navigation.navigate("TodoForm")}
        />
      );
    }
    return (
      <>
        <Text style={styles.countText}>할 일 {projectCards.length}개</Text>
        {projectCards.map((card) => (
          <ProjectCard
            key={card.todo.id}
            data={card}
            isExpanded={isProjectExpanded(card.todo.id)}
            highlightedChildIds={highlightedChildIds}
            onToggleExpand={handleToggleExpand}
            onOpenDetail={handleOpenDetail}
            onToggleDone={toggleDone}
            onOpenStatusSheet={handleOpenStatusSheet}
            onEditChild={handleOpenDetail}
            onAddChild={handleAddChild}
          />
        ))}
      </>
    );
  };

  const renderDone = () => {
    const notice = archived.isError ? (
      <Text style={styles.archiveNotice} accessibilityRole="alert">
        지난 기록을 불러오지 못했어요
      </Text>
    ) : null;
    // isPending만 보면 uid가 없어 쿼리가 꺼진 경우에도 영영 "불러오는 중"에 멈춘다.
    // 실제로 가져오는 중일 때(isLoading = isPending && isFetching)만 로딩으로 본다.
    const loadingHint = archived.isLoading ? (
      <Text style={styles.archiveHint}>지난 기록을 불러오는 중…</Text>
    ) : null;

    if (completedCount === 0) {
      if (loadingHint) return loadingHint;
      if (isFiltering) {
        return (
          <>
            {notice}
            <SearchEmptyState filter={filter} onReset={handleResetFilter} />
          </>
        );
      }
      // 보관분을 못 읽었으면 "아직 없다"고 단정하지 않는다
      if (notice) return notice;
      return (
        <EmptyState
          icon={CheckCircle2}
          title="완료한 할 일이 아직 없어요"
          description="할 일을 완료하면 여기에 월별로 모여요"
        />
      );
    }

    return (
      <>
        {notice}
        {completedGroups.map((group) => (
          <View key={group.monthKey} style={styles.monthSection}>
            <Text style={styles.monthHeading} accessibilityRole="header">
              {formatMonth(group.monthKey)}
            </Text>
            {group.cards.map((card) => (
              <CompletedProjectCard
                key={card.key}
                card={card}
                isFiltering={isFiltering}
                autoExpand={
                  card.kind === "project" &&
                  isFiltering &&
                  card.matchedChildIds.size > 0 &&
                  !matchesTodoFilter(card.root, filter)
                }
              />
            ))}
          </View>
        ))}
        {loadingHint}
      </>
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={[]}>
      {/* 탭·검색칸·칩은 두 탭 공용이라 목록 밖(같은 자리)에 둔다 — 탭을 바꿔도 입력이 유지된다. */}
      <View style={styles.toolbar}>
        <ListTabs tab={tab} onChange={setTab} />
        <TodoSearchBar
          value={query}
          onChangeText={setQuery}
          isFiltering={isFiltering}
          hasPriorityFilter={priorities.length > 0}
          resultCount={tab === "done" ? completedCount : projectCards.length}
          onReset={handleResetFilter}
        />
        <PriorityFilterChips selected={priorities} onToggle={handleTogglePriority} />
      </View>

      {/* 프로젝트 개수가 많지 않고(가상화로 얻는 이점이 작음), 펼치기 토글처럼 카드 배열과
          무관한 상태 변화를 카드별로 반영해야 해서 FlatList 대신 ScrollView + map을 쓴다.
          FlatList는 data 참조가 그대로면 renderItem 클로저가 바뀌어도 셀을 다시 그리지 않는다. */}
      <ScrollView
        testID="todo-list-scroll"
        style={styles.list}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {tab === "done" ? renderDone() : renderActive()}
      </ScrollView>

      {tab === "active" && (
        <View
          testID="list-footer"
          style={styles.footer}
          onLayout={(event) => setFooterExtra(Math.max(0, event.nativeEvent.layout.height - FOOTER_BUTTON_HEIGHT))}
        >
          <Pressable
            onPress={() => navigation.navigate("AiPlan")}
            accessibilityRole="button"
            accessibilityLabel="AI로 계획"
            style={({ pressed }) => [styles.aiButton, pressed && styles.aiButtonPressed]}
          >
            <Goal size={16} color={colors.brand.strong} />
            <Text style={styles.aiButtonText}>AI로 계획</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate("TodoForm")}
            accessibilityRole="button"
            accessibilityLabel="할 일 추가"
            style={({ pressed }) => [styles.addButton, pressed && styles.addButtonPressed]}
          >
            <Plus size={16} color={colors.background.primary} />
            <Text style={styles.addButtonText}>할 일 추가</Text>
          </Pressable>
        </View>
      )}

      <BottomSheet
        isOpen={statusSheetTodo !== null}
        onClose={() => setStatusSheetTodo(null)}
        title="상태 변경"
        options={STATUS_OPTIONS}
        selectedValue={statusSheetTodo?.status}
        onSelect={handleSelectStatus}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background.secondary,
  },
  toolbar: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  list: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  monthSection: {
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  monthHeading: {
    marginTop: spacing.xs,
    fontSize: 13,
    fontWeight: "600",
    color: colors.text.secondary,
  },
  archiveNotice: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    fontSize: 12,
    color: colors.danger.text,
    backgroundColor: colors.danger.background,
  },
  archiveHint: {
    paddingVertical: spacing.md,
    fontSize: 12,
    color: colors.text.tertiary,
    textAlign: "center",
  },
  countText: {
    fontSize: 12,
    color: colors.text.secondary,
    marginBottom: spacing.xs,
  },
  // 큰 글자에서 두 버튼이 한 줄에 안 들어가면 다음 줄로 내린다.
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  aiButton: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.brand.strong,
    borderRadius: 10,
  },
  aiButtonPressed: {
    backgroundColor: colors.brand.tint,
  },
  aiButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.brand.strong,
  },
  addButton: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brand.strong,
    borderRadius: 10,
  },
  addButtonPressed: {
    backgroundColor: colors.brand.strongHover,
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.background.primary,
  },
});
