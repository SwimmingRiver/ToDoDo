import { useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import useDialogKeyboard from "@/shared/hooks/useDialogKeyboard";
import {
  CloseButton,
  Overlay,
  Panel,
  PanelContent,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "./todoDetail.styles";

interface DetailPanelProps {
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/** 상세 패널의 틀. 불러오는 중·실패·본문이 같은 틀을 써서 밀려 들어오는 동작이 한 번만 보인다. */
const DetailPanel = ({ onClose, children, footer }: DetailPanelProps) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(panelRef, true, onClose);

  return (
    <>
      <Overlay onClick={onClose} />
      <Panel ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <PanelHeader>
          <PanelTitle id={titleId}>할 일 상세</PanelTitle>
          <CloseButton type="button" onClick={onClose} aria-label="닫기">
            <X size={20} />
          </CloseButton>
        </PanelHeader>
        <PanelContent>{children}</PanelContent>
        {footer && <PanelFooter>{footer}</PanelFooter>}
      </Panel>
    </>
  );
};

export default DetailPanel;
