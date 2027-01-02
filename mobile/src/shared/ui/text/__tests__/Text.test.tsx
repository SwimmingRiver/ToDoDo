import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { TextInput } from "../../textInput/TextInput";
import { Text } from "../Text";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));

const SRC = join(__dirname, "../../../..");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });

describe("Text", () => {
  beforeEach(() => {
    mockFontScale = 1;
  });

  it("글자 크기 설정이 바뀌면 글자 요소를 새로 만들고, 그대로면 유지한다", async () => {
    const onMount = jest.fn();
    const Probe = () => {
      useEffect(() => {
        onMount();
      }, []);
      return null;
    };
    const tree = () => (
      <Text>
        할 일<Probe />
      </Text>
    );
    const { rerender } = await render(tree());
    await rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(1);

    mockFontScale = 3.571;
    await rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(2);
  });

  it("글자 크기가 바뀌어도 옆 입력 칸에 쓰던 내용은 남는다", async () => {
    let refresh = () => {};
    const Form = () => {
      const [value, setValue] = useState("");
      const [, tick] = useState(0);
      refresh = () => tick((n) => n + 1);
      return (
        <View>
          <Text>제목</Text>
          <TextInput testID="title" value={value} onChangeText={setValue} />
        </View>
      );
    };
    await render(<Form />);
    await fireEvent.changeText(screen.getByTestId("title"), "쓰던 글");

    mockFontScale = 3.571;
    await act(async () => refresh());

    expect(screen.getByTestId("title").props.value).toBe("쓰던 글");
  });

  it("입력 칸은 새로 만들지 않고 네이티브 속성만 바꿔 높이를 다시 재게 한다", async () => {
    const ref = jest.fn<(instance: unknown) => void>();
    const tree = () => <TextInput testID="title" ref={ref} />;
    const { rerender } = await render(tree());
    const before = screen.getByTestId("title").props.nativeID;

    mockFontScale = 3.571;
    await rerender(tree());

    expect(screen.getByTestId("title").props.nativeID).not.toBe(before);
    // 다시 마운트되면 null로 한 번 불린 뒤 새 인스턴스로 또 불린다.
    expect(ref).toHaveBeenCalledTimes(1);
  });

  it("앱 화면은 react-native의 Text·TextInput을 직접 쓰지 않는다", () => {
    const offenders = sourceFiles(SRC)
      .filter((path) => !path.endsWith(join("text", "Text.tsx")) && !path.endsWith(join("textInput", "TextInput.tsx")))
      .filter((path) =>
        [...readFileSync(path, "utf8").matchAll(/import \{([^}]*)\} from "react-native";/g)].some(([, names]) =>
          names.split(",").some((name) => /^Text(Input)?( as |$)/.test(name.trim())),
        ),
      )
      .map((path) => relative(SRC, path));

    expect(offenders).toEqual([]);
  });
});
