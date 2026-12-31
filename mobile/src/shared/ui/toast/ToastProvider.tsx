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
  AccessibilityInfo,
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
import { NoticeBar } from "../noticeBar/NoticeBar";

const SHORT_DURATION_MS = 3000;
/** 설명까지 두 줄을 읽을 시간. 실패 안내는 모두 설명이 있어 여기에 해당한다. */
const LONG_DURATION_MS = 5000;
const FADE_MS = 200;
const SLIDE_DISTANCE = 12;

/** 하단 탭 바(@react-navigation/bottom-tabs의 기본 높이). Provider가 탭 바깥이라 훅으로 읽을 수 없다. */
const TAB_BAR_HEIGHT = 49;
/** 오늘·목록 화면 하단 버튼 줄(높이 48 + 아래 여백 16). 이 버튼들을 가리지 않는 높이에 띄운다. */
const FOOTER_HEIGHT = 64;

export interface ToastContextValue {
  /** 결과 안내를 잠깐 띄운다. 선택이 필요하거나 놓치면 안 되는 안내는 Alert.alert를 쓴다. */
  show: (title: string, description?: string) => void;
  /** 화면 하단에 다른 안내(오늘 화면의 "실행 취소" 등)가 있을 때 가리지 않게 토스트를 그 높이만큼 올린다. 사라지면 0. */
  setBottomOffset: (offset: number) => void;
}

const ToastContext = createContext<ToastContextValue>({ show: () => {}, setBottomOffset: () => {} });

export const useToast = (): ToastContextValue => useContext(ToastContext);

/** 접근성 설정 하나를 구독한다. */
const useAccessibilitySetting = (
  read: () => Promise<boolean>,
  event: "screenReaderChanged" | "reduceMotionChanged",
): boolean => {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    read()
      .then((value) => {
        if (active) setEnabled(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(event, setEnabled);
    return () => {
      active = false;
      subscription.remove();
    };
  }, [read, event]);
  return enabled;
};

const readScreenReader = () => AccessibilityInfo.isScreenReaderEnabled();
const readReduceMotion = () => AccessibilityInfo.isReduceMotionEnabled();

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
}

interface ToastProps {
  toast: ToastData;
  bottomOffset: number;
  reduceMotion: boolean;
  onHidden: (id: number) => void;
}

const Toast = ({ toast, bottomOffset, reduceMotion, onHidden }: ToastProps) => {
  const { id, title, description } = toast;
  const insets = useSafeAreaInsets();
  const keyboardOverlap = useKeyboardOverlap();
  const visibility = useRef(new Animated.Value(0)).current;

  const hide = useCallback(() => {
    Animated.timing(visibility, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() => onHidden(id));
  }, [visibility, onHidden, id]);

  useEffect(() => {
    Animated.timing(visibility, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
    const timer = setTimeout(hide, description ? LONG_DURATION_MS : SHORT_DURATION_MS);
    return () => clearTimeout(timer);
  }, [visibility, hide, description]);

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
      <Pressable onPress={hide} accessibilityRole="alert">
        <NoticeBar message={title} description={description} />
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
  const screenReaderEnabled = useAccessibilitySetting(readScreenReader, "screenReaderChanged");
  const reduceMotion = useAccessibilitySetting(readReduceMotion, "reduceMotionChanged");

  const show = useCallback((title: string, description?: string) => {
    nextId.current += 1;
    setToast({ id: nextId.current, title, description });
  }, []);
  const handleHidden = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);
  const value = useMemo(() => ({ show, setBottomOffset }), [show]);

  const renderToast = () => {
    if (!toast) return null;
    const content = (
      <Toast
        key={toast.id}
        toast={toast}
        bottomOffset={bottomOffset}
        reduceMotion={reduceMotion}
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
