import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  ModalBackground,
  ModalContainer,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  ModalSubmitButton,
} from "./modal.styles";

const Modal = ({
  children,
  isOpen,
  setIsOpen,
  disabled,
  submitLabel = "저장",
}: {
  children: React.ReactNode;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  disabled?: boolean;
  /** 만들 때는 "추가", 고칠 때는 "저장"(앱과 같은 용어). */
  submitLabel?: "추가" | "저장";
}) => {
  if (!isOpen) return null;
  const handleClose = () => {
    setIsOpen(false);
  };
  return createPortal(
    <>
      <ModalBackground onClick={handleClose}>
        <ModalContainer role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
          <ModalHeader>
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
