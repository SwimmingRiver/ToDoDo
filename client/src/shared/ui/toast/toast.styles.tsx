import { styled, keyframes } from "styled-components";
import { media } from "@/styles/breakpoints";
import { colors } from "@/styles/colors";
import { urgencyColors } from "@/styles/urgencyColors";

const slideIn = keyframes`
  from {
    transform: translateX(100%);
    opacity: 0;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
`;

const slideOut = keyframes`
  from {
    transform: translateX(0);
    opacity: 1;
  }
  to {
    transform: translateX(100%);
    opacity: 0;
  }
`;

const fadeIn = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const fadeOut = keyframes`from { opacity: 1; } to { opacity: 0; }`;

const progressShrink = keyframes`
  from {
    width: 100%;
  }
  to {
    width: 0%;
  }
`;

const ToastContainer = styled.div`
  position: fixed;
  top: 20px;
  right: 20px;
  /* 모달·확인 모달·바텀시트(10000)보다 위. 모달이 열린 채로 뜨는 토스트가 scrim 아래에 깔리지 않게 한다. */
  z-index: 10001;
  display: flex;
  flex-direction: column;
  gap: 12px;

  ${media.mobile} {
    top: auto;
    /* 아래쪽 버튼(탭바 65px + 오늘 화면 "할 일 추가" 16+48px, 창·상세의 저장 버튼)을 가리지 않는 높이 */
    bottom: 141px;
    left: 12px;
    right: auto;
    width: calc(100% - 24px);
  }
`;

const ToastItem = styled.div<{ $type: "success" | "error" | "warning" | "info"; $isExiting: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 320px;
  max-width: 400px;
  padding: 16px;
  border-radius: 12px;
  background: ${colors.surface.overlay};
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  animation: ${({ $isExiting }) => ($isExiting ? slideOut : slideIn)} 0.3s ease forwards;
  /* 동작 줄이기: 밀려 들어오는 이동 대신 제자리에서 나타나고 사라지기만 한다 */
  @media (prefers-reduced-motion: reduce) {
    animation-name: ${({ $isExiting }) => ($isExiting ? fadeOut : fadeIn)};
  }
  position: relative;
  overflow: hidden;

  ${media.mobile} {
    min-width: auto;
    max-width: none;
    width: 100%;
  }
`;

const IconWrapper = styled.div<{ $type: "success" | "error" | "warning" | "info" }>`
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background-color: ${({ $type }) => {
    switch ($type) {
      case "success":
        return colors.brand.tint;
      case "error":
        return colors.danger.background;
      case "warning":
        return urgencyColors.soon.background;
      case "info":
        return colors.background.secondary;
    }
  }};
  color: ${({ $type }) => {
    switch ($type) {
      case "success":
        return colors.brand.fill;
      case "error":
        return colors.danger.main;
      case "warning":
        return urgencyColors.soon.main;
      case "info":
        return colors.text.secondary;
    }
  }};
`;

const Content = styled.div`
  flex: 1;
  min-width: 0;
`;

const Title = styled.p`
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: ${colors.text.primary};
  line-height: 1.4;
`;

const Message = styled.p`
  margin: 4px 0 0 0;
  font-size: 13px;
  color: ${colors.text.secondary};
  line-height: 1.4;
`;

const CloseButton = styled.button`
  background: none;
  border: none;
  padding: 4px;
  cursor: pointer;
  color: ${colors.text.tertiary};
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: background-color 0.2s, color 0.2s;

  &:hover {
    background-color: ${colors.background.secondary};
    color: ${colors.text.secondary};
  }
`;

const ActionButton = styled.button`
  background: none;
  border: none;
  /* 토스트 안에서 커지지 않게 글자 크기는 유지하고, 눌리는 영역만 세로로 넓힌다 */
  padding: 8px 10px;
  margin: -4px 0;
  cursor: pointer;
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
  color: ${colors.brand.strong};
  border-radius: 6px;
  transition: background-color 0.2s;

  &:hover {
    background-color: ${colors.brand.tint};
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 1px;
  }
`;

const ProgressBar = styled.div<{ $type: "success" | "error" | "warning" | "info"; $duration: number }>`
  position: absolute;
  bottom: 0;
  left: 0;
  height: 3px;
  background-color: ${({ $type }) => {
    switch ($type) {
      case "success":
        return colors.brand.fill;
      case "error":
        return colors.danger.main;
      case "warning":
        return urgencyColors.soon.main;
      case "info":
        return colors.text.secondary;
    }
  }};
  animation: ${progressShrink} ${({ $duration }) => $duration}ms linear forwards;
`;

export {
  ToastContainer,
  ToastItem,
  IconWrapper,
  Content,
  Title,
  Message,
  CloseButton,
  ActionButton,
  ProgressBar,
};
