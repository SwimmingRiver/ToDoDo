import { useEffect, useState } from "react";
import { Dimensions, Keyboard, type KeyboardEvent, LayoutAnimation, Platform } from "react-native";

/**
 * iOS pageSheet 모달 안에서 키보드가 화면 아래에서 차지하는 높이를 돌려준다.
 * 시트 바닥이 화면 바닥이므로, 시트 최상위 컨테이너의 paddingBottom을
 * max(하단 안전영역, 이 값)으로 주면 내용의 아래 끝이 키보드 상단에 맞는다.
 *
 * 모달 안 뷰의 위치를 재지 않는 이유: KeyboardAvoidingView(onLayout)와 measureInWindow 모두
 * Fabric shadow tree 좌표를 쓰는데, Modal의 shadow 상태에는 시트 크기만 있고 화면상 위치
 * (상태바 아래로 내려온 시트 상단 오프셋 ~60pt)가 없다. 그래서 둘 다 그만큼 겹침을 적게 계산해
 * 하단 보내기 버튼이 키보드에 가려졌다(1.0.1 (5)·(6) 실기기 확인).
 *
 * 대신 iPhone pageSheet의 바닥이 화면 바닥과 같다는 점을 쓴다. 시트 위치와 무관하다.
 * iPhone 전용 앱이라 이 가정이 성립한다(iPad 호환 모드도 iPhone 레이아웃).
 * Android는 adjustResize가 처리하므로 0이다.
 */
export const useSheetKeyboardInset = (): number => {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== "ios") return;

    const animate = ({ duration, easing }: KeyboardEvent) => {
      if (!duration) return;
      // RCTLayoutAnimation의 최소 duration이 10이라 KAV와 같은 값으로 맞춘다.
      const ms = Math.max(duration, 10);
      LayoutAnimation.configureNext({
        duration: ms,
        update: { duration: ms, type: LayoutAnimation.Types[easing] ?? LayoutAnimation.Types.keyboard },
      });
    };

    const onChange = (event: KeyboardEvent) => {
      animate(event);
      // height가 아니라 화면 아래 남는 높이를 쓴다: 프레임 변경으로 키보드가 화면 밖으로 내려가도 height는 그대로다.
      setKeyboardHeight(Math.max(0, Dimensions.get("window").height - event.endCoordinates.screenY));
    };
    const onHide = (event: KeyboardEvent) => {
      animate(event);
      setKeyboardHeight(0);
    };

    const subs = [
      Keyboard.addListener("keyboardWillChangeFrame", onChange),
      Keyboard.addListener("keyboardWillHide", onHide),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);

  return keyboardHeight;
};
