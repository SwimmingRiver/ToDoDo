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
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  type KeyboardEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { useReduceMotionEnabled, useScreenReaderEnabled } from "../../lib/accessibilitySettings";
import { NoticeBar } from "../noticeBar/NoticeBar";

const SHORT_DURATION_MS = 3000;
/** 설명까지 두 줄을 읽을 시간. 실패 안내는 모두 설명이 있어 여기에 해당한다. */
const LONG_DURATION_MS = 5000;
/** 버튼을 누를 수 있는 시간(웹 실행 취소·오늘 화면의 "오늘로 옮기기" 안내와 같은 6초). */
const ACTION_DURATION_MS = 6000;
/** VoiceOver·TalkBack은 안내를 다 듣고 버튼까지 옮겨 가야 해서 더 오래 둔다. */
const ACTION_SCREEN_READER_DURATION_MS = 20000;
const FADE_MS = 200;
const SLIDE_DISTANCE = 12;

/** 하단 탭 바(@react-navigation/bottom-tabs의 기본 높이). Provider가 탭 바깥이라 훅으로 읽을 수 없다. */
const TAB_BAR_HEIGHT = 49;
/** 오늘·목록 화면 하단 버튼 줄(높이 48 + 아래 여백 16). 이 버튼들을 가리지 않는 높이에 띄운다. */
const FOOTER_HEIGHT = 64;

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastContextValue {
  /**
   * 결과 안내를 잠깐 띄운다. 선택이 필요하면 useConfirm, 놓치면 안 되는 안내는 Alert.alert를 쓴다.
   * action은 "실행 취소"처럼 안 눌러도 되는 버튼에만 쓴다.
   */
  show: (title: string, description?: string, action?: ToastAction) => void;
  /** 떠 있는 안내를 닫는다. 같은 자리에 선택 창이 열려 항목을 가릴 때 쓴다. */
  hide: () => void;
  /** 화면 하단에 다른 안내(오늘 화면의 "실행 취소" 등)가 있을 때 가리지 않게 토스트를 그 높이만큼 올린다. 사라지면 0. */
  setBottomOffset: (offset: number) => void;
}

const ToastContext = createContext<ToastContextValue>({ show: () => {}, hide: () => {}, setBottomOffset: () => {} });

export const useToast = (): ToastContextValue => useContext(ToastContext);

/** 키보드가 화면 아래에서 가리는 높이. Android는 창 크기가 줄어들므로 0이다. */
const useKeyboardOverlap = (): number => {
  const [overlap, setOverlap] = useState(() => (Platform.OS === "ios" ? (Keyboard.metrics()?.height ?? 0) : 0));
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const onChange = (event: KeyboardEvent) =>
      setOverlap(Math.max(0, Dimensions.get("window").height - event.endCoordinates.screenY));
    const subscriptions = [
      Keyboard.addListener("keyboardWillChangeFrame", onChange),
      Keyboard.addListener("keyboardWillHide", () => setOverlap(0)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return overlap;
};

interface ToastData {
  id: number;
  title: string;
  description?: string;
  action?: ToastAction;
}

interface ToastProps {
  toast: ToastData;
  bottomOffset: number;
  reduceMotion: boolean;
  screenReaderEnabled: boolean;
  onHidden: (id: number) => void;
}

const Toast = ({ toast, bottomOffset, reduceMotion, screenReaderEnabled, onHidden }: ToastProps) => {
  const { id, title, description, action } = toast;
  const duration = action
    ? screenReaderEnabled
      ? ACTION_SCREEN_READER_DURATION_MS
      : ACTION_DURATION_MS
    : description
      ? LONG_DURATION_MS
      : SHORT_DURATION_MS;
  const insets = useSafeAreaInsets();
  const keyboardOverlap = useKeyboardOverlap();
  const visibility = useRef(new Animated.Value(0)).current;

  const hide = useCallback(() => {
    Animated.timing(visibility, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() => onHidden(id));
  }, [visibility, onHidden, id]);

  useEffect(() => {
    Animated.timing(visibility, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
    const timer = setTimeout(hide, duration);
    return () => clearTimeout(timer);
  }, [visibility, hide, duration]);

  // 사라지는 동안(FADE_MS) 버튼이 한 번 더 눌려도 한 번만 실행한다.
  const actionDone = useRef(false);
  const handleAction = () => {
    if (actionDone.current) return;
    actionDone.current = true;
    hide();
    action?.onPress();
  };

  return (
    <Animated.View
      testID="toast"
      style={[
        styles.toast,
        {
          bottom: Math.max(insets.bottom + TAB_BAR_HEIGHT + FOOTER_HEIGHT + bottomOffset, keyboardOverlap),
          opacity: visibility,
        },
        !reduceMotion && {
          transform: [
            { translateY: visibility.interpolate({ inputRange: [0, 1], outputRange: [SLIDE_DISTANCE, 0] }) },
          ],
        },
      ]}
    >
      {/* 버튼이 있으면 바깥을 접근성 요소로 묶지 않는다 — 묶으면 VoiceOver가 안쪽 버튼에 닿지 못한다. */}
      <Pressable onPress={hide} accessible={!action} accessibilityRole={action ? undefined : "alert"}>
        <NoticeBar message={title} description={description} actionLabel={action?.label} onAction={handleAction} />
      </Pressable>
    </Animated.View>
  );
};

/**
 * 결과 안내용 토스트. 화면을 닫은 뒤에도 남도록 화면들 바깥에 한 번만 둔다.
 * 한 번에 하나만 보이고, 새 토스트가 이전 것을 대체한다.
 */
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toast, setToast] = useState<ToastData | null>(null);
  const [bottomOffset, setBottomOffset] = useState(0);
  const nextId = useRef(0);
  const screenReaderEnabled = useScreenReaderEnabled();
  const reduceMotion = useReduceMotionEnabled();

  const show = useCallback((title: string, description?: string, action?: ToastAction) => {
    nextId.current += 1;
    setToast({ id: nextId.current, title, description, action });
  }, []);
  const hide = useCallback(() => setToast(null), []);
  const handleHidden = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);
  const value = useMemo(() => ({ show, hide, setBottomOffset }), [show, hide]);

  const renderToast = () => {
    if (!toast) return null;
    const content = (
      <Toast
        key={toast.id}
        toast={toast}
        bottomOffset={bottomOffset}
        reduceMotion={reduceMotion}
        screenReaderEnabled={screenReaderEnabled}
        onHidden={handleHidden}
      />
    );
    // RN Modal은 별도 창 계층이라 일반 뷰는 그 뒤에 가려진다. iOS에서는 창 맨 위에 직접 붙인다.
    // 단, 붙는 순간 VoiceOver 초점을 가져가므로 VoiceOver 사용 중에는 일반 뷰로 둔다(내용은 NoticeBar가 읽어 준다).
    if (Platform.OS !== "ios" || screenReaderEnabled) return content;
    return (
      // key: 새 토스트마다 다시 붙여, 그 사이 열린 Modal보다도 위에 오게 한다.
      <FullWindowOverlay key={toast.id} unstable_accessibilityContainerViewIsModal={false}>
        {content}
      </FullWindowOverlay>
    );
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      {renderToast()}
    </ToastContext.Provider>
  );
};

const styles = StyleSheet.create({
  toast: { position: "absolute", left: 0, right: 0 },
});
