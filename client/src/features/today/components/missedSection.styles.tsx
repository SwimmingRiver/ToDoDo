import { styled } from "styled-components";
import { colors } from "@/styles/colors";

const List = styled.div`
  display: flex;
  flex-direction: column;
`;

const MoreButton = styled.button`
  display: block;
  margin: 4px 0 0 0;
  padding: 8px 0;
  min-height: 44px;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 13px;
  color: ${colors.text.secondary};
`;

export { List, MoreButton };
