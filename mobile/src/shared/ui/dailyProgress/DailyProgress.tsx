import { StyleSheet, View } from "react-native";
import { ProgressBar } from "../progressBar/ProgressBar";
import { colors } from "../../../theme/colors";
import { spacing } from "../../../theme/spacing";
import { Text } from "../text/Text";

interface DailyProgressProps {
  dateLabel: string;
  doneCount: number;
  totalCount: number;
}

export const DailyProgress = ({ dateLabel, doneCount, totalCount }: DailyProgressProps) => {
  const progress = totalCount === 0 ? 0 : (doneCount / totalCount) * 100;

  return (
    <View style={styles.container}>
      <View style={styles.header} testID="daily-progress-header">
        <Text style={styles.dateLabel}>{dateLabel}</Text>
        <Text style={styles.completionLabel}>{`${doneCount} / ${totalCount} 완료`}</Text>
      </View>
      <ProgressBar progress={progress} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    backgroundColor: colors.background.primary,
  },
  // 큰 글자에서 날짜와 완료 수가 한 줄에 안 들어가면 겹치거나 화면 밖으로 잘렸다.
  // 줄바꿈을 허용해서 완료 수가 다음 줄로 내려가게 한다(기본 크기에서는 지금처럼 양 끝 정렬).
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: spacing.sm,
  },
  dateLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text.primary,
  },
  completionLabel: {
    fontSize: 13,
    color: colors.text.secondary,
  },
});
