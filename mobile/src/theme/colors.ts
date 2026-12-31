import { lightTokens } from "@tododo/core/dist/theme/index.js";

const { brand, danger, background, text, border } = lightTokens;

/**
 * 웹과 함께 쓰는 core 색상표의 라이트 값. 값과 쓰임(대비 근거)은 packages/core/src/theme/light.ts에 있다.
 * 루트 "@tododo/core"는 firebase를 끌어오므로 theme 하위 경로로 가져온다. 다크 값은 앱 다크 모드 작업에서 쓴다.
 */
export const colors = { brand, danger, background, text, border };
