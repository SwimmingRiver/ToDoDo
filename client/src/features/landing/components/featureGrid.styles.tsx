import { styled } from "styled-components";
import { media } from "@/styles/breakpoints";

const Grid = styled.div`
  position: relative; /* 숨긴 h2(absolute)의 기준점 */
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 48px;
  row-gap: 32px;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 64px 24px;

  ${media.tablet} {
    grid-template-columns: minmax(0, 1fr);
    padding: 40px 20px;
    row-gap: 24px;
  }
`;

export { Grid };
