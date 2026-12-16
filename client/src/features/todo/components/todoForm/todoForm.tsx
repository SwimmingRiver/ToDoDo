import { useForm } from "react-hook-form";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { colors } from "@/styles/colors";
import {
  REMINDER_SETTING_OPTIONS,
  REMINDER_UNIT_OPTIONS,
  CUSTOM_REMINDER_CHOICE,
  DEFAULT_CUSTOM_REMINDER,
  offsetToCustom,
  resolveReminderChoice,
  customToOffset,
  parseReminderSetting,
  isReminderAlreadyPassed,
  REMINDER_PASSED_HINT,
  REMINDER_RECURRING_HINT,
  toReminderChoice,
  useReminderDefault,
  useReminderPrompt,
} from "@/features/reminders";
import {
  DEFAULT_REMINDER_SETTING,
  reminderSettingLabel,
  type ReminderSetting,
  type ReminderUnit,
} from "@tododo/core/dist/reminders/index.js";

import {
  useCreateTodo,
  useUpdateTodo,
  useCreateChildTodo,
  useCreateRecurringTodo,
  useEditRecurringSeries,
  useDeleteTodo,
  useGetTodos,
} from "../../hooks";
import {
  useToast,
  ConfirmModal,
  toDatetimeLocalValue,
  useAutoGrowTextArea,
  DESCRIPTION_MAX_LENGTH,
} from "@/shared";
import type { RecurrenceRule, Todo } from "../../types";
import RecurrenceFields from "../recurrence/recurrenceFields";
import { getRecurrenceValidationError } from "../recurrence/recurrenceValidation";
import { getTodoDateValidationError } from "../../utils/todoDateValidation";
import {
  toFormValue,
  toRecurrenceRule,
} from "../recurrence/recurrenceTransform";
import type { RecurrenceFormValue } from "../recurrence/recurrenceFields.types";
import {
  FormContainer,
  InputLabel,
  Input,
  DateTimeRow,
  FieldHint,
  TextArea,
  MoreButton,
  MoreButtonContainer,
  DetailSection,
  DetailContent,
  Select,
  ReminderHint,
  CustomReminderRow,
  CustomReminderSuffix,
} from "./todoForm.styles";

const REMINDER_DISABLED_HINT = "마감일시를 정하면 알림을 고를 수 있어요";

interface TodoFormData {
  title: string;
  description?: string;
  priority?: "low" | "medium" | "high";
  startAt?: string;
  dueAt?: string;
  /** select 값: "default" | "off" | "0" | "10" | ... | "custom" — 저장 전 resolveReminderChoice로 바꾼다. */
  reminder?: string;
  /** reminder가 "custom"일 때의 직접 입력 칸. 문서에는 저장하지 않는다. */
  reminderAmount?: string;
  reminderUnit?: ReminderUnit;
}

/** 편집 시 직접 입력 칸 초기값: 저장된 값이 비프리셋이면 그 값을 단위로 풀어 채운다. */
const initialCustomReminder = (value: unknown) =>
  toReminderChoice(value) === CUSTOM_REMINDER_CHOICE && typeof value === "number"
    ? offsetToCustom(value)
    : DEFAULT_CUSTOM_REMINDER;

