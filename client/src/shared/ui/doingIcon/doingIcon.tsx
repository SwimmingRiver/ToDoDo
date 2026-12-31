interface DoingIconProps {
  size?: number;
  color?: string;
}

/**
 * "진행 중"을 뜻하는 반쯤 찬 원. 목록의 상태 링과 같은 모양이고 lucide에는 없다.
 * lucide의 Loader는 "불러오는 중"으로 읽혀 상태 표시에 쓰지 않는다.
 */
const DoingIcon = ({ size = 18, color = "currentColor" }: DoingIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a10 10 0 0 1 0 20z" fill={color} stroke="none" />
  </svg>
);

export default DoingIcon;
