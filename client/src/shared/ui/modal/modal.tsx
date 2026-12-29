import { useId } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  ModalBackground,
  ModalContainer,
  ModalHeader,
  ModalTitle,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  ModalSubmitButton,
} from "./modal.styles";

const Modal = ({
  title,
  children,
  isOpen,
  setIsOpen,
  disabled,
  submitLabel = "저장",
}: {
  title: string;
  children: React.ReactNode;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  disabled?: boolean;
  /** 만들 때는 "추가", 고칠 때는 "저장"(앱과 같은 용어). */
  submitLabel?: "추가" | "저장";
}) => {
  const titleId = useId();
  if (!isOpen) return null;
  const handleClose = () => {
    setIsOpen(false);
  };
  return createPortal(
    <>
      <ModalBackground onClick={handleClose}>
        <ModalContainer role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
          <ModalHeader>
            <ModalTitle id={titleId}>{title}</ModalTitle>
            <ModalCloseButton onClick={handleClose} aria-label="모달 닫기">
              <X size={20} />
            </ModalCloseButton>
          </ModalHeader>
          <ModalBody>{children}</ModalBody>
          <ModalFooter>
            <ModalSubmitButton type="submit" form="todo-form" disabled={disabled}>{submitLabel}</ModalSubmitButton>
          </ModalFooter>
        </ModalContainer>
      </ModalBackground>
    </>,
    document.body
  );
};

export default Modal;
