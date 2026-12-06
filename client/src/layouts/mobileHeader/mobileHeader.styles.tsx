import { styled } from "styled-components";
import BrandLogoMark from "@/shared/ui/logoMark/logoMark";
import { colors } from "@/styles/colors";

const HeaderContainer = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 16px;
  background-color: ${colors.background.primary};
  border-bottom: 1px solid ${colors.border.tertiary};
`;

const LogoGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
`;

const LogoMark = styled(BrandLogoMark)`
  width: 24px;
  height: 24px;
`;

const LogoText = styled.span`
  font-size: 16px;
  font-weight: 600;
  color: ${colors.text.primary};
`;

const RightGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`;

const AvatarButton = styled.button`
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
`;

export { HeaderContainer, LogoGroup, LogoMark, LogoText, RightGroup, AvatarButton };
