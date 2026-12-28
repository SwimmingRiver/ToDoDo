import CtaButtons from "./ctaButtons";
import { APP_STORE_URL, isAppStoreLinkOpen } from "../config";
import {
  Section,
  TextGroup,
  Title,
  Subtitle,
  Sentence,
  AppStoreLink,
  Screens,
  Screen,
} from "./heroSection.styles";

// 커뮤니티 글을 보고 온 방문자가 "어떻게 생긴 앱인지"를 바로 보게 한다.
// 출시 글이 "오늘 끝내기"를 앞세우므로 오늘 화면이 먼저, AI 플랜(프리미엄)은 두 번째다.
// 크기는 CSS 표시 폭의 2배(440px) WebP라 한 장 20KB 안팎이다.
const SCREENS = [
  {
    src: "/landing/today.webp",
    alt: "오늘 화면: 오늘 할 일 5개 중 2개 완료, 남은 일마다 마감까지 남은 시간이 보인다",
  },
  {
    src: "/landing/ai-plan.webp",
    alt: "AI 플랜 화면: 목표 '토익 800점 달성' 아래에 AI가 만든 하위 할 일 7개가 펼쳐져 있다",
  },
] as const;

interface HeroSectionProps {
  onPrimaryClick: () => void;
  onSecondaryClick: () => void;
}

const HeroSection = ({ onPrimaryClick, onSecondaryClick }: HeroSectionProps) => {
  return (
    <Section>
      <TextGroup>
        <Title>해야 할 일, 오늘 안에 끝내기</Title>
        {/* 좁은 화면에서는 문장 가운데가 아니라 문장 사이에서 줄이 바뀐다. */}
        <Subtitle>
          <Sentence>못 끝낸 일은 오늘로 옮겨 다시 시작해요.</Sentence>{" "}
          <Sentence>도도는 탓하지 않아요</Sentence>
        </Subtitle>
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
      <Screens>
        {SCREENS.map((screen) => (
          <Screen key={screen.src} src={screen.src} alt={screen.alt} width={440} height={954} />
        ))}
      </Screens>
    </Section>
  );
};

export default HeroSection;
