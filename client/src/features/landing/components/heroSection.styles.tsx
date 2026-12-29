import { styled } from "styled-components";
import { media } from "@/styles/breakpoints";
import { colors } from "@/styles/colors";

const Section = styled.section`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 32px;
  padding: 64px 24px;
  background-color: ${colors.background.secondary};

  ${media.tablet} {
    padding: 40px 20px;
  }
`;

const TextGroup = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
`;

const Title = styled.h1`
  margin: 0;
  font-size: 36px;
  font-weight: 700;
  color: ${colors.text.primary};

  ${media.tablet} {
    font-size: 26px;
  }
`;

const Subtitle = styled.p`
  margin: 0;
  font-size: 16px;
  font-weight: 400;
  color: ${colors.text.secondary};
  word-break: keep-all;
`;

const Sentence = styled.span`
  display: inline-block;
`;

const AppStoreLink = styled.a`
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  font-size: 14px;
  font-weight: 600;
  color: ${colors.brand.strong};
  text-decoration: none;

  &:hover {
    color: ${colors.brand.strongHover};
    text-decoration: underline;
  }
`;

const Screens = styled.div`
  display: flex;
  justify-content: center;
  gap: 20px;

  ${media.tablet} {
    gap: 12px;
  }
`;

const Screen = styled.img`
  width: 220px;
  height: auto;
  border: 1px solid ${colors.border.tertiary};
  border-radius: 24px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);

  ${media.tablet} {
    width: calc((100vw - 52px) / 2);
    max-width: 180px;
    border-radius: 16px;
  }
`;

export { Section, TextGroup, Title, Subtitle, Sentence, AppStoreLink, Screens, Screen };
