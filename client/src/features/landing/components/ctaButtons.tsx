import { isAppleLoginOpen } from "@/features/auth/config";
import { ButtonGroup, PrimaryButton, SecondaryButton } from "./ctaButtons.styles";

interface CtaButtonsProps {
  onPrimaryClick: () => void;
  onSecondaryClick: () => void;
}

/**
 * 히어로/하단 재노출 섹션에서 공용으로 쓰는 2버튼 그룹.
 * desktop에서는 가로 배치, mobile(≤tablet)에서는 세로 스택 — media query로 자동 처리.
 * 탭 순서상 로그인 버튼(주 전환 경로)이 먼저 오도록 DOM 순서를 고정한다.
 * Apple 로그인 공개(약관 4판 시행) 전에는 /login에 Google만 있으므로 문구도 Google만 말한다.
 */
const CtaButtons = ({ onPrimaryClick, onSecondaryClick }: CtaButtonsProps) => {
  return (
    <ButtonGroup>
      <PrimaryButton type="button" onClick={onPrimaryClick}>
        {isAppleLoginOpen() ? "Google·Apple로 시작하기" : "Google로 시작하기"}
      </PrimaryButton>
      <SecondaryButton type="button" onClick={onSecondaryClick}>
        로그인 없이 체험하기
      </SecondaryButton>
    </ButtonGroup>
  );
};

export default CtaButtons;
export type { CtaButtonsProps };
