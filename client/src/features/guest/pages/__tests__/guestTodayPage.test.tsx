import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GuestTodayPage from "../guestTodayPage";

// 체험은 실제 데이터 경로와 섞이면 안 된다. Firestore 모듈을 불러오는 순간 실패시킨다.
vi.mock("@/shared/lib/firestore", () => {
  throw new Error("게스트 체험에서 Firestore를 불러오면 안 된다");
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <GuestTodayPage />
    </MemoryRouter>,
  );

// 구간 제목(h2 등)의 가장 가까운 구간 상자 안에서 체크박스 이름을 모은다.
const titlesIn = (heading: string) => {
  const title = screen.queryByRole("heading", { name: heading });
  if (!title) return [];
  let box: HTMLElement = title;
  while (within(box).queryAllByRole("checkbox").length === 0) {
    box = box.parentElement as HTMLElement;
  }
  return within(box)
    .getAllByRole("checkbox")
    .map((el) => el.getAttribute("aria-label")?.replace(" 완료 처리", ""));
};

describe("GuestTodayPage 체험 화면", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 31, 21, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("지난 날짜의 예시 할 일을 놓친 일로 보여준다", () => {
    renderPage();
    expect(titlesIn("놓친 일")).toEqual(["30분 걷기", "읽던 책 마저 읽기"]);
    expect(screen.getByText("어제")).toBeInTheDocument();
    expect(screen.getByText("3일 전")).toBeInTheDocument();
  });

  it("놓친 일은 옮기기 전까지 진행률에 넣지 않는다", () => {
    renderPage();
    expect(screen.getByText("1 / 3 완료")).toBeInTheDocument();
  });

  it("행의 오늘로 옮기기를 누르면 그 할 일만 남은 일로 간다", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "30분 걷기 오늘로 옮기기" }));

    expect(titlesIn("놓친 일")).toEqual(["읽던 책 마저 읽기"]);
    expect(titlesIn("남은 일")).toContain("30분 걷기");
    expect(screen.getByText("1 / 4 완료")).toBeInTheDocument();
  });

  it("모두 오늘로 옮기기를 누르면 놓친 일 구간이 사라진다", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "모두 오늘로 옮기기" }));

    expect(screen.queryByRole("heading", { name: "놓친 일" })).not.toBeInTheDocument();
    expect(titlesIn("남은 일")).toEqual(
      expect.arrayContaining(["30분 걷기", "읽던 책 마저 읽기"]),
    );
  });

  it("놓친 일을 옮기지 않고 바로 완료할 수 있다", () => {
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: "30분 걷기 완료 처리" }));

    expect(titlesIn("완료")).toContain("30분 걷기");
    expect(screen.getByText("2 / 4 완료")).toBeInTheDocument();
  });
});
