import { styled } from "styled-components";
import { media } from "@/styles/breakpoints";
import { colors } from "@/styles/colors";
import { fontSize } from "@/styles/fontSize";
import { radius } from "@/styles/radius";

const CalendarContainer = styled.div`
  --fc-page-bg-color: ${colors.surface.raised};
  --fc-neutral-bg-color: ${colors.background.secondary};
  --fc-border-color: ${colors.border.tertiary};
  --fc-today-bg-color: ${colors.brand.tint};
  --fc-list-event-hover-bg-color: ${colors.background.secondary};
  --fc-neutral-text-color: ${colors.text.secondary};
  --fc-event-text-color: ${colors.brand.onStrong};
  --fc-button-text-color: ${colors.text.primary};
  --fc-button-bg-color: ${colors.surface.raised};
  --fc-button-border-color: ${colors.border.secondary};
  --fc-button-hover-bg-color: ${colors.background.secondary};
  --fc-button-hover-border-color: ${colors.border.secondary};
  --fc-button-active-bg-color: ${colors.background.secondary};
  --fc-button-active-border-color: ${colors.border.secondary};

  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 16px;

  ${media.mobile} {
    padding: 8px;
  }

  /* FullCalendar 기본 모양(제목 28px, 버튼 16px·모서리 4px, 요일 16px 굵게) 대신 앱의 크기를 쓴다.
     .fc를 겹쳐 쓰는 건 라이브러리 스타일이 뒤에 삽입돼도 이기게 하기 위해서다. */
  .fc .fc-toolbar.fc-header-toolbar {
    margin-bottom: 12px;
  }

  .fc .fc-toolbar-title {
    font-size: ${fontSize.title};
    font-weight: 600;
  }

  /* 주간 제목은 길어서("2026년 12월 27일 – 2027년 1월 2일") 좁은 화면에서 버튼을 밀어낸다.
     제목이 줄을 바꾸고, 버튼은 한 줄을 지킨다. */
  .fc .fc-toolbar-chunk:last-child {
    display: flex;
    flex-shrink: 0;
  }

  .fc .fc-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    padding: 0 14px;
    border-radius: ${radius.md};
    font-size: ${fontSize.body};
    font-weight: 500;
  }

  .fc .fc-button .fc-icon {
    font-size: 18px;
  }

  .fc .fc-button-group > .fc-button:first-child {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }

  .fc .fc-button-group > .fc-button:last-child {
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }

  .fc .fc-col-header-cell-cushion {
    padding: 6px 4px;
    font-size: ${fontSize.sub};
    font-weight: 500;
    color: ${colors.text.secondary};
  }

  /* 이벤트를 바(bar)로 표시 */
  .fc-daygrid-event {
    border: none !important;
    border-radius: 4px !important;
    padding: 2px 4px !important;
    margin: 1px 2px !important;
    font-size: 11px !important;
  }

  /* 드래그 drop 타겟 셀 강조 */
  .fc-highlight {
    background-color: ${colors.brand.tint} !important;
  }

  .fc-daygrid-event-dot {
    display: none;
  }

  .fc-daygrid-day-events {
    padding: 2px 0;
  }

  .fc-daygrid-more-link {
    font-size: 11px;
    font-weight: 600;
    color: ${colors.text.secondary};
  }

  /* 날짜 셀 클릭 가능하도록 */
  .fc-daygrid-day {
    cursor: pointer;

    &:hover {
      background-color: ${colors.background.secondary};
    }
  }

  /* 날짜 셀 패딩 */
  .fc-daygrid-day-frame {
    padding: 4px;
  }

  .fc-daygrid-day-number {
    padding: 4px 8px;
    font-size: 13px;
  }

  ${media.mobile} {
    /* 모바일: 이벤트를 얇은 컬러 바로 표시 (텍스트 숨김) */
    .fc-daygrid-event {
      height: 6px !important;
      min-height: 6px !important;
      padding: 0 !important;
      margin: 1px 2px !important;
      overflow: hidden !important;
    }

    /* display: none이면 화면낭독기가 바의 이름(제목)을 읽지 못한다 — 시각적으로만 숨긴다 */
    .fc-daygrid-event .fc-event-main {
      position: absolute !important;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    /* 모바일: 얇은 바만으로는 건수 구분이 안 되므로 "+N개"로 개수를 알린다 */
    .fc-daygrid-more-link {
      font-size: 10px;
      padding: 0 2px;
    }
  }
`;

const CalendarBody = styled.div`
  flex: 1;
  min-height: 0;
`;

