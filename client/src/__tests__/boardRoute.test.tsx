import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import type { User } from "firebase/auth";
import { AuthContext } from "@/features/auth/context/authContext";

vi.mock("@/shared/lib/firebase", () => ({ auth: {}, googleProvider: {} }));
vi.mock("@/shared/lib/firestore", () => ({ db: {} }));
vi.mock("@sentry/react", () => ({ captureException: vi.fn() }));

// 셸·보드의 부수 효과(Firestore 구독 등)는 걷어내고 라우트 배선만 본다.
vi.mock("@/App", () => ({ default: () => <Outlet /> }));
vi.mock("@/features/kanban/pages/kanbanPage", () => ({ default: () => <p>보드 화면</p> }));

import { routes } from "@/router";

const signedIn = { uid: "u1", email: "a@b.com", displayName: "사용자" } as User;

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthContext.Provider value={{ user: signedIn, loading: false, logout: vi.fn(), refreshUser: vi.fn() }}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  );
  return router;
};

describe("보드 라우트", () => {
  it("/board는 보드 화면을 그린다", async () => {
    renderAt("/board");
    expect(await screen.findByText("보드 화면")).toBeInTheDocument();
  });

  it("옛 주소 /kanban은 검색어·필터를 유지한 채 /board로 보낸다", async () => {
    const router = renderAt("/kanban?q=abc&p=high");
    await waitFor(() => expect(router.state.location.pathname).toBe("/board"));
    expect(router.state.location.search).toBe("?q=abc&p=high");
    expect(await screen.findByText("보드 화면")).toBeInTheDocument();
  });
});
