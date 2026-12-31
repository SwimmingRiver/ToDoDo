import { styled } from "styled-components";
import { segmentGroup, segmentItem } from "@/shared/ui/segment";
import { Select } from "@/shared/ui/field";

/** 좁은 화면에선 탭 줄과 select가 두 줄로 wrap된다. */
const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
`;

const TabList = styled.div`
  ${segmentGroup}
  flex: 1 1 280px;
`;

const TabButton = styled.button`
  ${segmentItem}
  flex: 1;
`;

const ProjectSelect = styled(Select)`
  flex: 0 1 220px;
  min-width: 160px;
`;

export { Bar, TabList, TabButton, ProjectSelect };