const DayDetailList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const DayDetailItem = styled.li<{ $color: string; $overdue?: boolean }>`
  border-left: 4px solid ${({ $color }) => $color};
  background-color: ${({ $overdue }) => ($overdue ? colors.danger.background : colors.surface.raised)};
  margin-bottom: 8px;
  border-radius: 0 8px 8px 0;
  overflow: hidden;
`;

/* li 전체를 덮는 버튼 — 모바일에서 격자의 6px 이벤트 바 대신 상세로 가는 탭 영역 */
const DayDetailButton = styled.button<{ $overdue?: boolean }>`
  position: relative; /* 안의 VisuallyHidden(absolute) 기준점 */
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 12px 16px;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;

  /* 지난 항목은 눌림 상태에서도 붉은 계열을 유지해야 일반 항목과 구분된다 */
  --day-detail-pressed-bg: ${({ $overdue }) =>
    $overdue ? colors.danger.subtle : colors.background.secondary};

  &:active {
    background-color: var(--day-detail-pressed-bg);
  }

  /* 터치 기기는 탭 후 :hover가 남아 마지막 항목이 계속 강조되므로 실제 호버 기기에만 */
  @media (hover: hover) {
    &:hover {
      background-color: var(--day-detail-pressed-bg);
    }
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: -2px;
  }
`;

/* 누를 수 없는 행(구글 오버레이 이벤트) — 버튼 행과 같은 여백 */
const DayDetailStatic = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
`;

/* 아래 행 요소들은 <button> 안에 들어가므로 phrasing content(span)여야 유효한 HTML이다 —
   블록 배치는 display로 준다 */
const DayDetailBody = styled.span`
  display: block;
  flex: 1;
  min-width: 0;
`;

const DayDetailTitleRow = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

const DayDetailTitle = styled.span`
  display: block;
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: ${colors.text.primary};
`;

const DayDetailDate = styled.span`
  display: block;
  margin: 4px 0 0;
  font-size: 12px;
  color: ${colors.text.secondary};
`;

const DayDetailRecurrenceCaption = styled.span`
  display: block;
  margin: 2px 0 0;
  font-size: 11px;
  color: ${colors.brand.strong};
`;

// eventContent 콜백에서 반복 아이콘 + 제목을 함께 배치하기 위한 래퍼
const EventContentWrapper = styled.span`
  display: flex;
  align-items: center;
  gap: 3px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
`;

const EmptyMessage = styled.p`
  text-align: center;
  color: ${colors.text.tertiary};
  padding: 24px;
  font-size: 14px;
`;

const ViewToggleRow = styled.div`
  display: flex;
  /* 연동 안내 문구가 아래 줄로 내려간다 */
  flex-wrap: wrap;
  align-items: center;
  flex-shrink: 0;
  margin-bottom: 8px;
  padding: 0 4px;
`;

/** 목록의 "남은 일 | 완료"와 같은 모양의 묶음. */
const ViewSwitch = styled.div`
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  background: ${colors.background.secondary};
`;

const ViewButton = styled.button`
  position: relative;
  height: 34px;
  padding: 0 16px;
  border: none;
  border-radius: ${radius.md};
  background: transparent;
  color: ${colors.text.secondary};
  font-size: ${fontSize.sub};
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  /* 보이는 높이는 34px, 누르는 높이는 44px */
  &::after {
    content: "";
    position: absolute;
    inset: -5px 0;
  }

  &:hover {
    color: ${colors.text.primary};
  }

  &[aria-pressed="true"] {
    background: ${colors.surface.raised};
    color: ${colors.brand.strong};
    box-shadow: 0 0 0 0.5px ${colors.border.tertiary};
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 1px;
  }
`;

const AddButton = styled.button`
  width: calc(100% - 32px);
  margin: 12px 16px 8px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1.5px solid ${colors.brand.strong};
  border-radius: 8px;
  background-color: transparent;
  color: ${colors.brand.strong};
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  min-height: 44px;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${colors.brand.tint};
  }

  &:active {
    background-color: color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint});
  }
`;

export {
  CalendarContainer,
  CalendarBody,
  DayDetailList,
  DayDetailItem,
  DayDetailButton,
  DayDetailBody,
  DayDetailStatic,
  DayDetailTitleRow,
  DayDetailTitle,
  DayDetailDate,
  DayDetailRecurrenceCaption,
  EventContentWrapper,
  EmptyMessage,
  ViewToggleRow,
  ViewSwitch,
  ViewButton,
  AddButton,
};
