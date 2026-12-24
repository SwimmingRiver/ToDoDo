import { css, styled } from "styled-components";
import { colors } from "@/styles/colors";
import { radius } from "@/styles/radius";
import { nativeDateInputReset } from "@/styles/nativeDateInput";

/** md: 폼의 기본 칸, sm: 한 줄에 여러 칸을 두거나 목록 위에 놓는 좁은 칸(36px). */
export type FieldSize = "md" | "sm";

/** 입력 칸·선택 칸·여러 줄 칸이 함께 쓰는 테두리·배경·포커스. 크기는 각 칸이 정한다. */
export const fieldBox = css`
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  border: 1px solid ${colors.border.secondary};
  border-radius: ${radius.md};
  background-color: ${colors.background.primary};
  color: ${colors.text.primary};
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &::placeholder {
    color: ${colors.text.tertiary};
  }

  &:focus {
    border-color: ${colors.brand.strong};
    box-shadow: 0 0 0 3px color-mix(in srgb, ${colors.brand.strong} 12%, transparent);
  }

  &:disabled {
    background-color: ${colors.background.secondary};
    color: ${colors.text.tertiary};
    opacity: 1;
    cursor: not-allowed;
  }
`;

export const Input = styled.input<{ $size?: FieldSize }>`
  ${fieldBox}
  ${({ $size = "md" }) => ($size === "sm" ? "height: 36px; padding: 0 10px;" : "padding: 12px 14px;")}

  &[type="datetime-local"],
  &[type="date"],
  &[type="time"] {
    ${nativeDateInputReset}
  }
`;

export const SelectWrapper = styled.div`
  position: relative;
  display: flex;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
`;

export const NativeSelect = styled.select<{ $size: FieldSize }>`
  ${fieldBox}
  appearance: none;
  cursor: pointer;
  text-overflow: ellipsis;
  ${({ $size }) => ($size === "sm" ? "height: 36px; padding: 0 30px 0 10px;" : "padding: 12px 40px 12px 14px;")}
`;

export const SelectArrow = styled.span<{ $size: FieldSize }>`
  position: absolute;
  top: 50%;
  right: ${({ $size }) => ($size === "sm" ? "10px" : "14px")};
  display: flex;
  transform: translateY(-50%);
  color: ${colors.text.secondary};
  pointer-events: none;
`;
