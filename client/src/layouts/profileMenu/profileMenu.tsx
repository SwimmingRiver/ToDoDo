import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { BottomSheet } from "@/shared";
import { BILLING_ENABLED } from "@/features/billing/config";
import { getPremiumStatus } from "@/features/billing/utils/premiumStatus";
import { getPremiumView } from "@/features/billing/utils/premiumView";
import { useEntitlement } from "@/features/entitlement/hooks/useEntitlement";
import { useAuth } from "@/features/auth/context/useAuth";
import useModal from "@/shared/hooks/useModal";
import { userLabel } from "@/layouts/userAvatar/userLabel";
import { TriggerButton, MenuList, MenuRow, PremiumStatusText } from "./profileMenu.styles";

interface ProfileMenuProps {
  children: ReactNode;
  /** 탈퇴 확인 창은 이 메뉴(와 그 부모 드로어)보다 오래 살아야 해서 App이 소유한다. 여기서는 열어 달라고 요청만 한다. */
  onDeleteAccountClick: () => void;
}

/** 결제가 켜진 빌드에서만 렌더한다 — 꺼진 빌드의 기존 테스트가 라우터 없이 렌더하므로 useNavigate를 격리한다. */
const PremiumMenuRow = ({ onNavigate }: { onNavigate: () => void }) => {
  const navigate = useNavigate();
  const { data: entitlement } = useEntitlement();
  const status = entitlement ? getPremiumStatus(getPremiumView(entitlement, Date.now())) : null;
  return (
    <MenuRow
      onClick={() => {
        onNavigate();
        navigate("/premium");
      }}
    >
      <span>프리미엄</span>
      {status && (
        <PremiumStatusText $needsAttention={status.needsAttention}>{status.text}</PremiumStatusText>
      )}
    </MenuRow>
  );
};

const ProfileMenu = ({ children, onDeleteAccountClick }: ProfileMenuProps) => {
  const { isOpen, setIsOpen } = useModal();
  const { user, logout } = useAuth();

  const close = () => setIsOpen(false);

  const handleLogout = () => {
    close();
    logout();
  };

  const handleOpenDeletion = () => {
    close();
    onDeleteAccountClick();
  };

  return (
    <>
      <TriggerButton type="button" onClick={() => setIsOpen(true)}>
        {children}
      </TriggerButton>
      <BottomSheet isOpen={isOpen} onClose={close} title={userLabel(user)}>
        <MenuList>
          {BILLING_ENABLED && <PremiumMenuRow onNavigate={close} />}
          <MenuRow onClick={handleLogout}>로그아웃</MenuRow>
          <MenuRow onClick={handleOpenDeletion}>회원 탈퇴</MenuRow>
        </MenuList>
      </BottomSheet>
    </>
  );
};

export default ProfileMenu;
