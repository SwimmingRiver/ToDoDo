import { afterEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import LogoMark from "../logoMark";

const visibleVariant = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("img"))
    .filter((img) => getComputedStyle(img).display !== "none")
    .map((img) => img.dataset.variant);

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
});

describe("LogoMark", () => {
  it("라이트 모드에서는 기본 로고만 보인다", () => {
    const { container } = render(<LogoMark />);
    expect(visibleVariant(container)).toEqual(["light"]);
  });

  it("다크 모드(data-theme=dark)에서는 초록 타일 로고만 보인다", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    const { container } = render(<LogoMark />);
    expect(visibleVariant(container)).toEqual(["dark"]);
  });

  it("장식 이미지라 접근성 트리에 노출되지 않는다", () => {
    const { container } = render(<LogoMark />);
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(2);
    imgs.forEach((img) => expect(img).toHaveAttribute("alt", ""));
  });
});
