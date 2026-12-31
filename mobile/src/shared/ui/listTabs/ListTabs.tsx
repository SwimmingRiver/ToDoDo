import { SegmentedControl } from "../segmentedControl/SegmentedControl";

export type ListTab = "active" | "done";

const TABS: readonly { value: ListTab; label: string }[] = [
  { value: "active", label: "남은 일" },
  { value: "done", label: "완료" },
];

interface ListTabsProps {
  tab: ListTab;
  onChange: (tab: ListTab) => void;
}

/**
 * 목록 상단 `남은 일 | 완료` 전환(웹 listTabs.tsx와 같은 이름). "진행 중"이라 하지 않는
 * 이유: 할 일 상태의 진행 중(doing)과 뜻이 달라서다.
 */
export const ListTabs = ({ tab, onChange }: ListTabsProps) => (
  <SegmentedControl options={TABS} value={tab} onChange={onChange} testIDPrefix="list-tab" />
);
