import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Animated,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { colors } from "../../../theme/colors";
import { MIN_TOUCH_TARGET, radius, spacing } from "../../../theme/spacing";
import { useReduceMotionEnabled } from "../../lib/accessibilitySettings";
import { Text } from "../text/Text";

const FADE_MS = 200;
/** 이보다 글자를 크게 쓰면 나란히 놓은 버튼의 글자가 잘려 세로로 놓는다. */
const STACK_FONT_SCALE = 1.35;

export interface ConfirmButton {
  text: string;
  /** cancel: 테두리, destructive: 빨강(되돌릴 수 없는 일), 없으면 초록. */
  style?: "cancel" | "destructive";
  /** 창을 닫은 뒤 실행한다. */
  onPress?: () => unknown;
}

export interface ConfirmContextValue {
  /**
   * 선택이 필요하거나 놓치면 안 되는 안내를 띄운다. 인자는 Alert.alert와 같고, 버튼을 생략하면 "확인" 하나다.
   * 놓쳐도 되는 결과 안내는 토스트를 쓴다. Alert.alert는 앱 디자인과 달라 쓰지 않는다.
   */
  show: (title: string, message?: string, buttons?: ConfirmButton[]) => void;
  /** 떠 있거나 기다리는 선택 창을 모두 "취소"로 닫는다. "확인"만 있는 안내는 읽을 수 있게 둔다. */
  cancelChoices: () => void;
}

const ConfirmContext = createContext<ConfirmContextValue>({
  // 조용히 넘어가면 삭제 버튼이 아무 반응 없는 것처럼 보인다.
  show: () => {
    throw new Error("ConfirmProvider가 없습니다");
  },
  cancelChoices: () => {},
});

const isCancel = (button: ConfirmButton) => button.style === "cancel";
const isNotice = (data: ConfirmData) => data.buttons.length === 1;

const OK_BUTTONS: ConfirmButton[] = [{ text: "확인" }];

export const useConfirm = (): ConfirmContextValue => useContext(ConfirmContext);

interface ConfirmData {
  id: number;
  title: string;
  message?: string;
  buttons: ConfirmButton[];
}

interface ConfirmDialogProps {
  data: ConfirmData;
  onClose: (id: number) => void;
}

