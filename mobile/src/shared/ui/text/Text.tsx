import { Text as NativeText, useWindowDimensions, type TextProps } from "react-native";

/**
 * 앱의 모든 글자는 react-native의 Text 대신 이 컴포넌트로 그린다.
 *
 * 앱을 켜 둔 채 iOS 글자 크기를 바꾸면, 다시 렌더되지 않은 Text는 글자만 커지고 칸은 옛 크기로 남아
 * 잘려 보인다(RN 0.86.3). 크기가 바뀔 때 key로 글자 요소만 새로 만들어 칸을 다시 재게 한다.
 * 화면이 아니라 글자만 새로 만들므로 입력하던 내용·스크롤 위치·열린 창은 그대로다.
 */
export const Text = (props: TextProps) => {
  const { fontScale } = useWindowDimensions();
  return <NativeText key={fontScale} {...props} />;
};
