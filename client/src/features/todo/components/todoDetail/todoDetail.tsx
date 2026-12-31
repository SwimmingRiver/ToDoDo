import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams, useNavigate } from "react-router-dom";
import { FormProvider, useForm } from "react-hook-form";
import {
  useTodoDetail,
  useUpdateTodo,
  useCreateRecurringTodo,
  useEditRecurringSeries,
  useDeleteTodo,
  useDeleteRecurringSeries,
  useGetTodos,
} from "../../hooks";
import type { Todo } from "../../types";
import { CircleAlert, CornerLeftUp, SearchX, Trash2, Plus, ChevronDown, ChevronRight } from "lucide-react";
import {
  useToast,
  CheckboxSkeleton,
  ConfirmModal,
  EmptyState,
  toDatetimeLocalValue,
  useAutoGrowTextArea,
  extractLinks,
  toDescriptionSegments,
  DESCRIPTION_MAX_LENGTH,
} from "@/shared";
import { Input, Select } from "@/shared/ui/field";
import { useReminderPrompt } from "@/features/reminders";
import type { ReminderSetting } from "@tododo/core/dist/reminders/index.js";
import type { Status } from "@/styles/statusColors";
import StatusButtons from "./statusButtons";
import ReminderFields from "../reminder/reminderFields";
import {
  resolveReminderFormFields,
  toReminderFormFields,
  type ReminderFormFields,
} from "../reminder/reminderFormFields";
import DetailPanel from "./detailPanel";
import DescriptionLinkAction from "./descriptionLinkAction";
import useModal from "@/shared/hooks/useModal";
import useUnsavedChangesGuard from "@/shared/hooks/useUnsavedChangesGuard";
import Modal from "@/shared/ui/modal/modal";
import RecurrenceFields from "../recurrence/recurrenceFields";
import { getRecurrenceValidationError } from "../recurrence/recurrenceValidation";
import { getTodoDateValidationError } from "../../utils/todoDateValidation";
import {
  toFormValue,
  toRecurrenceRule,
} from "../recurrence/recurrenceTransform";
import type { RecurrenceFormValue } from "../recurrence/recurrenceFields.types";
import ChildTodoCard from "../childTodoCard";
import TodoForm from "../todoForm/todoForm";
import { ProgressBar, ProgressFill, EmptyChildMessage } from "../projectCard.styles";
import { getProjectProgress } from "../../utils/projectUtils";
import {
  PanelFooterActions,
  DeleteButtonLabel,
  FormContainer,
  DateRow,
  MetaText,
  ParentLink,
  FormGroup,
  Label,
  LabelRow,
  TextArea,
  DescriptionField,
  DescriptionOverlay,
  OverlayLink,
  Button,
  ErrorText,
  SubtaskSectionHeader,
  SubtaskLabelGroup,
  SubtaskCountBadge,
  SubtaskHeaderActions,
  SubtaskIconButton,
  SubtaskListContainer,
  EmptyChildAddButton,
} from "./todoDetail.styles";

// 상태는 버튼을 누르면 바로 저장되므로 폼 값에 두지 않는다.
interface TodoFormData extends ReminderFormFields {
  title: string;
  description?: string;
  priority: "low" | "medium" | "high";
  startAt?: string;
  dueAt?: string;
}

const toFormData = (todo: Todo): TodoFormData => ({
  title: todo.title,
  description: todo.description || "",
  priority: todo.priority,
  startAt: todo.startAt ? toDatetimeLocalValue(todo.startAt) : "",
  dueAt: todo.dueAt ? toDatetimeLocalValue(todo.dueAt) : "",
  ...toReminderFormFields(todo.reminderOffsetMinutes),
});

const NO_CHILD_FOR_RECURRING = "반복 할 일에는 하위 할 일을 추가할 수 없어요";

/** 오류 문구가 나타날 때 한 번, 스크롤 영역 밖(저장 줄 뒤)에 있으면 보이는 곳까지 올린다. */
const revealOnMount = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: "nearest" });

