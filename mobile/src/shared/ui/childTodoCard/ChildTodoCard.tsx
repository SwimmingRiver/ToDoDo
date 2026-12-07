import { StyleSheet, Text, View } from "react-native";
import { Flag, Pencil, Trash2 } from "lucide-react-native";
import type { Todo } from "@tododo/core";
import { ColorDot } from "../colorDot/ColorDot";
import { IconButton } from "../iconButton/IconButton";
import { colors } from "../../../theme/colors";
import { statusColors } from "../../../theme/statusColors";
import { radius, spacing } from "../../../theme/spacing";
import { STATUS_TEXT } from "../../utils/projectUtils";

interface ChildTodoCardProps {
  todo: Todo;
  onOpenStatusSheet: (todo: Todo) => void;
  /** TodoDetailScreen으로 이동시킨다(연필 아이콘 = 상세/편집 진입점). */
  onEdit: (todo: Todo) => void;
  /**
   * 전달된 경우에만 휴지통을 보여준다. 목록 탭은 웹 좁은 화면과 같이 오탭 방지를 위해
   * 넘기지 않고(삭제는 상세 화면에서), TodoDetailScreen의 하위 영역만 넘긴다.
   */
  onDelete?: (id: string) => void;
  /** 삭제 실패 시 카드 하단에 보여줄 에러 메시지 */
  error?: string;
  /** 검색·필터 중 걸리지 않은 하위를 흐리게 보여준다(맥락 유지, 웹 ProjectCard dimmed와 같음). */
  dimmed?: boolean;
}

/**
 * 웹 ChildTodoCard(client/src/features/todo/components/childTodoCard.tsx) 대응.
 * 루트 ProjectCard가 펼쳤을 때만 인라인으로 렌더링한다.
 */
export const ChildTodoCard = ({
  todo,
  onOpenStatusSheet,
  onEdit,
  onDelete,
  error,
  dimmed = false,
}: ChildTodoCardProps) => {
  const statusColor = statusColors[todo.status];
  const isHighPriority = todo.priority === "high";

  return (
    <View
      testID={`child-card-${todo.id}`}
      style={[
        styles.card,
        { borderColor: statusColor.border },
        isHighPriority && styles.highPriority,
        dimmed && styles.dimmed,
      ]}
    >
      <View style={styles.row}>
        <ColorDot
          testID={`status-dot-${todo.id}`}
          color={statusColor.main}
          onPress={() => onOpenStatusSheet(todo)}
          accessibilityLabel={`상태 변경, 지금: ${STATUS_TEXT[todo.status]}`}
        />
        {/* 완료는 색만이 아니라 취소선으로도, 우선순위 높음은 왼쪽 빨간 선 말고 깃발로도 알린다(웹 #287). */}
        <Text style={[styles.title, todo.status === "done" && styles.titleDone]} numberOfLines={2}>
          {todo.title}
        </Text>
        {isHighPriority && (
          <View
            testID={`priority-high-${todo.id}`}
            accessible
            accessibilityRole="image"
            accessibilityLabel="우선순위 높음"
          >
            <Flag size={12} color={colors.danger.main} />
          </View>
        )}
        <View style={styles.actions}>
          <IconButton
            testID={`edit-child-${todo.id}`}
            icon={Pencil}
            accessibilityLabel="할 일 편집"
            onPress={() => onEdit(todo)}
          />
          {onDelete && (
            <IconButton
              testID={`delete-child-${todo.id}`}
              icon={Trash2}
              variant="danger"
              accessibilityLabel="할 일 삭제"
              onPress={() => onDelete(todo.id)}
            />
          )}
        </View>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    // 웹 ChildCardWrapper(09-16에 0.5→1px)와 같이 상태색 테두리가 잘 보이도록 1px.
    borderWidth: 1,
    backgroundColor: colors.background.primary,
    overflow: "hidden",
  },
  dimmed: {
    opacity: 0.45,
  },
  highPriority: {
    borderLeftWidth: 3,
    borderLeftColor: colors.danger.main,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 56,
  },
  title: {
    flex: 1,
    fontSize: 13,
    fontWeight: "400",
    color: colors.text.primary,
  },
  titleDone: {
    textDecorationLine: "line-through",
    color: colors.text.secondary,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
  },
  error: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    fontSize: 12,
    color: colors.danger.text,
  },
});
