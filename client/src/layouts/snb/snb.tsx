import {
  Sun,
  ListTodo,
  CalendarDays,
  BarChart3,
  MessageSquare,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useNavItemActive } from "@/layouts/navActive";
import styled from "styled-components";
import { media } from "@/styles/breakpoints";
import { colors } from "@/styles/colors";

const NAV_ITEMS = [
  { path: "/today", icon: <Sun size={16} />, label: "오늘" },
  { path: "/todo", icon: <ListTodo size={16} />, label: "목록" },
  { path: "/calendar", icon: <CalendarDays size={16} />, label: "캘린더" },
  { path: "/insights", icon: <BarChart3 size={16} />, label: "인사이트" },
];

// 펼침/접기 토글은 헤더(로고 왼쪽)에 있다. 이 컴포넌트는 열림 상태만 받아 그린다.
const SNB = ({
  isopen,
  onFeedbackClick,
}: {
  isopen: boolean;
  onFeedbackClick: () => void;
}) => {
  const isNavActive = useNavItemActive();
  return (
    <SNBContainer id="app-sidebar" $isopen={isopen}>
      <NavGroup>
        {NAV_ITEMS.map(({ path, icon, label }) => {
          const isActive = isNavActive(path);
          return (
            <SidebarNavLink
              key={path}
              to={path}
              $isopen={isopen}
              className={isActive ? "active" : undefined}
              aria-current={isActive ? "page" : undefined}
            >
              <IconWrapper
                $isopen={isopen}
                $active={isActive}
                aria-label={!isopen ? label : undefined}
              >
                {icon}
              </IconWrapper>
              {isopen && <span>{label}</span>}
            </SidebarNavLink>
          );
        })}
      </NavGroup>
      <FeedbackTrigger
        type="button"
        $isopen={isopen}
        onClick={onFeedbackClick}
        aria-label={!isopen ? "의견 보내기" : undefined}
      >
        <IconWrapper $isopen={isopen} $active={false}>
          <MessageSquare size={16} />
        </IconWrapper>
        {isopen && <span>의견 보내기</span>}
      </FeedbackTrigger>
    </SNBContainer>
  );
};

const SNBContainer = styled.div<{ $isopen: boolean }>`
  display: flex;
  flex-direction: column;
  height: 100%;
  /* 접힘 폭 36px = 아이콘(36px) 한 줄. 가운데(18px)가 펼침 상태 아이콘 열·헤더 햄버거와 같은 세로줄에 온다. */
  width: ${({ $isopen }) => ($isopen ? "200px" : "36px")};
  background-color: ${colors.background.secondary};
  border-right: 1px solid ${colors.border.tertiary};
  transition: width 0.3s ease;

  ${media.tablet} {
    display: none;
  }
`;

const NavGroup = styled.div`
  display: flex;
  flex-direction: column;
`;

const FeedbackTrigger = styled.button<{ $isopen: boolean }>`
  display: flex;
  align-items: center;
  gap: ${({ $isopen }) => ($isopen ? "10px" : "0")};
  padding: ${({ $isopen }) => ($isopen ? "10px" : "4px")};
  justify-content: ${({ $isopen }) => ($isopen ? "flex-start" : "center")};
  margin-top: auto;
  margin-bottom: 12px;
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  color: ${colors.text.secondary};
  background: none;
  border: none;
  border-radius: 8px;
  text-align: left;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${colors.brand.tint};
    color: ${colors.brand.strong};
  }
`;

const IconWrapper = styled.span<{ $isopen: boolean; $active: boolean }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${({ $isopen }) => ($isopen ? "auto" : "36px")};
  height: ${({ $isopen }) => ($isopen ? "auto" : "36px")};
  border-radius: 8px;
  flex-shrink: 0;
  transition: background-color 0.15s ease;

  ${({ $isopen, $active }) =>
    !$isopen && $active
      ? `background-color: ${colors.brand.tint}; color: ${colors.brand.strong};`
      : ""}
`;

// NavLink가 아닌 Link: 보드(/board)에서도 "목록"을 켜야 해서 활성 판단을 navActive에 맡긴다.
const SidebarNavLink = styled(Link)<{ $isopen: boolean }>`
  display: flex;
  align-items: center;
  gap: ${({ $isopen }) => ($isopen ? "10px" : "0")};
  padding: ${({ $isopen }) => ($isopen ? "10px" : "4px")};
  justify-content: ${({ $isopen }) => ($isopen ? "flex-start" : "center")};
  cursor: pointer;
  /* 본문(14px)보다 한 단계만 크게 — 메뉴가 화면 내용보다 앞서지 않게, 16px 아이콘과 높이를 맞춘다 */
  font-size: 15px;
  font-weight: 500;
  color: ${colors.text.secondary};
  background-color: transparent;
  border-radius: 8px;
  text-decoration: none;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${colors.brand.tint};
  }

  &.active {
    color: ${colors.brand.strong};
    background-color: ${({ $isopen }) =>
      $isopen ? colors.brand.tint : "transparent"};
    ${({ $isopen }) =>
      $isopen
        ? `
      border-left: 3px solid ${colors.brand.strong};
      border-radius: 0 8px 8px 0;
      padding-left: 7px;
    `
        : ""}

    &:hover {
      background-color: ${({ $isopen }) =>
        $isopen
          ? `color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint})`
          : "transparent"};
    }

    &:hover ${IconWrapper} {
      background-color: color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint});
    }
  }
`;

export default SNB;
