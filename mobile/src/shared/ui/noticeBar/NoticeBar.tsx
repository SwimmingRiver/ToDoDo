import { useEffect } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../../../theme/colors";

interface NoticeBarProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** 화면 아래에 잠깐 보이는 안내. 버튼을 가리지 않도록 겹치지 않고 자리를 차지한다. */
export const NoticeBar = ({ message, actionLabel, onAction }: NoticeBarProps) => {
  // iOS에는 live region이 없어 VoiceOver에 직접 알린다.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  return (
    <View style={styles.bar}>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction && (
        <Pressable onPress={onAction} accessibilityRole="button" style={styles.action}>
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 16,
    paddingRight: 4,
    borderRadius: 10,
    backgroundColor: colors.text.primary,
  },
  message: { flex: 1, paddingVertical: 8, fontSize: 14, color: colors.background.primary },
  action: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  actionText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.background.primary,
    textDecorationLine: "underline",
  },
});
