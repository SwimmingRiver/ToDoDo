import type { ComponentRef, Ref } from "react";
import { TextInput as NativeTextInput, useWindowDimensions, type TextInputProps } from "react-native";

type Props = Omit<TextInputProps, "nativeID"> & { ref?: Ref<ComponentRef<typeof NativeTextInput>> };

/**
 * 앱의 입력 칸은 react-native의 TextInput 대신 이 컴포넌트로 그린다.
 *
 * shared/ui/text/Text와 같은 이유로, 앱을 켜 둔 채 글자 크기를 바꾸면 옛 높이가 남아 아래 요소와 겹친다.
 * 입력 칸은 새로 만들면 키보드가 닫히므로 key를 쓰지 않는다. 네이티브 속성이 하나라도 바뀌면 높이를
 * 다시 재므로, 화면에 영향이 없는 nativeID에 글자 배율을 적는다.
 */
export const TextInput = (props: Props) => {
  const { fontScale } = useWindowDimensions();
  return <NativeTextInput {...props} nativeID={`font-scale-${fontScale}`} />;
};
