import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CheckCircle2, ChevronDown, ChevronRight } from "lucide-react-native";
import { toDateKeyFromISO, type CompletedCard, type Todo } from "@tododo/core";
import { colors } from "../../../theme/colors";
import { statusColors } from "../../../theme/statusColors";
import { radius, spacing } from "../../../theme/spacing";

interface CompletedProjectCardProps {
  card: CompletedCard<Todo>;
  /** 검색·필터 중인지. 켜져 있으면 걸리지 않은 하위를 흐리게 보여준다. */
  isFiltering?: boolean;
  /** 루트는 안 걸리고 하위만 걸려서 처음부터 펼쳐 둘지 */
  autoExpand?: boolean;
}

/** UTC ISO → 로컬 달력 기준 "MM-DD" (split("T") 금지 — 로컬 게터로 날짜를 뽑는다) */
const toMonthDay = (iso: string) => toDateKeyFromISO(iso).slice(5);

/**
 * `완료` 탭의 읽기 전용 카드(웹 completedProjectCard.tsx 대응). 수정·삭제·하위 추가·상태
 * 변경 UI가 없고, 눌러도 상세로 가지 않고 펼치기만 한다 — 보관분은 목록 쿼리에 없어 상세가
 * 따로 읽어야 하고, 상세는 수정 화면이라 이번 범위에서 뺐다(설계 5.3).
 */
export const CompletedProjectCard = ({
  card,
  isFiltering = false,
  autoExpand = false,
}: CompletedProjectCardProps) => {
  // 사용자가 직접 펼침/접음을 정하면 그 값을 쓰되, 자동 펼침 여부가 바뀌면(필터 변경)
  // 그때의 결정은 버리고 다시 자동 규칙을 따른다.
  const [override, setOverride] = useState<{ auto: boolean; expanded: boolean } | null>(null);
  const isExpanded =
    override !== null && override.auto === autoExpand ? override.expanded : autoExpand;

  const { root } = card;
  const subtitle =
    card.kind === "series"
      ? `${card.count}회 완료`
      : card.children.length > 0
        ? `하위 ${card.children.length}개`
        : null;
  const doneLabel = `${toMonthDay(card.completedAt)} 완료`;
  const description = root.description?.trim();

  return (
    <View testID={`completed-card-${card.key}`} style={styles.card}>
      <Pressable
        testID={`completed-card-toggle-${card.key}`}
        onPress={() => setOverride({ auto: autoExpand, expanded: !isExpanded })}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        accessibilityLabel={`${root.title}, ${subtitle ? `${subtitle}, ` : ""}${doneLabel}`}
        style={({ pressed }) => [styles.header, pressed && styles.headerPressed]}
      >
        <CheckCircle2 size={18} color={statusColors.done.main} />
        <View style={styles.titleGroup}>
          <Text style={styles.title} numberOfLines={1}>
            {root.title}
          </Text>
          {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        <Text style={styles.doneDate}>{doneLabel}</Text>
        {isExpanded ? (
          <ChevronDown size={15} color={colors.text.secondary} />
        ) : (
          <ChevronRight size={15} color={colors.text.secondary} />
        )}
      </Pressable>
      {isExpanded && (
        <View style={styles.expandedArea}>
          {description ? <Text style={styles.description}>{description}</Text> : null}
          {card.kind === "project" &&
            card.children.map((child) => {
              const dimmed = isFiltering && !card.matchedChildIds.has(child.id);
              return (
                <View
                  key={child.id}
                  testID={`completed-child-${child.id}`}
                  style={[styles.childRow, dimmed && styles.dimmed]}
                >
                  <View
                    style={[styles.childDot, { backgroundColor: statusColors[child.status].main }]}
                  />
                  <Text style={styles.childTitle} numberOfLines={2}>
                    {child.title}
                  </Text>
                </View>
              );
            })}
          {!description && (card.kind === "series" || card.children.length === 0) && (
            <Text style={styles.emptyMessage}>
              {card.kind === "series" ? "설명이 없습니다" : "하위 항목이 없습니다"}
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border.tertiary,
    overflow: "hidden",
    backgroundColor: colors.background.primary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  headerPressed: {
    backgroundColor: colors.background.secondary,
  },
  titleGroup: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.text.primary,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 11,
    color: colors.text.tertiary,
  },
  doneDate: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  expandedArea: {
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border.tertiary,
    backgroundColor: colors.background.secondary,
  },
  description: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text.secondary,
  },
  childRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.background.primary,
  },
  dimmed: {
    opacity: 0.45,
  },
  childDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  childTitle: {
    flex: 1,
    fontSize: 13,
    color: colors.text.primary,
  },
  emptyMessage: {
    paddingVertical: spacing.sm,
    fontSize: 12,
    color: colors.text.tertiary,
    textAlign: "center",
  },
});
