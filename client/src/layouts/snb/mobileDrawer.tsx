import { useState, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Sun,
  ListTodo,
  CalendarDays,
  BarChart3,
  MessageSquare,
} from "lucide-react";
import { useAuth } from "@/features/auth/context/useAuth";
import LegalLinks from "@/features/legal/components/legalLinks";
import BusinessInfo from "@/features/legal/components/businessInfo";
import ProfileMenu from "@/layouts/profileMenu/profileMenu";
import AccountAvatar from "@/layouts/userAvatar/accountAvatar";
import { userLabel } from "@/layouts/userAvatar/userLabel";
import { useNavItemActive } from "@/layouts/navActive";
import {
  Overlay,
  DrawerContainer,
  UserSection,
  UserInfo,
  UserName,
  NavList,
  NavNavLink,
  FeedbackNavRow,
  DrawerLegalLinks,
} from "./mobileDrawer.styles";

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onFeedbackClick: () => void;
  onDeleteAccountClick: () => void;
}

const NAV_ITEMS = [
  { path: "/today", icon: <Sun size={20} />, label: "오늘" },
  { path: "/todo", icon: <ListTodo size={20} />, label: "목록" },
  { path: "/calendar", icon: <CalendarDays size={20} />, label: "캘린더" },
  { path: "/insights", icon: <BarChart3 size={20} />, label: "통계" },
];

const MobileDrawer = ({ isOpen, onClose, onFeedbackClick, onDeleteAccountClick }: MobileDrawerProps) => {
  const [isClosing, setIsClosing] = useState(false);
  const { user } = useAuth();
  const isActive = useNavItemActive();

  const handleClose = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose();
    }, 200);
  }, [onClose]);

  const handleFeedbackClick = () => {
    // FeedbackForm은 이 드로어 밖(App)에서 상태를 소유한다 — 드로어는 닫히면
    // 서브트리 전체가 언마운트되므로, 폼 상태가 그 자식이면 방금 열리려던
    // 상태까지 같이 사라진다(프로필 메뉴에서 실제로 겪은 버그).
    onFeedbackClick();
    handleClose();
  };

  const handleDeleteAccountClick = () => {
    // 탈퇴 창도 App이 소유한다(FeedbackForm과 같은 이유). 드로어 안에 두면 슬라이드 transform이
    // position:fixed의 기준이 되어 창이 잘리고, 드로어가 닫힐 때 진행 중인 탈퇴 창까지 사라진다.
    onDeleteAccountClick();
    handleClose();
  };

  useEffect(() => {
    if (isOpen) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!isOpen && !isClosing) return null;

  return createPortal(
    <>
      <Overlay $isClosing={isClosing} onClick={handleClose} />
      <DrawerContainer $isClosing={isClosing}>
        <UserSection>
          <ProfileMenu onDeleteAccountClick={handleDeleteAccountClick}>
            <AccountAvatar user={user} size={40} />
            <UserInfo>
              <UserName>{userLabel(user)}</UserName>
            </UserInfo>
          </ProfileMenu>
        </UserSection>
        <NavList>
          {NAV_ITEMS.map(({ path, icon, label }) => (
            <NavNavLink
              key={path}
              to={path}
              onClick={handleClose}
              className={isActive(path) ? "active" : undefined}
              aria-current={isActive(path) ? "page" : undefined}
            >
              {icon}
              <span>{label}</span>
            </NavNavLink>
          ))}
        </NavList>
        <FeedbackNavRow type="button" onClick={handleFeedbackClick}>
          <MessageSquare size={20} />
          <span>의견 보내기</span>
        </FeedbackNavRow>
        <DrawerLegalLinks>
          <LegalLinks onNavigate={handleClose} />
          {/* 모바일 웹은 푸터 대신 탭바라, 결제 화면에서 닿는 신원정보 자리는 여기다. */}
          <BusinessInfo align="start" />
        </DrawerLegalLinks>
      </DrawerContainer>
    </>,
    document.body
  );
};

export default MobileDrawer;