const formatDateTime = (dateString: string | null) => {
  if (!dateString) return "-";
  return new Date(dateString).toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const TodoDetailView = ({ id }: { id: string }) => {
  const navigate = useNavigate();
  const { todo, isError, isMissing, refetch } = useTodoDetail({ id });
  const updateTodo = useUpdateTodo();
  const createRecurringTodo = useCreateRecurringTodo();
  const editRecurringSeries = useEditRecurringSeries();
  const deleteTodo = useDeleteTodo();
  const deleteRecurringSeries = useDeleteRecurringSeries();
  const { data: allTodos } = useGetTodos();
  const toast = useToast();

  const { offerReminders } = useReminderPrompt();

  const form = useForm<TodoFormData>({
    values: todo ? toFormData(todo) : undefined,
    // values prop은 넘긴 객체가 달라지면 폼 전체를 서버 값으로 되돌린다. 그런데 그
    // 리셋을 유발하는 기능이 이 패널 안에 있다 — 상태 버튼을 누르거나 하위 할 일을
    // 추가하면 ["todoDetail"]이 갱신되고, 그때 다른 기기에서 바뀐 값까지 따라 들어오면
    // values가 달라진다. 그대로 두면 그 순간 입력 중이던 설명이 사라진다.
    // 사용자가 건드린 필드만 지키고 나머지는 정상적으로 서버 값을 따라간다.
    resetOptions: { keepDirtyValues: true },
  });
  const {
    register,
    handleSubmit,
    watch,
    getValues,
    setError,
    clearErrors,
    formState: { errors },
  } = form;

  const startAtWatch = watch("startAt");
  const descriptionWatch = watch("description");

  const { setRef: setDescriptionRef } = useAutoGrowTextArea(descriptionWatch);

  // 저장된 값이 아니라 입력 중인 값에서 링크를 뽑는다 — 붙여넣자마자 링크가 인식됐는지
  // 확인할 수 있어야 오탐(파일명 등)도 그 자리에서 알아챌 수 있다.
  const descriptionLinks = useMemo(
    () => extractLinks(descriptionWatch),
    [descriptionWatch]
  );

  // 본문 하이라이트용 — 위치를 보존하고 중복 URL도 각각 유지한다(extractLinks와 요구가 다름).
  const descriptionSegments = useMemo(
    () => toDescriptionSegments(descriptionWatch),
    [descriptionWatch]
  );
  // 링크가 없으면 오버레이를 아예 렌더하지 않는다 — 이득 없이 정렬 리스크만 지는 상태를 만들지 않는다.
  const hasDescriptionHighlight = descriptionSegments.some((s) => s.isLink);

  // register가 ref 슬롯을 가져가므로, auto-grow용 ref와 합치려면 미리 분리해 둔다.
  const { ref: descriptionFieldRef, ...descriptionField } = register("description", {
    maxLength: {
      value: DESCRIPTION_MAX_LENGTH,
      message: `설명은 ${DESCRIPTION_MAX_LENGTH}자 이내로 입력해주세요`,
    },
  });

  // register()는 매 렌더 새 ref 함수를 반환한다. 그대로 인라인으로 합치면 ref의
  // identity가 매번 달라져 React가 타건마다 ref를 null로 뗐다 다시 붙이고, 그때마다
  // setRef가 resize()를 호출해 강제 리플로우가 한 번 더 일어난다.
  // 최신 ref를 ref 박스에 담아 호출하면 stale 없이 identity를 고정할 수 있다.
  const latestFieldRef = useRef(descriptionFieldRef);
  latestFieldRef.current = descriptionFieldRef;

  const setDescriptionTextArea = useCallback(
    (el: HTMLTextAreaElement | null) => {
      latestFieldRef.current(el);
      setDescriptionRef(el);
    },
    [setDescriptionRef]
  );

  // 하위 투두 배열 자체를 계산해두면(기존엔 존재 여부만 boolean으로 계산했음)
  // 반복 설정 비활성화 조건(hasChildren)과 신규 하위 투두 섹션 렌더링을 동일한
  // 데이터에서 파생시킬 수 있다 — 동작은 기존과 완전히 동일(existence -> length>0).
  const childTodos = useMemo(() => {
    if (!todo) return [];
    return (allTodos ?? []).filter((t) => t.parentId === todo.id);
  }, [allTodos, todo]);

  const hasChildren = childTodos.length > 0;

  const progress = useMemo(
    () => (todo ? getProjectProgress(allTodos ?? [], todo.id) : 0),
    [allTodos, todo],
  );
  const doneChildCount = childTodos.filter((t) => t.status === "done").length;

  const parentTodo = todo?.parentId ? allTodos?.find((t) => t.id === todo.parentId) : undefined;
  const location = useLocation();
  const goToParent = () => {
    if (!parentTodo) return;
    // 상위에서 들어왔으면 되돌아간다. 아니면 이 화면을 상위로 바꾼다. 새로 쌓으면 상위를
    // 닫았을 때 목록이 아니라 다시 하위로 돌아온다.
    if (location.state?.fromParent) navigate(-1);
    else navigate(`/todo/${parentTodo.id}`, { replace: true });
  };

  const [isSubtaskExpanded, setIsSubtaskExpanded] = useState(true);
  const { isOpen: isAddChildOpen, setIsOpen: setIsAddChildOpen } = useModal();
  const { isOpen: isEditChildOpen, setIsOpen: setIsEditChildOpen } = useModal();
  const [isAddChildSubmitting, setIsAddChildSubmitting] = useState(false);
  const [isEditChildSubmitting, setIsEditChildSubmitting] = useState(false);
  const [editingChildTodo, setEditingChildTodo] = useState<Todo | null>(null);

  const handleEditChild = (childTodo: Todo) => {
    setEditingChildTodo(childTodo);
    setIsEditChildOpen(true);
  };

  const [recurrenceValue, setRecurrenceValue] = useState<RecurrenceFormValue | null>(null);

  // 서버의 반복 규칙을 따라간다. 사용자가 이미 고쳤으면(직전 서버 값과 다르면) 그대로 둔다.
  // useForm의 keepDirtyValues와 같은 규칙이다. 따라가지 않으면 캐시로 먼저 열린 옛 규칙이
  // 남아, 고치지 않아도 나갈 때 묻고 저장하면 새 규칙을 옛 규칙으로 덮어쓴다.
  const serverRecurrence = JSON.stringify(todo ? toFormValue(todo.recurrence) : null);
  const syncedRecurrenceRef = useRef("null");
  useEffect(() => {
    const previous = syncedRecurrenceRef.current;
    syncedRecurrenceRef.current = serverRecurrence;
    setRecurrenceValue((current) =>
      JSON.stringify(current) === previous ? JSON.parse(serverRecurrence) : current,
    );
  }, [serverRecurrence]);

  // 반복의 시작 앵커는 startAt이다. startAt이 지워지면(반복이 이미 켜진 상태) 반복
  // 체크박스를 강제 OFF하고 value를 리셋한다.
  useEffect(() => {
    if (!startAtWatch && recurrenceValue !== null) {
      setRecurrenceValue(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAtWatch]);

  // 새 시리즈(원래 반복이 아니던 할 일)에서는 반복이 켜진 동안 마감일시를 숨긴다.
  // RHF 기본값(shouldUnregister: false)이라 숨겨도 값은 보존된다.
  const hideDueAt = recurrenceValue !== null && !todo?.recurrence;

  const recurrenceDisabled = hasChildren || !startAtWatch;
  const recurrenceDisabledReason: "hasChildren" | "noStartAt" | undefined = hasChildren
    ? "hasChildren"
    : !startAtWatch
      ? "noStartAt"
      : undefined;

  const [isSeriesConfirmOpen, setIsSeriesConfirmOpen] = useState(false);
  const [pendingSeriesUpdate, setPendingSeriesUpdate] = useState<Todo | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  // formState.isDirty는 쓰지 않는다. 상태 버튼을 눌러 서버 값이 다시 들어오면 고친 내용이
  // 남아 있어도 false로 돌아간다. 나가려는 순간의 값을 저장된 값과 직접 비교한다.
  const hasUnsavedChanges = () => {
    if (!todo) return false;
    const values = getValues();
    const saved = toFormData(todo);
    return (
      (Object.keys(saved) as (keyof TodoFormData)[]).some((key) => values[key] !== saved[key]) ||
      JSON.stringify(recurrenceValue) !== serverRecurrence
    );
  };
  const guard = useUnsavedChangesGuard(hasUnsavedChanges);

  const handleClose = () => {
    if (window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate("/today");
    }
  };

  /** 저장·삭제를 마친 뒤 닫기. 폼에 남은 값은 이미 처리됐으므로 묻지 않는다. */
  const closeAfterDone = () => {
    guard.allowLeave();
    handleClose();
  };

  const [isSaving, setIsSaving] = useState(false);
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * "저장"의 공통 흐름. mutate()의 콜백은 화면이 사라지면 불리지 않는다. 저장 중에 나가면
   * 반복 전환의 뒷단계(원래 할 일 삭제)와 실패 안내가 빠지므로 약속(promise)으로 이어서 처리한다.
   */
  const runSave = async (save: () => Promise<void>, failureMessage: string) => {
    setIsSaving(true);
    try {
      await save();
    } catch {
      toast.error("저장 실패", failureMessage);
      setIsSaving(false);
      return;
    }
    // 이미 나갔다면 지금 보고 있는 다른 화면을 닫으면 안 된다.
    if (mountedRef.current) closeAfterDone();
  };

  // 마감이 있는 할 일을 저장하면 알림 켜기를 제안한다(조건 판단은 Provider가 한다).
  const offerIfDue = (saved: Todo) => {
    if (saved.recurrence ? saved.startAt : saved.dueAt) offerReminders();
  };

  const closeSeriesConfirm = () => {
    setIsSeriesConfirmOpen(false);
    setPendingSeriesUpdate(null);
  };

  const handleConfirmDelete = () => {
    if (!todo) return;
    const title = todo.title;

    // todoList.tsx의 삭제 분기와 동일하게, 반복 시리즈면 recurrenceId 기준으로 전체
    // 시리즈를 지우고, 아니면 단일 문서만 지운다.
    if (todo.recurrenceId) {
      deleteRecurringSeries.mutate(todo.recurrenceId, {
        onSuccess: () => {
          toast.success("삭제 완료", `"${title}" 반복 일정이 모두 삭제됐어요`);
          setIsDeleteConfirmOpen(false);
          closeAfterDone();
        },
        onError: () => {
          toast.error("삭제 실패", "삭제 중 오류가 생겼어요");
          setIsDeleteConfirmOpen(false);
        },
      });
      return;
    }

    deleteTodo.mutate(todo.id, {
      onSuccess: () => {
        toast.success("삭제 완료", `"${title}"이(가) 삭제됐어요`);
        setIsDeleteConfirmOpen(false);
        closeAfterDone();
      },
      onError: () => {
        toast.error("삭제 실패", "삭제 중 오류가 생겼어요");
        setIsDeleteConfirmOpen(false);
      },
    });
  };

  const handleConfirmSeriesEdit = () => {
    if (!pendingSeriesUpdate) return;
    const update = pendingSeriesUpdate;
    runSave(async () => {
      try {
        await editRecurringSeries.mutateAsync(update);
      } finally {
        closeSeriesConfirm();
      }
      toast.success("저장 완료", "반복 일정이 저장됐어요");
      offerIfDue(update);
    }, "반복 일정 저장 중 오류가 생겼어요. 다시 시도해주세요");
  };

  const handleStatusChange = (status: Status) => {
    if (!todo) return;
    // 폼에 입력 중인 값은 넣지 않는다 — 제목·날짜 등은 "저장"을 눌러야 저장된다.
    updateTodo.mutate(
      { ...todo, status },
      {
        // 성공은 버튼 색으로 바로 보인다. 토스트를 띄우면 모바일에서 "저장" 버튼을 가린다.
        onError: () => toast.error("변경 실패", "상태 변경 중 오류가 생겼어요"),
      },
    );
  };

  const onSubmit = (data: TodoFormData) => {
    if (!todo) return;
    if (isSaving || updateTodo.isPending || deleteTodo.isPending) return;

    // 새 시리즈에서는 마감일시를 숨기므로(값은 보존) 검증에서도 제외한다.
    const dateValidationError = getTodoDateValidationError(
      data.startAt ?? null,
      hideDueAt ? null : (data.dueAt ?? null),
    );
    if (dateValidationError) {
      setError("dueAt", { message: dateValidationError }, { shouldFocus: true });
      return;
    }

    // 반복 종료 조건은 dueAt이 아니라 폼 값(recurrenceValue)에서 온다.
    const validationError = getRecurrenceValidationError(recurrenceValue, startAtWatch ?? null);
    if (validationError) {
      toast.error("입력 확인", validationError);
      return;
    }

    const dueAtIso = data.dueAt ? new Date(data.dueAt).toISOString() : null;
    const newRecurrence = toRecurrenceRule(recurrenceValue);

    // 알림 칸의 폼 값은 화면용 문자열이라 따로 떼어 분 단위 값으로 바꾼다. 마감도 반복도
    // 없으면 알림을 걸 수 없으므로 기본값(null)으로 되돌린다(추가·수정 창과 같은 규칙).
    const { reminder, reminderAmount, reminderUnit, ...fields } = data;
    let reminderOffsetMinutes: ReminderSetting | null = null;
    if (newRecurrence || dueAtIso) {
      const resolved = resolveReminderFormFields({ reminder, reminderAmount, reminderUnit });
      if (!resolved.ok) {
        toast.error("입력 확인", resolved.error);
        return;
      }
      reminderOffsetMinutes = resolved.value;
    }

    const updatedFields = {
      ...todo,
      ...fields,
      startAt: data.startAt ? new Date(data.startAt).toISOString() : null,
      dueAt: dueAtIso,
      recurrence: newRecurrence,
      reminderOffsetMinutes,
    } as Todo;

    const wasRecurring = todo.recurrence != null;

    if (wasRecurring) {
      // 4-4절: 반복 시리즈였던 할 일의 수정(반복 유지든 OFF 전환이든)은 확인 모달을 먼저 띄운다.
      setPendingSeriesUpdate(updatedFields);
      setIsSeriesConfirmOpen(true);
      return;
    }

    if (!wasRecurring && newRecurrence) {
      // todoForm.tsx와 동일한 근거: editRecurringSeries는 recurrenceId 없이는 호출할 수
      // 없으므로(todoApi.ts), 원래 비반복이던 todo를 새로 반복 전환할 때는
      // createRecurringTodo로 새 인스턴스를 먼저 만들고 성공 후에만 기존 문서를 삭제한다.
      runSave(async () => {
        await createRecurringTodo.mutateAsync(updatedFields);
        try {
          await deleteTodo.mutateAsync(todo.id);
        } catch {
          toast.error(
            "정리 실패",
            "새 반복 일정은 만들었지만 기존 항목을 정리하지 못했어요. 목록을 확인해주세요",
          );
          return;
        }
        toast.success("반복 설정 완료", "할 일이 반복 일정으로 전환됐어요");
        offerIfDue(updatedFields);
      }, "할 일 저장 중 오류가 생겼어요. 다시 시도해주세요");
      return;
    }

    runSave(async () => {
      await updateTodo.mutateAsync(updatedFields);
      toast.success("저장 완료", "할 일이 저장됐어요");
      offerIfDue(updatedFields);
    }, "할 일 저장 중 오류가 생겼어요. 다시 시도해주세요");
  };

  if (!todo) {
    return (
      <>
        <DetailPanel onClose={handleClose}>
          {!isError ? (
            <div role="status" aria-label="할 일을 불러오는 중">
              <CheckboxSkeleton count={3} />
            </div>
          ) : isMissing ? (
            <EmptyState
              icon={SearchX}
              title="할 일을 찾을 수 없어요"
              description="삭제됐거나 주소가 잘못됐을 수 있어요"
              actionLabel="목록으로 가기"
              onAction={() => navigate("/todo", { replace: true })}
            />
          ) : (
            <EmptyState
              icon={CircleAlert}
              title="할 일을 불러오지 못했어요"
              description="네트워크 연결을 확인하고 다시 시도해주세요"
              actionLabel="다시 시도"
              onAction={() => refetch()}
            />
          )}
        </DetailPanel>
      </>
    );
  }

  return (
    <>
      <DetailPanel
        onClose={handleClose}
        footer={
          <>
            <Button
              type="button"
              $variant="danger"
              onClick={() => setIsDeleteConfirmOpen(true)}
              aria-label="할 일 삭제"
            >
              <Trash2 size={16} />
              <DeleteButtonLabel>삭제</DeleteButtonLabel>
            </Button>
            <PanelFooterActions>
              <Button type="button" onClick={handleClose}>
                취소
              </Button>
              <Button
                type="submit"
                form="todo-detail-form"
                $variant="primary"
                disabled={isSaving || updateTodo.isPending || deleteTodo.isPending}
              >
                저장
              </Button>
            </PanelFooterActions>
          </>
        }
      >
        <FormContainer
          id="todo-detail-form"
          onSubmit={handleSubmit(onSubmit)}
        >
          {parentTodo && (
            <ParentLink type="button" onClick={goToParent} aria-label={`상위 할 일 ${parentTodo.title}`}>
              <CornerLeftUp size={14} aria-hidden="true" />
              <span>{parentTodo.title}</span>
            </ParentLink>
          )}

          <FormGroup>
            <Label htmlFor="todo-detail-title">제목</Label>
            <Input
              id="todo-detail-title"
              aria-invalid={!!errors.title}
              aria-describedby={errors.title ? "todo-detail-title-error" : undefined}
              {...register("title", { required: "제목을 입력해주세요" })}
              placeholder="할 일 제목"
            />
            {errors.title && (
              <ErrorText id="todo-detail-title-error">{errors.title.message}</ErrorText>
            )}
          </FormGroup>

          <StatusButtons
            status={todo.status}
            busy={updateTodo.isPending}
            onSelect={handleStatusChange}
            doneText={todo.doneAt ? `완료일 ${formatDateTime(todo.doneAt)}` : undefined}
          />

          <DateRow>
            <FormGroup>
              <Label htmlFor="todo-detail-start">시작일시</Label>
              <Input
                id="todo-detail-start"
                type="datetime-local"
                {...register("startAt", { onChange: () => clearErrors("dueAt") })}
              />
            </FormGroup>
            {!hideDueAt && (
              <FormGroup>
                <Label htmlFor="todo-detail-due">마감일시</Label>
                <Input
                  id="todo-detail-due"
                  type="datetime-local"
                  aria-invalid={!!errors.dueAt}
                  aria-describedby={errors.dueAt ? "todo-detail-due-error" : undefined}
                  {...register("dueAt")}
                />
                {errors.dueAt && (
                  <ErrorText id="todo-detail-due-error" ref={revealOnMount}>{errors.dueAt.message}</ErrorText>
                )}
              </FormGroup>
            )}
          </DateRow>

          <FormGroup>
            <FormProvider {...form}>
              <ReminderFields isRecurring={recurrenceValue !== null} />
            </FormProvider>
          </FormGroup>

          <FormGroup>
            <Label htmlFor="todo-detail-priority">우선순위</Label>
            <Select id="todo-detail-priority" {...register("priority")}>
              <option value="low">낮음</option>
              <option value="medium">보통</option>
              <option value="high">높음</option>
            </Select>
          </FormGroup>

          <FormGroup>
            <LabelRow>
              <Label htmlFor="todo-detail-description">설명</Label>
              {descriptionLinks.length > 0 && (
                <DescriptionLinkAction links={descriptionLinks} />
              )}
            </LabelRow>
            <DescriptionField $highlight={hasDescriptionHighlight}>
              {hasDescriptionHighlight && (
                // 실제 콘텐츠는 아래 textarea가 갖고 있다. 오버레이는 순수 장식이므로
                // 스크린리더에는 같은 본문이 두 번 읽히지 않도록 숨긴다.
                <DescriptionOverlay aria-hidden="true">
                  {descriptionSegments.map((segment, index) =>
                    segment.isLink ? (
                      <OverlayLink key={index}>{segment.text}</OverlayLink>
                    ) : (
                      <Fragment key={index}>{segment.text}</Fragment>
                    )
                  )}
                  {/* textarea는 끝의 개행 뒤 빈 줄을 렌더하지만 div는 접는다.
                      폭 0 문자를 붙여 마지막 줄 높이를 textarea와 맞춘다. */}
                  {"​"}
                </DescriptionOverlay>
              )}
              <TextArea
                {...descriptionField}
                ref={setDescriptionTextArea}
                id="todo-detail-description"
                placeholder="상세 설명을 입력하세요"
              />
            </DescriptionField>
            {errors.description && (
              <ErrorText>{errors.description.message}</ErrorText>
            )}
          </FormGroup>

          {!todo.parentId && (
            <FormGroup>
              <RecurrenceFields
                disabled={recurrenceDisabled}
                disabledReason={recurrenceDisabledReason}
                startAt={startAtWatch ?? null}
                value={recurrenceValue}
                onChange={setRecurrenceValue}
              />
            </FormGroup>
          )}

          {!todo.parentId && (
            <FormGroup>
              <SubtaskSectionHeader>
                <SubtaskLabelGroup>
                  <Label>하위 할 일</Label>
                  {hasChildren && (
                    <SubtaskCountBadge>
                      {doneChildCount}/{childTodos.length} 완료
                    </SubtaskCountBadge>
                  )}
                </SubtaskLabelGroup>
                {/* 비어 있을 때는 아래의 "첫 하위 할 일 추가" 하나만 둔다. */}
                {hasChildren && (
                  <SubtaskHeaderActions>
                    <SubtaskIconButton
                      type="button"
                      onClick={() => setIsAddChildOpen(true)}
                      disabled={todo.recurrence != null}
                      title={todo.recurrence != null ? NO_CHILD_FOR_RECURRING : undefined}
                      aria-label="하위 할 일 추가"
                    >
                      <Plus size={16} />
                    </SubtaskIconButton>
                    <SubtaskIconButton
                      type="button"
                      onClick={() => setIsSubtaskExpanded((prev) => !prev)}
                      aria-label={
                        isSubtaskExpanded ? "하위 할 일 접기" : "하위 할 일 펼치기"
                      }
                    >
                      {isSubtaskExpanded ? (
                        <ChevronDown size={16} />
                      ) : (
                        <ChevronRight size={16} />
                      )}
                    </SubtaskIconButton>
                  </SubtaskHeaderActions>
                )}
              </SubtaskSectionHeader>

              {!hasChildren &&
                (todo.recurrence != null ? (
                  <EmptyChildMessage>{NO_CHILD_FOR_RECURRING}</EmptyChildMessage>
                ) : (
                  <>
                    <EmptyChildMessage>하위 할 일이 없어요</EmptyChildMessage>
                    <EmptyChildAddButton type="button" onClick={() => setIsAddChildOpen(true)}>
                      + 첫 하위 할 일 추가
                    </EmptyChildAddButton>
                  </>
                ))}

              {isSubtaskExpanded && hasChildren && (
                <>
                  <ProgressBar>
                    <ProgressFill $progress={progress} />
                  </ProgressBar>
                  <SubtaskListContainer>
                    {childTodos.map((childTodo) => (
                      <ChildTodoCard
                        key={childTodo.id}
                        todo={childTodo}
                        onEdit={handleEditChild}
                      />
                    ))}
                  </SubtaskListContainer>
                </>
              )}
            </FormGroup>
          )}

          <MetaText>
            생성 {formatDateTime(todo.createdAt)} · 수정 {formatDateTime(todo.updatedAt)}
          </MetaText>
        </FormContainer>
      </DetailPanel>

      <ConfirmModal
        isOpen={isSeriesConfirmOpen}
        title="반복 일정 수정"
        message={
          "이 변경은 이 일정과 이후 일정에 적용돼요.\n\n이전 일정과 이미 완료됐거나 진행 중인 회차는 그대로 둬요."
        }
        confirmText="이후 일정에 적용"
        cancelText="취소"
        confirmDisabled={editRecurringSeries.isPending}
        onConfirm={handleConfirmSeriesEdit}
        onCancel={closeSeriesConfirm}
      />

      <ConfirmModal
        isOpen={isDeleteConfirmOpen}
        title="할 일 삭제"
        message={
          todo.recurrenceId
            ? `"${todo.title}"은(는) 반복 일정이에요.\n\n삭제하면 이 반복의 모든 일정이 함께 삭제돼요.`
            : `"${todo.title}"을(를) 삭제할까요?`
        }
        confirmText="삭제"
        cancelText="취소"
        confirmDisabled={deleteTodo.isPending || deleteRecurringSeries.isPending}
        onConfirm={handleConfirmDelete}
        onCancel={() => setIsDeleteConfirmOpen(false)}
      />

      <ConfirmModal
        isOpen={guard.isBlocked}
        title={isSaving ? "아직 저장하고 있어요" : "저장하지 않은 내용이 있어요"}
        message={isSaving ? "저장이 끝나면 자동으로 닫혀요." : "지금 나가면 고친 내용이 사라져요."}
        confirmText={isSaving ? "기다리지 않고 나가기" : "저장하지 않고 나가기"}
        cancelText={isSaving ? "기다리기" : "계속 수정"}
        onConfirm={guard.leave}
        onCancel={guard.stay}
      />

      <Modal title="하위 할 일 추가" isOpen={isAddChildOpen} setIsOpen={setIsAddChildOpen} disabled={isAddChildSubmitting} submitLabel="추가">
        <TodoForm
          parentId={todo.id}
          onClose={() => setIsAddChildOpen(false)}
          onSubmittingChange={setIsAddChildSubmitting}
        />
      </Modal>

      <Modal title="하위 할 일 수정" isOpen={isEditChildOpen} setIsOpen={setIsEditChildOpen} disabled={isEditChildSubmitting}>
        <TodoForm
          todo={editingChildTodo || undefined}
          onClose={() => setIsEditChildOpen(false)}
          onSubmittingChange={setIsEditChildSubmitting}
        />
      </Modal>
    </>
  );
};

/**
 * 라우트 파라미터만 바뀌면(예: 하위 할 일 카드 클릭 → navigate(`/todo/${child.id}`))
 * React Router는 같은 엘리먼트를 재사용하므로 컴포넌트가 **재마운트되지 않는다**.
 * 그러면 useForm의 values만 다음 todo로 갈아끼워지는데, resetOptions.keepDirtyValues가
 * 이전 todo에서 편집 중이던 값을 그대로 들고 가버린다 — 그 상태로 저장하면 A의 설명이
 * B에 덮어써진다.
 *
 * id를 key로 줘서 다른 todo로 이동하면 폼 상태를 새로 시작하게 한다.
 */
const TodoDetail = () => {
  const { id } = useParams<{ id: string }>();
  return <TodoDetailView key={id} id={id!} />;
};

export default TodoDetail;
