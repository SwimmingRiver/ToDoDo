import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/context/useAuth";
import { useIsPremium } from "@/features/entitlement/hooks/useIsPremium";
import ThemeMenu from "@/layouts/themeMenu/themeMenu";
import NotificationMenu from "@/layouts/notificationMenu/notificationMenu";
import AccountAvatar from "@/layouts/userAvatar/accountAvatar";
import {
  HeaderContainer,
  LogoGroup,
  LogoMark,
  LogoText,
  RightGroup,
  AvatarButton,
} from "./mobileHeader.styles";

interface MobileHeaderProps {
  onAvatarClick: () => void;
}

const MobileHeader = ({ onAvatarClick }: MobileHeaderProps) => {
  const { user } = useAuth();
  const { isPremium } = useIsPremium();
  const navigate = useNavigate();

  return (
    <HeaderContainer>
      <LogoGroup onClick={() => navigate("/today")}>
        <LogoMark />
        <LogoText>ToDoDo</LogoText>
      </LogoGroup>
      <RightGroup>
        <NotificationMenu />
        <ThemeMenu />
        <AvatarButton
          onClick={onAvatarClick}
          // 버튼의 aria-label이 안쪽 왕관 표시의 이름을 가리므로 여기에 함께 적는다.
          aria-label={isPremium ? "사용자 메뉴 열기, 프리미엄 이용 중" : "사용자 메뉴 열기"}
        >
          <AccountAvatar user={user} size={28} />
        </AvatarButton>
      </RightGroup>
    </HeaderContainer>
  );
};

export default MobileHeader;
