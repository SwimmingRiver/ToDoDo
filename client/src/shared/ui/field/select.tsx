import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { ChevronDown } from "lucide-react";
import { NativeSelect, SelectArrow, SelectWrapper, type FieldSize } from "./field.styles";

interface SelectProps extends ComponentPropsWithoutRef<"select"> {
  fieldSize?: FieldSize;
}

/**
 * 크롬의 기본 화살표는 padding을 무시하고 오른쪽 테두리에 붙는다(실측). 기본 화살표를
 * 숨기고 직접 그려, 글자 왼쪽 여백과 화살표 오른쪽 여백을 같게 맞춘다.
 * className은 바깥 상자에 붙는다 — styled(Select)로 폭·배치를 바꾸면 화살표가 함께 따라온다.
 */
const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ fieldSize = "md", className, children, ...rest }, ref) => (
    <SelectWrapper className={className}>
      <NativeSelect ref={ref} $size={fieldSize} {...rest}>
        {children}
      </NativeSelect>
      <SelectArrow $size={fieldSize} aria-hidden="true">
        <ChevronDown size={16} />
      </SelectArrow>
    </SelectWrapper>
  ),
);
Select.displayName = "Select";

export default Select;
