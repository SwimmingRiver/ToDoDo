import { styled } from "styled-components";
import { media } from "../../styles/breakpoints";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/context/useAuth";
import { MenuIcon } from "lucide-react";
import { colors } from "@/styles/colors";
import { radius } from "@/styles/radius";
import ProfileMenu from "@/layouts/profileMenu/profileMenu";
import ThemeMenu from "@/layouts/themeMenu/themeMenu";
import NotificationMenu from "@/layouts/notificationMenu/notificationMenu";
import UserAvatar from "@/layouts/userAvatar/userAvatar";
import { userLabel } from "@/layouts/userAvatar/userLabel";
import logo from "@/assets/logo.png";

interface HeaderProps {
  onMenuOpen: () => void;
  onDeleteAccountClick: () => void;
  isSidebarOpen: boolean;
  onSidebarToggle: () => void;
}

const Header = ({
  onMenuOpen,
  onDeleteAccountClick,
  isSidebarOpen,
  onSidebarToggle,
}: HeaderProps) => {
  const navigate = useNavigate();
  const { user } = useAuth();

  return (
    <HeaderContainer>
      <LeftGroup>
        {/* 사이드바 토글은 로고 왼쪽에 햄버거로 둔다(Gmail 방식, 열림·닫힘 같은 아이콘). 예전에는 사이드바 경계선에
            걸친 원형 버튼이라 절반이 콘텐츠(목록 카드) 위로 나와 있었다. */}
        <SidebarToggleButton
          type="button"
          onClick={onSidebarToggle}
          aria-label={isSidebarOpen ? "사이드바 닫기" : "사이드바 열기"}
          aria-expanded={isSidebarOpen}
          aria-controls="app-sidebar"
        >
          <MenuIcon size={20} />
        </SidebarToggleButton>
        <LogoGroup onClick={() => navigate("/today")}>
          <LogoMark src={logo} alt="" />
          <HeaderTitle>ToDoDo</HeaderTitle>
        </LogoGroup>
      </LeftGroup>
      <RightGroup>
        <NotificationMenu />
        <ThemeMenu />
        <UserInfo>
          <ProfileMenu onDeleteAccountClick={onDeleteAccountClick}>
            <UserInfoText>{userLabel(user)}</UserInfoText>
            <UserAvatar user={user} size={24} />
          </ProfileMenu>
        </UserInfo>
        <HamburgerMenuButton onClick={onMenuOpen} aria-label="메뉴 열기">
          <MenuIcon size={20} />
        </HamburgerMenuButton>
      </RightGroup>
    </HeaderContainer>
  );
};

export default Header;

const LeftGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
`;

// 가운데를 화면 왼쪽에서 18px(사이드바 아이콘 열과 같은 세로줄)에 맞춘다:
// 헤더 padding 10px - 8px + 32px/2 = 18px.
const SidebarToggleButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-left: -8px;
  padding: 0;
  border: none;
  border-radius: ${radius.md};
  background: none;
  color: ${colors.text.secondary};
  cursor: pointer;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${colors.background.secondary};
    color: ${colors.text.primary};
  }

  ${media.tablet} {
    display: none;
  }
`;

const LogoGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;

  &:hover h1 {
    color: ${colors.brand.strong};
  }
`;

const LogoMark = styled.img`
  width: 32px;
  height: 32px;
  border-radius: ${radius.md};
`;

const HeaderTitle = styled.h1`
  font-size: 20px;
  font-weight: 700;
`;

const RightGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const UserInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;

  ${media.tablet} {
    display: none;
  }
`;

const UserInfoText = styled.span`
  font-size: 14px;
  font-weight: 500;
`;

const HeaderContainer = styled.header`
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid ${colors.border.tertiary};
  padding: 10px;

  ${media.mobile} {
    padding: 8px;
  }
`;

const HamburgerMenuButton = styled.button`
  display: none;
  background: none;
  border: none;
  cursor: pointer;
  color: ${colors.text.primary};
  padding: 4px;

  ${media.tablet} {
    display: flex;
    align-items: center;
  }
`;
