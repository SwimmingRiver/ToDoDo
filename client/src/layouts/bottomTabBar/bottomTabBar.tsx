import { Sun, ListTodo, CalendarDays } from "lucide-react";
import { useNavItemActive } from "@/layouts/navActive";
import { TabNavLink, TabBarContainer } from "./bottomTabBar.styles";

const TAB_ITEMS = [
  { path: "/today", icon: Sun, label: "오늘" },
  { path: "/todo", icon: ListTodo, label: "목록" },
  { path: "/calendar", icon: CalendarDays, label: "캘린더" },
] as const;

const BottomTabBar = () => {
  const isActive = useNavItemActive();
  return (
    <TabBarContainer role="navigation" aria-label="하단 탭 메뉴">
      {TAB_ITEMS.map(({ path, icon: Icon, label }) => (
        <TabNavLink
          key={path}
          to={path}
          aria-label={label}
          className={isActive(path) ? "active" : undefined}
          aria-current={isActive(path) ? "page" : undefined}
        >
          <Icon size={20} />
          <span>{label}</span>
        </TabNavLink>
      ))}
    </TabBarContainer>
  );
};

export default BottomTabBar;
