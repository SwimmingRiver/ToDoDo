import { styled, keyframes } from "styled-components";
import { Link } from "react-router-dom";
import { colors } from "@/styles/colors";

const fadeIn = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const fadeOut = keyframes`from { opacity: 1; } to { opacity: 0; }`;
const slideIn = keyframes`from { transform: translateX(-100%); } to { transform: translateX(0); }`;
const slideOut = keyframes`from { transform: translateX(0); } to { transform: translateX(-100%); }`;

export const Overlay = styled.div<{ $isClosing: boolean }>`
  position: fixed;
  inset: 0;
  background-color: ${colors.scrim};
  z-index: 9998;
  animation: ${({ $isClosing }) => ($isClosing ? fadeOut : fadeIn)} 0.2s ease forwards;
`;

export const DrawerContainer = styled.div<{ $isClosing: boolean }>`
  position: fixed;
  top: 0;
  left: 0;
  width: 280px;
  /* 100vh만 쓰면 iOS Safari 주소창에 하단 항목이 가려진다 — App 셸 Container 주석 참고 */
  height: 100vh;
  height: 100dvh;
  background-color: ${colors.surface.overlay};
  z-index: 9999;
  display: flex;
  flex-direction: column;
  /* 하단 사업자정보까지 들어가면 작은 화면에서 높이를 넘는다 */
  overflow-y: auto;
  animation: ${({ $isClosing }) => ($isClosing ? slideOut : slideIn)} 0.25s ease forwards;
  /* 동작 줄이기: 밀려 들어오는 이동 대신 제자리에서 나타나고 사라지기만 한다 */
  @media (prefers-reduced-motion: reduce) {
    animation-name: ${({ $isClosing }) => ($isClosing ? fadeOut : fadeIn)};
  }
`;

export const UserSection = styled.div`
  padding: 24px 20px 20px;
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid ${colors.border.tertiary};
`;

export const UserInfo = styled.div`
  flex: 1;
`;

export const UserName = styled.p`
  font-size: 15px;
  font-weight: 600;
  color: ${colors.text.primary};
  margin: 0;
`;

export const NavList = styled.nav`
  padding: 8px 12px;
  flex: 1;
`;

export const NavItem = styled.div<{ $active?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 10px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 500;
  color: ${({ $active }) => ($active ? colors.brand.strong : colors.text.primary)};
  background-color: ${({ $active }) =>
    $active ? colors.brand.tint : "transparent"};
  border-radius: 8px;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${({ $active }) =>
      $active
        ? `color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint})`
        : colors.background.secondary};
  }
`;

/**
 * 계정/탐색 액션과 성격이 다른 부가 항목임을 드러내기 위해 NavList(flex: 1)의
 * 형제로 두어 자연스럽게 드로어 맨 하단에 위치시키고, 구분선으로 시각적으로도
 * 분리한다.
 */
export const FeedbackNavRow = styled.button`
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 16px 22px;
  border: none;
  border-top: 1px solid ${colors.border.tertiary};
  cursor: pointer;
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  color: ${colors.text.secondary};
  background-color: transparent;
  text-align: left;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${colors.background.secondary};
  }
`;

// NavLink가 아닌 Link: 보드(/board)에서도 "목록"을 켜야 해서 활성 판단을 navActive에 맡긴다.
export const NavNavLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 10px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 500;
  color: ${colors.text.secondary};
  background-color: transparent;
  border-radius: 8px;
  text-decoration: none;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${colors.background.secondary};
  }

  &.active {
    color: ${colors.brand.strong};
    background-color: ${colors.brand.tint};
    border-left: 3px solid ${colors.brand.strong};
    border-radius: 0 8px 8px 0;
    padding-left: 7px;

    &:hover {
      background-color: color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint});
    }
  }
`;

// 로그인한 모바일 화면은 Footer 대신 BottomTabBar를 보여주므로(App.tsx), 법적 링크를
// 찾을 수 있는 곳이 드로어 하단뿐이다.
export const DrawerLegalLinks = styled.div`
  padding: 12px 22px 20px;
  font-size: 13px;
  color: ${colors.text.secondary};
`;
