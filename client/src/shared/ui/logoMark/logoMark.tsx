import { styled } from "styled-components";
import logo from "@/assets/logo.png";
import logoDark from "@/assets/logo-dark.png";
import { radius } from "@/styles/radius";

/**
 * 헤더 등에 쓰는 도도 로고 마크(장식 이미지, alt="").
 * logo.png는 흰 배경이 그림에 박혀 있어 다크 모드에서 흰 사각형으로 떠 보이므로,
 * 다크 모드(<html data-theme="dark">)에서는 초록 타일 버전으로 바꾼다.
 * JS 분기 없이 CSS만으로 전환해 테마 전환·첫 렌더 깜빡임이 없다.
 * 크기는 쓰는 쪽에서 styled(LogoMark)로 width/height를 준다.
 */
const LogoMark = ({ className }: { className?: string }) => (
  <Wrapper className={className} aria-hidden="true">
    <img src={logo} alt="" data-variant="light" />
    <img src={logoDark} alt="" data-variant="dark" />
  </Wrapper>
);

export default LogoMark;

const Wrapper = styled.span`
  display: inline-block;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: ${radius.md};

  & > img {
    display: block;
    width: 100%;
    height: 100%;
  }

  & > img[data-variant="dark"] {
    display: none;
  }

  [data-theme="dark"] & > img[data-variant="light"] {
    display: none;
  }

  [data-theme="dark"] & > img[data-variant="dark"] {
    display: block;
  }
`;
