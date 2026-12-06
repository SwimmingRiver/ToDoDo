import styled from "styled-components";
import { Link } from "react-router-dom";
import { colors } from "@/styles/colors";
import { radius } from "@/styles/radius";
import { media } from "@/styles/breakpoints";

/* 레이아웃 A "도도 중심": 카드 없이 화면 가운데 세로 한 줄. 내용이 화면보다 길면(작은 폰 가로 등)
   위가 잘리지 않도록 min-height + 세로 여백으로 스크롤되게 한다. */
export const Container = styled.main`
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100dvh;
  padding: 48px 24px;
  background-color: ${colors.background.primary};

  ${media.mobile} {
    padding: 40px 20px;
  }
`;

/* 정확한 세로 가운데는 눈에 아래로 처져 보인다(무거운 버튼이 아래쪽에 몰려 있어 더 그렇다).
   아래 여백을 더해 덩어리를 화면 높이의 약 5%만큼 올려 시각적 중심을 45% 근처에 둔다.
   화면이 낮으면 이 여백 때문에 스크롤이 생기므로 높이가 넉넉할 때만 적용한다. */
export const Content = styled.div`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  max-width: 360px;
  text-align: center;

  @media (min-height: 700px) {
    margin-bottom: 10vh;
  }
`;

// eslint-disable-next-line no-restricted-syntax -- 도도 그림의 흰 날개(#FDFDFD)와 같은 순백이어야 얼굴·날개가 한 색으로 보인다
const DODO_BACKDROP_WHITE = "#ffffff";

/* 도도 그림은 얼굴이 투명이라(원본 아트) 다크 바탕에선 얼굴이 배경색으로 비친다.
   다크에서만 흰 둥근 사각을 깔아 라이트와 같은 모습(흰 얼굴)을 만든다. 모양은 헤더 로고
   (logo.png: 흰 둥근 사각 안 초록 도도)와 같은 비율(모서리 약 22%)로 맞춰, 로그인 화면의 도도가
   헤더 로고를 크게 키운 것처럼 보이게 한다. 라이트는 배경 없음이라 지금 모습 그대로다. */
export const DodoFrame = styled.div`
  align-self: center;
  box-sizing: border-box;
  width: 128px;
  height: 128px;
  border-radius: 22%;

  ${media.mobile} {
    width: 112px;
    height: 112px;
  }

  [data-theme="dark"] & {
    padding: 10px;
    background-color: ${DODO_BACKDROP_WHITE};
  }
`;

export const Dodo = styled.img`
  display: block;
  width: 100%;
  height: 100%;
`;

export const Title = styled.h1`
  margin: 16px 0 0;
  font-size: 32px;
  font-weight: 700;
  color: ${colors.text.primary};
`;

/* brand.fill은 글자 대비 AA 미달이라 쓰지 않는다(client/CLAUDE.md). */
export const Tagline = styled.p`
  margin: 8px 0 32px;
  font-size: 16px;
  color: ${colors.text.secondary};
`;

/* Google 로그인 버튼: 로고 SVG 색만 Google 브랜딩 가이드라인 고정값이라 토큰화하지 않는다
   (GoogleIcon, loginPage.tsx 참고). 버튼 자체 색은 다른 요소와 동일하게 토큰화한다. */
export const Buttons = styled.div`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
`;

export const GoogleButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 12px 24px;
  background-color: ${colors.surface.raised};
  border: 1px solid ${colors.border.secondary};
  border-radius: ${radius.md};
  font-size: 15px;
  font-weight: 500;
  color: ${colors.text.primary};
  cursor: pointer;
  transition: box-shadow 0.2s ease, background-color 0.2s ease;
  white-space: nowrap;

  &:hover:not(:disabled) {
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
    background-color: ${colors.background.secondary};
  }

  &:active:not(:disabled) {
    background-color: color-mix(in srgb, ${colors.text.primary} 6%, ${colors.background.secondary});
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 2px;
  }
`;

// eslint-disable-next-line no-restricted-syntax -- Apple 브랜드 고정색
const APPLE_BLACK = "#000000";
// eslint-disable-next-line no-restricted-syntax -- Apple 브랜드 고정색
const APPLE_BLACK_HOVER = "#1a1a1a";
// eslint-disable-next-line no-restricted-syntax -- Apple 브랜드 고정색
const APPLE_WHITE = "#ffffff";

/* Apple 버튼: Apple 가이드라인상 검정 바탕+흰 글자 고정. 크기는 GoogleButton과 동일(border 포함). */
export const AppleButton = styled(GoogleButton)`
  background-color: ${APPLE_BLACK};
  border-color: ${APPLE_BLACK};
  color: ${APPLE_WHITE};

  &:hover:not(:disabled),
  &:active:not(:disabled) {
    background-color: ${APPLE_BLACK_HOVER};
  }
`;

export const Hints = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 16px;
`;

export const Hint = styled.p`
  font-size: 13px;
  line-height: 1.5;
  word-break: keep-all;
  text-wrap: balance;
  color: ${colors.text.secondary};
  text-align: center;
  margin: 0;
`;

export const GuestLink = styled(Link)`
  align-self: center;
  margin-top: 28px;
  padding: 8px 12px;
  font-size: 15px;
  font-weight: 600;
  color: ${colors.brand.strong};
  text-decoration: underline;
  text-underline-offset: 3px;
  border-radius: ${radius.sm};

  &:hover {
    color: ${colors.brand.strongHover};
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 2px;
  }
`;

export const ErrorMessage = styled.p`
  font-size: 14px;
  color: ${colors.danger.text};
  text-align: center;
  margin: 0 0 16px;
  padding: 8px 12px;
  background-color: ${colors.danger.background};
  border-radius: ${radius.sm};
`;
