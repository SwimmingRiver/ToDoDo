import CtaButtons from "./ctaButtons";
import { APP_STORE_URL, isAppStoreLinkOpen } from "../config";
import { Section, TextGroup, Title, Subtitle, AppStoreLink } from "./heroSection.styles";

interface HeroSectionProps {
  onPrimaryClick: () => void;
  onSecondaryClick: () => void;
}

const HeroSection = ({ onPrimaryClick, onSecondaryClick }: HeroSectionProps) => {
  return (
    <Section>
      <TextGroup>
        <Title>해야 할 일, 오늘 안에 끝내는 가장 쉬운 방법</Title>
        <Subtitle>Today·칸반·캘린더에 마감 알림까지, 할 일을 한눈에</Subtitle>
      </TextGroup>
      <CtaButtons
        onPrimaryClick={onPrimaryClick}
        onSecondaryClick={onSecondaryClick}
      />
      {/* 폰으로 처음 온 방문자가 "웹 전용"으로 오해하고 떠나지 않도록 앱이 있다는 걸 알린다. */}
      {isAppStoreLinkOpen() && (
        <AppStoreLink href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
          iPhone 앱도 있어요 · App Store에서 받기 →
        </AppStoreLink>
      )}
    </Section>
  );
};

export default HeroSection;
