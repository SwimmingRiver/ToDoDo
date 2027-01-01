import type { ComponentProps } from "react";
import { styled } from "styled-components";
import { Crown } from "lucide-react";
import { useIsPremium } from "@/features/entitlement/hooks/useIsPremium";
import { colors } from "@/styles/colors";
import UserAvatar from "./userAvatar";

/** 내 계정 아바타. 프리미엄을 이용 중이면(체험 포함) 오른쪽 아래에 왕관을 붙인다. */
const AccountAvatar = ({ user, size }: ComponentProps<typeof UserAvatar>) => {
  const { isPremium } = useIsPremium();

  return (
    <Wrapper>
      <UserAvatar user={user} size={size} />
      {isPremium && (
        // 알림의 빨간 점과 헷갈리지 않게 점이 아니라 모양으로 알린다.
        <Badge role="img" aria-label="프리미엄 이용 중" $size={Math.round(size * 0.3) + 6}>
          <Crown aria-hidden="true" />
        </Badge>
      )}
    </Wrapper>
  );
};

const Wrapper = styled.span`
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
`;

const Badge = styled.span<{ $size: number }>`
  position: absolute;
  right: -7px;
  bottom: -5px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: content-box;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border: 1.5px solid ${colors.background.primary};
  border-radius: 50%;
  background-color: ${colors.brand.strong};
  color: ${colors.brand.onStrong};

  svg {
    width: 70%;
    height: 70%;
    fill: currentColor;
  }
`;

export default AccountAvatar;