const ConfirmDialog = ({ data, onClose }: ConfirmDialogProps) => {
  const { id, title, message, buttons } = data;
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotionEnabled();
  const visibility = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(visibility, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
  }, [visibility]);

  // 닫히는 렌더 전에 한 번 더 눌려도 한 번만 실행한다.
  const done = useRef(false);
  const choose = (button?: ConfirmButton) => {
    if (done.current) return;
    done.current = true;
    onClose(id);
    button?.onPress?.();
  };

  // 버튼이 하나면 고를 것이 없으니 그 버튼으로 닫는다.
  const dismissButton = buttons.find(isCancel) ?? (buttons.length === 1 ? buttons[0] : undefined);
  const dismiss = () => {
    // 취소 없이 여러 개면 반드시 골라야 한다.
    if (dismissButton) choose(dismissButton);
  };

  const stacked = buttons.length > 2 || fontScale > STACK_FONT_SCALE;
  const ordered = stacked ? [...buttons.filter((b) => !isCancel(b)), ...buttons.filter(isCancel)] : buttons;

  const dialog = (
    <Animated.View
      testID="confirm-overlay"
      style={[
        styles.overlay,
        { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg, opacity: visibility },
      ]}
    >
      <Animated.View
        testID="confirm-dialog"
        accessibilityViewIsModal
        onAccessibilityEscape={dismiss}
        style={[
          styles.card,
          !reduceMotion && {
            transform: [{ scale: visibility.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) }],
          },
        ]}
      >
        {/* 글이 길면 글만 스크롤하고 버튼은 늘 보이게 한다. */}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body} alwaysBounceVertical={false}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </ScrollView>
        <View style={[styles.buttons, !stacked && styles.buttonsRow]}>
          {ordered.map((button) => (
            <Pressable
              key={button.text}
              onPress={() => choose(button)}
              accessibilityRole="button"
              accessibilityLabel={button.text}
              style={({ pressed }) => [
                styles.button,
                !stacked && styles.buttonInRow,
                button.style === "cancel"
                  ? styles.cancel
                  : button.style === "destructive"
                    ? styles.destructive
                    : styles.primary,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.buttonLabel, button.style === "cancel" && styles.cancelLabel]}>{button.text}</Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );

  if (Platform.OS !== "ios") {
    return (
      <Modal testID="confirm-modal" transparent statusBarTranslucent visible onRequestClose={dismiss}>
        {dialog}
      </Modal>
    );
  }
  // iOS의 RN Modal은 다른 Modal이 닫히는 중이면 뜨지 않을 수 있다. 토스트처럼 창 맨 위에 직접 붙여
  // 할 일 추가 시트나 열린 Modal 위에도 확실히 띄운다.
  return <FullWindowOverlay>{dialog}</FullWindowOverlay>;
};

interface ConfirmProviderProps {
  /** 로그인한 사용자. 로그아웃하거나 계정이 바뀌면 이전 계정의 선택 창을 닫는다. */
  uid?: string | null;
  children: ReactNode;
}

/**
 * 공용 확인 창(웹 ConfirmModal 대응). 화면을 닫은 뒤에도 뜰 수 있도록 화면들 바깥에 한 번만 둔다.
 * 로그인 화면이 사라지며 뜨는 안내도 있어 로그인 여부와 무관하게 늘 마운트해 둔다.
 * 한 번에 하나만 보이고, 떠 있는 동안 부른 다른 창은 차례를 기다린다.
 */
export const ConfirmProvider = ({ uid = null, children }: ConfirmProviderProps) => {
  const [queue, setQueue] = useState<ConfirmData[]>([]);
  const nextId = useRef(0);

  const show = useCallback((title: string, message?: string, buttons: ConfirmButton[] = OK_BUTTONS) => {
    // iOS 키보드는 앱 위의 별도 창이라 확인 창을 가릴 수 있다.
    Keyboard.dismiss();
    nextId.current += 1;
    const data = { id: nextId.current, title, message, buttons };
    // 버튼을 연달아 누르면 같은 창이 두 번 불린다. 하나만 남긴다.
    setQueue((current) =>
      current.some((item) => item.title === title && item.message === message) ? current : [...current, data],
    );
  }, []);
  const handleClose = useCallback((id: number) => setQueue((current) => current.filter((item) => item.id !== id)), []);

  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  const cancelChoices = useCallback(() => {
    const choices = queueRef.current.filter((item) => !isNotice(item));
    if (choices.length === 0) return;
    setQueue((current) => current.filter((item) => !choices.includes(item)));
    choices.forEach((item) => item.buttons.find(isCancel)?.onPress?.());
  }, []);
  const value = useMemo(() => ({ show, cancelChoices }), [show, cancelChoices]);

  // 삭제 같은 선택 창이 다음 계정 화면에 남으면 안 된다. "확인"만 있는 안내(예: 탈퇴 결과)는 읽을 수 있게 둔다.
  const previousUid = useRef(uid);
  useEffect(() => {
    const previous = previousUid.current;
    previousUid.current = uid;
    if (previous === null || previous === uid) return;
    setQueue((current) => current.filter(isNotice));
  }, [uid]);

  const data = queue[0];
  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {data ? <ConfirmDialog key={data.id} data={data} onClose={handleClose} /> : null}
    </ConfirmContext.Provider>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    maxHeight: "100%",
    backgroundColor: colors.background.primary,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.xl,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: spacing.sm },
  title: { fontSize: 18, fontWeight: "600", color: colors.text.primary },
  message: { fontSize: 14, lineHeight: 21, color: colors.text.secondary },
  buttons: { gap: spacing.sm },
  buttonsRow: { flexDirection: "row", gap: spacing.md },
  button: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  buttonInRow: { flex: 1 },
  primary: { backgroundColor: colors.brand.strong },
  destructive: { backgroundColor: colors.danger.text },
  cancel: {
    backgroundColor: colors.background.primary,
    borderWidth: 1,
    borderColor: colors.border.secondary,
  },
  pressed: { opacity: 0.8 },
  buttonLabel: { fontSize: 14, fontWeight: "600", color: colors.background.primary, textAlign: "center" },
  cancelLabel: { fontWeight: "500", color: colors.text.secondary },
});
