import { styled } from "styled-components";
import { colors } from "@/styles/colors";
import { radius } from "@/styles/radius";

// 카드·아이콘 타일 없이 여백만으로 항목을 나눈다(클릭되는 객체가 아니므로 테두리·hover도 두지 않는다).
const Card = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const IconWrapper = styled.span`
  display: inline-flex;
  flex-shrink: 0;
  color: ${colors.brand.strong};
`;

const TitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;

const CardTitle = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: ${colors.text.primary};
`;

// 아이콘(18px) + 간격(8px)만큼 들여 제목 글자와 왼쪽 줄을 맞춘다.
const CardDescription = styled.p`
  margin: 0;
  padding-left: 26px;
  font-size: 14px;
  font-weight: 400;
  color: ${colors.text.secondary};
`;

// recurrenceBadge의 pill 패턴(border-radius: full, font-size: 11px, padding: 2px 8px)을
// 동일하게 따르되 카피만 다른 배지 — "로그인 후 이용 가능" 기대치 안내용.
const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: ${radius.full};
  background-color: ${colors.brand.tint};
  color: ${colors.brand.strong};
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
`;

export { Card, IconWrapper, TitleRow, CardTitle, CardDescription, Badge };
