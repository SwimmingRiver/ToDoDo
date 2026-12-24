import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Modal from "../modal";

describe("Modal", () => {
  it("제출 버튼은 기본으로 '저장'이다(고치기)", () => {
    render(
      <Modal title="할 일 추가" isOpen setIsOpen={() => {}}>
        <div />
      </Modal>,
    );
    expect(screen.getByRole("button", { name: "저장" })).toBeInTheDocument();
  });

  it("만들기 모달은 '추가'로 쓴다(앱과 같은 용어)", () => {
    render(
      <Modal title="할 일 추가" isOpen setIsOpen={() => {}} submitLabel="추가">
        <div />
      </Modal>,
    );
    expect(screen.getByRole("button", { name: "추가" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "저장" })).toBeNull();
  });

  it("제목이 창 이름이 된다", () => {
    render(
      <Modal title="할 일 추가" isOpen setIsOpen={() => {}}>
        <div />
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "할 일 추가" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "할 일 추가" })).toBeInTheDocument();
  });
});
