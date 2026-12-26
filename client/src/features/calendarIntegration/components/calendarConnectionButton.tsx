import { useState } from "react";
import { useToast } from "@/shared";
import { useGetTodos } from "@/features/todo";
import type { Todo } from "@/features/todo";
import { useIsPremium, usePremiumCta, PremiumGate, PremiumLockedNotice } from "@/features/entitlement";
import {
  useCalendarIntegrationStatus,
  useConnectCalendar,
  useDisconnectCalendar,
} from "../hooks";
import { auth } from "@/shared/lib/firebase";
import { loadSnapshot, findOrphanGoogleEventIds } from "../hooks/syncSnapshot";
import { Wrapper, ConnectButton, DisconnectButton, RevokedNotice, UnverifiedAppNotice } from "./calendarConnectionButton.styles";
import { PREMIUM_TRIAL_HINT } from "@/features/billing/config";

const UNVERIFIED_NOTICE_ID = "calendar-unverified-app-notice";

const CalendarConnectionButton = () => {
  const { isPremium, isLoading: isEntitlementLoading } = useIsPremium();
  const { data: integration } = useCalendarIntegrationStatus();
  const { connect } = useConnectCalendar();
  const { disconnect } = useDisconnectCalendar();
  const { data: todos } = useGetTodos();
  const premiumCta = usePremiumCta("구글 캘린더 연동 기능");
  const toast = useToast();
  const [isPending, setIsPending] = useState(false);

  const handleConnect = async () => {
    if (isPending) return;
    setIsPending(true);
    try {
      await connect();
      // 성공 시 connect()가 window.location.href로 페이지를 이동시키므로
      // setIsPending(false)를 여기서 호출할 필요가 없다(언마운트됨).
    } catch (error) {
      console.error("구글 캘린더 연동 시작 실패:", error);
      toast.error("연동 실패", "구글 캘린더 연동을 시작하지 못했어요. 잠시 후 다시 시도해주세요");
      setIsPending(false);
    }
  };

  const handleDisconnect = async () => {
    if (isPending) return;
    setIsPending(true);
    try {
      const todosWithEvent = (todos ?? [])
        .filter((t: Todo): t is Todo & { googleEventId: string } => !!t.googleEventId)
        .map((t) => ({ id: t.id, googleEventId: t.googleEventId }));
      // Todo는 지워졌는데 이벤트 삭제가 실패해 스냅샷에만 남은 고아 이벤트도 같이
      // 보낸다 — 해제 후 스냅샷이 비워지면 이 기록은 영영 사라지기 때문이다.
      const uid = auth.currentUser?.uid;
      const orphanGoogleEventIds = uid
        ? findOrphanGoogleEventIds(loadSnapshot(uid), todosWithEvent.map((t) => t.googleEventId))
        : [];
      const { allDeleted } = await disconnect(todosWithEvent, orphanGoogleEventIds);
      if (allDeleted) {
        toast.success("연동 해제 완료", "구글 캘린더 연동이 해제됐어요");
      } else {
        toast.error(
          "일부 일정이 남아 있어요",
          "연동은 해제했지만 일부 일정이 구글 캘린더에 남아 있을 수 있어요. 구글 캘린더에서 직접 삭제해주세요",
        );
      }
    } catch (error) {
      console.error("구글 캘린더 연동 해제 실패:", error);
      toast.error("연동 해제 실패", "잠시 후 다시 시도해주세요");
    } finally {
      setIsPending(false);
    }
  };

  const unlockedContent = !integration?.connected ? (
    <>
      <Wrapper>
        <ConnectButton
          onClick={handleConnect}
          disabled={isPending}
          aria-describedby={UNVERIFIED_NOTICE_ID}
        >
          구글 캘린더 연동
        </ConnectButton>
      </Wrapper>
      {/* 임시 안내: Google OAuth 검증을 통과하면 경고 화면이 사라지므로 이 문구도 지운다. */}
      <UnverifiedAppNotice id={UNVERIFIED_NOTICE_ID}>
        구글 검증을 준비하고 있어서 &quot;확인되지 않은 앱&quot; 화면이 나올 수 있어요. ToDoDo는 기본
        캘린더의 일정을 보여주고, 할 일을 추가하고 관리하는 데만 권한을 써요.
      </UnverifiedAppNotice>
    </>
  ) : (
    <Wrapper>
      {integration.status === "revoked" && (
        <RevokedNotice>연동이 끊겼어요. 다시 연결해주세요</RevokedNotice>
      )}
      <DisconnectButton onClick={handleDisconnect} disabled={isPending}>
        연동 해제
      </DisconnectButton>
    </Wrapper>
  );

  return (
    <PremiumGate
      isPremium={isPremium}
      isLoading={isEntitlementLoading}
      fallback={
        <Wrapper>
          <PremiumLockedNotice
            compact
            title="구글 캘린더 연동 (프리미엄)"
            description={`할 일을 구글 캘린더로 보내려면 프리미엄 구독이 필요해요.${PREMIUM_TRIAL_HINT}`}
            ctaLabel={premiumCta.ctaLabel}
            onCtaClick={premiumCta.onCtaClick}
          />
        </Wrapper>
      }
    >
      {unlockedContent}
    </PremiumGate>
  );
};

export default CalendarConnectionButton;