interface TodoFormProps {
  todo?: Todo;
  parentId?: string;
  /**
   * 오늘·캘린더에서 고른 날짜("yyyy-MM-dd"). 주면 시작일시를 날짜·시각 두 칸으로 나눠
   * 날짜만 채우고 시각은 비워 둔다. 시각을 비운 채 저장하면 그날 0시가 시작일이다.
   */
  initialStartDate?: string;
  onClose?: () => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

const TodoForm = ({ todo, parentId, initialStartDate, onClose, onSubmittingChange }: TodoFormProps) => {
  const [showMore, setShowMore] = useState(false);
  const toast = useToast();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<TodoFormData>({
    defaultValues: todo
      ? {
          title: todo.title,
          description: todo.description,
          priority: todo.priority,
          startAt: todo.startAt ? toDatetimeLocalValue(todo.startAt) : undefined,
          dueAt: todo.dueAt ? toDatetimeLocalValue(todo.dueAt) : undefined,
          reminder: toReminderChoice(todo.reminderOffsetMinutes),
          reminderAmount: initialCustomReminder(todo.reminderOffsetMinutes).amount,
          reminderUnit: initialCustomReminder(todo.reminderOffsetMinutes).unit,
        }
      : {
          reminder: "default",
          reminderAmount: DEFAULT_CUSTOM_REMINDER.amount,
          reminderUnit: DEFAULT_CUSTOM_REMINDER.unit,
          ...(initialStartDate && { startAt: `${initialStartDate}T00:00` }),
        },
  });
  const createTodo = useCreateTodo();
  const updateTodo = useUpdateTodo();
  const createChildTodo = useCreateChildTodo();
  const createRecurringTodo = useCreateRecurringTodo();
  const editRecurringSeries = useEditRecurringSeries();
  const deleteTodo = useDeleteTodo();
  const { data: allTodos } = useGetTodos();

  const isSubmitting =
    createTodo.isPending ||
    updateTodo.isPending ||
    createChildTodo.isPending ||
    createRecurringTodo.isPending ||
    deleteTodo.isPending;

  useEffect(() => {
    onSubmittingChange?.(isSubmitting);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSubmitting]);

  // 날짜만 미리 채운 새 할 일은 시작일시를 두 칸으로 나눈다. 00:00을 채워 보여주면
  // 사용자가 시각을 이미 정한 것으로 읽기 때문이다. 시각은 사용자가 고를 때까지 비어 있다.
  const splitStart = !todo && !!initialStartDate;
  const [startDate, setStartDate] = useState(initialStartDate ?? "");
  const [startTime, setStartTime] = useState("");
  const updateSplitStart = (date: string, time: string) => {
    setStartDate(date);
    setStartTime(time);
    setValue("startAt", date ? `${date}T${time || "00:00"}` : "");
  };
  const startTimeUnset = splitStart && !!startDate && !startTime;

  const startAtWatch = watch("startAt");
  const dueAtWatch = watch("dueAt");
  const descriptionWatch = watch("description");
  const { data: reminderDefault = DEFAULT_REMINDER_SETTING } = useReminderDefault();
  const { offerReminders } = useReminderPrompt();
  // 저장 성공 후 마감이 있으면 알림 안내를 제안한다(조건 판단은 Provider가 한다).
  const offerIfDue = (dueAtIso: string | null) => {
    if (dueAtIso) offerReminders();
  };

  const { setRef: setDescriptionRef, resize: resizeDescription } =
    useAutoGrowTextArea(descriptionWatch);

  // "더보기"로 접혀 있는 동안 textarea는 grid 0fr 안에 있어 높이 측정이 신뢰할 수 없다.
  // 섹션이 열리는 시점에 한 번 더 재서 기존 값이 잘려 보이지 않게 한다.
  useEffect(() => {
    if (showMore) resizeDescription();
  }, [showMore, resizeDescription]);

  // 설명 에러 메시지는 접히는 DetailSection 안에 있다. 접힌 상태로 저장을 누르면
  // 유효성 검사에 걸려 제출은 막히는데 메시지는 0fr 안에 잘려 보이지 않고, RHF의
  // shouldFocusError가 안 보이는 textarea로 포커스를 옮겨 폼이 죽은 것처럼 보인다.
  // 에러가 생기면 섹션을 열어 사용자가 무엇이 문제인지 볼 수 있게 한다.
  useEffect(() => {
    if (errors.description) setShowMore(true);
  }, [errors.description]);

  // 하위 할 일 생성 폼(parentId 존재, 케이스 D)에서는 반복 섹션 자체를 렌더링하지 않는다.
  const showRecurrenceSection = !parentId;

  const hasChildren = useMemo(() => {
    if (!todo) return false;
    return (allTodos ?? []).some((t) => t.parentId === todo.id);
  }, [allTodos, todo]);

  const [recurrenceValue, setRecurrenceValue] = useState<RecurrenceFormValue | null>(
    () => toFormValue(todo?.recurrence ?? null),
  );
  // 마감이 없고 반복도 아니면 알림을 걸 수 없다. 숨기지 않고 비활성+이유 안내(앱과 같게).
  const reminderDisabled = !(dueAtWatch || (recurrenceValue && startAtWatch));
  const reminderWatch = watch("reminder");
  const reminderAmountField = register("reminderAmount");
  const reminderAmountWatch = watch("reminderAmount");
  const reminderUnitWatch = watch("reminderUnit");
  // 반복은 회차마다 마감이 달라 판단하지 않는다. 직접 입력이 잘못된 값이면 오류는 저장 때 알린다.
  const reminderPassed =
    !reminderDisabled &&
    !recurrenceValue &&
    !!dueAtWatch &&
    isReminderAlreadyPassed(
      new Date(dueAtWatch).toISOString(),
      reminderWatch === CUSTOM_REMINDER_CHOICE
        ? customToOffset({ amount: reminderAmountWatch ?? "", unit: reminderUnitWatch ?? DEFAULT_CUSTOM_REMINDER.unit })
        : parseReminderSetting(reminderWatch),
      Date.now(),
    );

  // 반복의 시작 앵커는 startAt이다. startAt이 지워지면(반복이 이미 켜진 상태) 반복
  // 체크박스를 강제 OFF하고 value를 리셋한다.
  useEffect(() => {
    if (!startAtWatch && recurrenceValue !== null) {
      setRecurrenceValue(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAtWatch]);

  // 새 시리즈(원래 반복이 아니던 할 일)에서는 반복이 켜진 동안 만료일시를 숨긴다.
  // RHF 기본값(shouldUnregister: false)이라 숨겨도 값은 보존돼 끄면 그대로 돌아온다.
  const hideDueAt = showRecurrenceSection && recurrenceValue !== null && !todo?.recurrence;

  const recurrenceDisabled = hasChildren || !startAtWatch;
  const recurrenceDisabledReason: "hasChildren" | "noStartAt" | undefined = hasChildren
    ? "hasChildren"
    : !startAtWatch
      ? "noStartAt"
      : undefined;

  const [isSeriesConfirmOpen, setIsSeriesConfirmOpen] = useState(false);
  const [pendingSeriesUpdate, setPendingSeriesUpdate] = useState<Todo | null>(null);

  const closeSeriesConfirm = () => {
    setIsSeriesConfirmOpen(false);
    setPendingSeriesUpdate(null);
  };

  const handleConfirmSeriesEdit = () => {
    if (!pendingSeriesUpdate) return;
    editRecurringSeries.mutate(pendingSeriesUpdate, {
      onSuccess: () => {
        toast.success("수정 완료", `"${pendingSeriesUpdate.title}" 반복 일정이 수정됐어요`);
        closeSeriesConfirm();
        offerIfDue(pendingSeriesUpdate.recurrence ? pendingSeriesUpdate.startAt : pendingSeriesUpdate.dueAt);
        onClose?.();
      },
      onError: () => {
        toast.error("수정 실패", "반복 일정 수정 중 오류가 생겼어요");
        // 실패 시 모달만 닫고 폼은 유지(재시도 가능하도록) — pendingSeriesUpdate는 비운다
        closeSeriesConfirm();
      },
    });
  };

  const onSubmit = (data: TodoFormData) => {
    if (isSubmitting) return;

    // reminder는 select용 문자열이라 문서에 그대로 저장하면 안 된다. 아래 경로들은
    // data 대신 fields를 전개하고 reminderOffsetMinutes를 따로 넣는다.
    const { reminder, reminderAmount, reminderUnit, ...fields } = data;

    // 새 시리즈에서는 만료일시를 숨기므로(값은 보존) 검증에서도 제외한다.
    const dateValidationError = getTodoDateValidationError(
      data.startAt ?? null,
      hideDueAt ? null : (data.dueAt ?? null),
    );
    if (dateValidationError) {
      toast.error("입력 확인", dateValidationError);
      return;
    }

    // 반복은 시작 시각이 매 회차 마감이 된다. 시각을 고르지 않은 채 반복을 켜면
    // 0시 마감 회차가 쌓이므로 막는다(직접 고른 00:00은 통과).
    if (startTimeUnset && recurrenceValue !== null) {
      toast.error("입력 확인", "반복할 시각을 정해 주세요");
      return;
    }

    // 반복 종료 조건은 dueAt이 아니라 폼 값(recurrenceValue)에서 온다.
    if (showRecurrenceSection) {
      const validationError = getRecurrenceValidationError(recurrenceValue, startAtWatch ?? null);
      if (validationError) {
        toast.error("입력 확인", validationError);
        return;
      }
    }

    // datetime-local input의 값을 ISO string으로 변환
    const dueAtIso = data.dueAt ? new Date(data.dueAt).toISOString() : null;
    // disabled select는 DOM 속성일 뿐 register 밖이라 RHF가 값을 계속 제출한다.
    // 마감일을 지운 채로 저장하면 이전에 재지정해둔 값이 그대로 남으므로,
    // 마감이 없으면 select 값과 무관하게 항상 기본값(null)으로 되돌린다.
    // 반복이 켜져 있으면 각 회차에 마감(=시작 시각)이 있으므로 dueAt과 무관하게 저장한다.
    const isRecurring = showRecurrenceSection && recurrenceValue !== null;
    const startAtIso = data.startAt ? new Date(data.startAt).toISOString() : null;
    let reminderOffsetMinutes: ReminderSetting | null = null;
    if (isRecurring || dueAtIso) {
      const resolved = resolveReminderChoice(reminder ?? "default", {
        amount: reminderAmount ?? "",
        unit: reminderUnit ?? DEFAULT_CUSTOM_REMINDER.unit,
      });
      if (!resolved.ok) {
        toast.error("입력 확인", resolved.error);
        return;
      }
      reminderOffsetMinutes = resolved.value;
    }
    const offerTarget = isRecurring ? startAtIso : dueAtIso;

    if (todo) {
      const newRecurrence = !showRecurrenceSection ? null : toRecurrenceRule(recurrenceValue);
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
        // 4-4절: 반복 시리즈였던 할 일의 수정(반복 유지든 OFF 전환이든)은 항상 확인 모달을
        // 먼저 띄우고, "이후 일정에 적용" 클릭 시에만 실제 mutate를 실행한다.
        setPendingSeriesUpdate(updatedFields);
        setIsSeriesConfirmOpen(true);
        return;
      }

      if (!wasRecurring && newRecurrence) {
        // 반복이 원래 없던 기존 할 일에 이번 저장에서 새로 반복을 켠 경우.
        // "신규 반복 설정"이지 시리즈 수정이 아니므로 확인 모달은 띄우지 않는다(4-4절).
        //
        // 판단 근거: useEditRecurringSeries(editRecurringSeries API)는 recurrenceId가
        // 없으면 즉시 에러를 던지도록 구현되어 있어(todoApi.ts), recurrenceId가 아직 null인
        // 이 기존 단일 todo에는 사용할 수 없다. 대신 useCreateRecurringTodo로 새 반복
        // 인스턴스들을 먼저 생성하고, 성공한 뒤에만 기존 단일 문서를 삭제한다 — 생성 실패 시
        // 기존 데이터가 그대로 보존되는 쪽이(반대 순서보다) 더 안전한 실패 모드이기 때문이다.
        createRecurringTodo.mutate(updatedFields, {
          onSuccess: () => {
            deleteTodo.mutate(todo.id, {
              onSuccess: () => {
                toast.success(
                  "반복 설정 완료",
                  `"${data.title}" 할 일이 반복 일정으로 전환됐어요`,
                );
                offerIfDue(offerTarget);
                onClose?.();
              },
              onError: () => {
                toast.error(
                  "정리 실패",
                  "새 반복 일정은 만들었지만 기존 항목을 정리하지 못했어요. 목록을 확인해주세요",
                );
                onClose?.();
              },
            });
          },
          onError: () => {
            toast.error("수정 실패", "할 일 수정 중 오류가 생겼어요");
          },
        });
        return;
      }

      // 일반(비반복) 수정
      updateTodo.mutate(updatedFields, {
        onSuccess: () => {
          toast.success("수정 완료", `"${data.title}" 할 일이 수정됐어요`);
          offerIfDue(offerTarget);
          onClose?.();
        },
        onError: () => {
          toast.error("수정 실패", "할 일 수정 중 오류가 생겼어요");
        },
      });
    } else if (parentId) {
      // 자식 todo 생성 (반복 설정 대상 아님)
      // 빈 datetime-local 값은 null이 아닌 ""라서 그대로 저장하면 캘린더 등
      // ?? 기반 소비처가 오동작한다 — 다른 경로처럼 ISO/null로 정규화한다
      createChildTodo.mutate(
        {
          parentId,
          todo: {
            ...fields,
            startAt: data.startAt ? new Date(data.startAt).toISOString() : null,
            dueAt: dueAtIso,
            reminderOffsetMinutes,
          },
        },
        {
          onSuccess: () => {
            toast.success("추가 완료", `"${data.title}" 하위 할 일이 추가됐어요`);
            offerIfDue(offerTarget);
            onClose?.();
          },
          onError: () => {
            toast.error("추가 실패", "하위 할 일 추가 중 오류가 생겼어요");
          },
        }
      );
    } else if (recurrenceValue) {
      // 반복 설정된 신규 할 일 생성 — 확인 모달 없음(4-4절)
      const newRecurrence = toRecurrenceRule(recurrenceValue) as RecurrenceRule;
      createRecurringTodo.mutate(
        {
          ...fields,
          startAt: data.startAt ? new Date(data.startAt).toISOString() : null,
          dueAt: dueAtIso,
          recurrence: newRecurrence,
          reminderOffsetMinutes,
        } as Todo,
        {
          onSuccess: () => {
            toast.success("추가 완료", `"${data.title}" 반복 할 일이 추가됐어요`);
            offerIfDue(offerTarget);
            onClose?.();
          },
          onError: () => {
            toast.error("추가 실패", "반복 할 일 추가 중 오류가 생겼어요");
          },
        }
      );
    } else {
      // 일반 todo 생성 — 빈 datetime-local 값("")을 null로, 값은 ISO로 정규화
      createTodo.mutate(
        {
          ...fields,
          startAt: data.startAt ? new Date(data.startAt).toISOString() : null,
          dueAt: dueAtIso,
          reminderOffsetMinutes,
        } as Todo, {
        onSuccess: () => {
          toast.success("추가 완료", `"${data.title}" 할 일이 추가됐어요`);
          offerIfDue(offerTarget);
          onClose?.();
        },
        onError: () => {
          toast.error("추가 실패", "할 일 추가 중 오류가 생겼어요");
        },
      });
    }
  };

  // register가 ref 슬롯을 가져가므로, auto-grow용 ref와 합치려면 미리 분리해 둔다.
  const { ref: descriptionFieldRef, ...descriptionField } = register("description", {
    maxLength: {
      value: DESCRIPTION_MAX_LENGTH,
      message: `설명은 ${DESCRIPTION_MAX_LENGTH}자 이내로 입력해주세요`,
    },
  });

  // register()가 매 렌더 새 ref 함수를 반환해 인라인으로 합치면 타건마다 ref가
  // 떨어졌다 붙는다(그때마다 resize()로 강제 리플로우 1회 추가).
  // 최신 ref를 박스에 담아 호출해 stale 없이 identity를 고정한다.
  const latestFieldRef = useRef(descriptionFieldRef);
  latestFieldRef.current = descriptionFieldRef;

  const setDescriptionTextArea = useCallback(
    (el: HTMLTextAreaElement | null) => {
      latestFieldRef.current(el);
      setDescriptionRef(el);
    },
    [setDescriptionRef]
  );

  return (
    <>
      <FormContainer id="todo-form" onSubmit={handleSubmit(onSubmit)}>
        <InputLabel>할 일</InputLabel>
        <Input
          {...register("title", { required: "제목을 입력해주세요" })}
          placeholder="무엇을 해야 하나요?"
          autoFocus
        />
        {errors.title && (
          <span style={{ color: colors.danger.text, fontSize: "12px" }}>
            {errors.title.message}
          </span>
        )}

        {/* 날짜는 "더보기" 밖에 둔다: 오늘 화면의 놓친 일·빠른 입력이 시작일 중심이라 바로 보여야 한다. */}
        {splitStart ? (
          <>
            <InputLabel as="span">시작일시</InputLabel>
            <DateTimeRow>
              <Input
                type="date"
                aria-label="시작 날짜"
                value={startDate}
                onChange={(e) => updateSplitStart(e.target.value, e.target.value ? startTime : "")}
              />
              <Input
                type="time"
                aria-label="시작 시각"
                value={startTime}
                disabled={!startDate}
                onChange={(e) => updateSplitStart(startDate, e.target.value)}
              />
            </DateTimeRow>
            {startTimeUnset && recurrenceValue !== null && (
              <FieldHint>반복하려면 시작 시각을 정해 주세요</FieldHint>
            )}
          </>
        ) : (
          <>
            <InputLabel htmlFor="todo-start-at">시작일시</InputLabel>
            <Input id="todo-start-at" type="datetime-local" {...register("startAt")} />
          </>
        )}

        {!hideDueAt && (
          <>
            <InputLabel htmlFor="todo-due-at">마감일시</InputLabel>
            <Input id="todo-due-at" type="datetime-local" {...register("dueAt")} />
          </>
        )}

        <DetailSection $isOpen={showMore}>
          <DetailContent>
            <InputLabel>설명</InputLabel>
            <TextArea
              {...descriptionField}
              ref={setDescriptionTextArea}
              rows={2}
              placeholder="상세 설명을 입력하세요"
            />
            {errors.description && (
              <span style={{ color: colors.danger.text, fontSize: "12px" }}>
                {errors.description.message}
              </span>
            )}

            <InputLabel>우선순위</InputLabel>
            <Select {...register("priority")} defaultValue="medium">
              <option value="low">낮음</option>
              <option value="medium">보통</option>
              <option value="high">높음</option>
            </Select>

            <InputLabel htmlFor="todo-reminder">마감 알림</InputLabel>
            <Select
              id="todo-reminder"
              aria-label="마감 알림"
              aria-describedby={
                reminderDisabled
                  ? "todo-reminder-hint"
                  : showRecurrenceSection && recurrenceValue
                    ? "todo-reminder-recurring-hint"
                    : undefined
              }
              {...register("reminder")}
              disabled={reminderDisabled}
            >
              <option value="default">기본값 ({reminderSettingLabel(reminderDefault)})</option>
              {REMINDER_SETTING_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              <option value={CUSTOM_REMINDER_CHOICE}>직접 입력</option>
            </Select>
            {!reminderDisabled && reminderWatch === CUSTOM_REMINDER_CHOICE && (
              <CustomReminderRow>
                <Input
                  type="text"
                  inputMode="numeric"
                  aria-label="알림 시점 숫자"
                  {...reminderAmountField}
                  onChange={(e) => {
                    // 숫자 외 글자(붙여넣기 포함)는 칸에 남기지 않는다.
                    e.target.value = e.target.value.replace(/\D/g, "");
                    reminderAmountField.onChange(e);
                  }}
                />
                <Select aria-label="알림 시점 단위" {...register("reminderUnit")}>
                  {REMINDER_UNIT_OPTIONS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <CustomReminderSuffix>전</CustomReminderSuffix>
              </CustomReminderRow>
            )}
            {reminderDisabled && <ReminderHint id="todo-reminder-hint">{REMINDER_DISABLED_HINT}</ReminderHint>}
            {reminderPassed && <ReminderHint role="status">{REMINDER_PASSED_HINT}</ReminderHint>}
            {!reminderDisabled && showRecurrenceSection && recurrenceValue && (
              <ReminderHint id="todo-reminder-recurring-hint">{REMINDER_RECURRING_HINT}</ReminderHint>
            )}

            {showRecurrenceSection && (
              <RecurrenceFields
                disabled={recurrenceDisabled}
                disabledReason={recurrenceDisabledReason}
                startAt={startAtWatch ?? null}
                value={recurrenceValue}
                onChange={setRecurrenceValue}
              />
            )}
          </DetailContent>
        </DetailSection>

        <MoreButtonContainer>
          <MoreButton type="button" onClick={() => setShowMore(!showMore)}>
            {showMore ? "간단히" : "더보기"}
          </MoreButton>
        </MoreButtonContainer>
      </FormContainer>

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
    </>
  );
};

export default TodoForm;
