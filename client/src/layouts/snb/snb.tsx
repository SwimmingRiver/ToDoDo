import {
  Sun,
  ArrowLeft,
  ArrowRight,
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

const SNB = ({
  isopen,
  setIsOpen,
  onFeedbackClick,
}: {
  isopen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  onFeedbackClick: () => void;
}) => {
  const isNavActive = useNavItemActive();
  return (
    <SNBContainer $isopen={isopen}>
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
        <SidebarButton
          onClick={() => setIsOpen(!isopen)}
          aria-label={isopen ? "사이드바 닫기" : "사이드바 열기"}
        >
          {isopen ? <ArrowLeft size={20} /> : <ArrowRight size={20} />}
        </SidebarButton>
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
  width: ${({ $isopen }) => ($isopen ? "200px" : "40px")};
  background-color: ${colors.background.secondary};
  border-right: 1px solid ${colors.border.tertiary};
  transition: all 0.3s ease;
  transform: translateX(${({ $isopen }) => ($isopen ? "0" : "-10%")});

  ${media.tablet} {
    display: none;
  }
`;

// 펼침/접기 버튼의 기준. 메뉴 개수가 바뀌어도 버튼이 마지막 메뉴 바로 아래에 오게 한다.
const NavGroup = styled.div`
  position: relative;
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
  font-size: 20px;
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

const SidebarButton = styled.button`
  cursor: pointer;
  border-radius: 100%;
  position: absolute;
  top: calc(100% + 24px);
  right: -20px;
  width: 40px;
  height: 40px;
  border: 1px solid ${colors.border.tertiary};
  display: flex;
  align-items: center;
  justify-content: center;
  &:hover {
    background-color: ${colors.border.tertiary};
  }
`;

export default SNB;
