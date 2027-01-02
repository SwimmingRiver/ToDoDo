import { describe, it, expect } from "@jest/globals";
import { contrast, lightTokens } from "@tododo/core/dist/theme/index.js";
import { colors } from "../colors";
import { statusColors } from "../statusColors";
import { urgencyColors } from "../urgencyColors";

describe("앱 색상", () => {
  it("공용 색상표(core)의 라이트 값과 같다", () => {
    expect(lightTokens).toMatchObject(colors);
    expect(lightTokens.status).toEqual(statusColors);
    expect(lightTokens.urgency).toMatchObject(urgencyColors);
  });

  it("흐린 글자와 빨간 글자는 놓이는 배경 위에서 4.5:1 이상이다", () => {
    for (const background of [colors.background.primary, colors.background.secondary]) {
      expect(contrast(colors.text.tertiary, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.danger.text, background)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(colors.danger.text, colors.danger.background)).toBeGreaterThanOrEqual(4.5);
  });
});
