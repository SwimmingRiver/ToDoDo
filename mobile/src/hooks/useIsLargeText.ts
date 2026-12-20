import { useWindowDimensions } from "react-native";

/**
 * 이 배율부터 "큰 글자"로 보고 한 줄 배치를 여러 줄로 바꾼다.
 * iOS fontScale은 기본(Large) 1.0, xLarge 1.12, xxLarge 1.24, xxxLarge 1.35, 접근성 크기 1.65 이상이다.
 * 일반 크기 중 가장 큰 xxxLarge부터 오늘 화면의 한 줄 배치가 잘리기 시작한다.
 */
export const LARGE_TEXT_FONT_SCALE = 1.35;

/** 사용자의 글자 크기 설정(Dynamic Type)이 한 줄 배치를 깨뜨릴 만큼 큰지. 설정을 바꾸면 다시 렌더된다. */
export const useIsLargeText = (): boolean => {
  const { fontScale } = useWindowDimensions();
  return fontScale >= LARGE_TEXT_FONT_SCALE;
};
