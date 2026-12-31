import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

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

export const useScreenReaderEnabled = (): boolean => useAccessibilitySetting(readScreenReader, "screenReaderChanged");
export const useReduceMotionEnabled = (): boolean => useAccessibilitySetting(readReduceMotion, "reduceMotionChanged");
