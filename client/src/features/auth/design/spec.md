# 로그인 페이지 디자인 스펙

**현재 구현: 레이아웃 A "도도 중심"(2026-12-06 사용자 확정, #291).**
이전의 "카드 + 상단 4px 브랜드 악센트 바 + 민트 배경" 안은 이 안으로 대체되어 더 이상 쓰지 않는다
(이력은 git log 참고).

관련 파일:
- `client/src/features/auth/pages/loginPage.tsx`, `loginPage.styles.tsx`
- `client/src/assets/dodo.webp` — 도도 그림(256px, 배경 투명). 원본 `mobile/assets/splash-icon.png`(1024px)에서
  부리 위 크림색 1px 선만 지운 것(그 외 픽셀은 원본 그대로).
- `client/src/features/landing/components/ctaButtons.tsx` — "로그인 없이 체험하기" 문구 기준
- 앱 `mobile/src/screens/LoginScreen.tsx`는 같은 기준으로 따로 맞춘다(게스트 링크는 웹에만).

---

## 왜 바꿨나

- 랜딩·게스트 헤더에는 도도 로고가 있는데, 로그인 버튼을 누르면 카드 안 "ToDoDo" 글자만 남아
  브랜드가 끊겨 보였다.
- 2026-12-28 00:00 KST에 웹 Apple 로그인이 자동으로 열린다(`isAppleLoginOpen`). 진입 버튼이
  "Google로 …"라고 말하면 그 뒤로 어긋나므로, 진입 버튼은 로그인 수단을 말하지 않게 했다.

---

## 화면 구조

카드 없이 화면 가운데에 세로 한 줄. 최대 폭 360px, 배경은 `background.primary`.

```
            (도도 그림 128px, 모바일 112px, alt="")
                     ToDoDo                      ← h1, text.primary
           오늘 할 일, 도도랑 가볍게 끝내요          ← text.secondary
        [ 오류 메시지 (있을 때만) ]                ← danger.text / danger.background
        [ G  Google로 로그인            ]          ← 360×46
        [   Apple로 로그인             ]          ← Google과 같은 크기·같은 열 (12-28부터)
   이전에 Google로 가입했다면 Google로 로그인해 주세요.   ← Apple 공개 뒤에만
   로그인할 때는 이름과 이메일만 받아요. 메일이나 캘린더는 보지 않아요.
                 로그인 없이 체험하기               ← /guest 링크, brand.strong + 밑줄
```

- 도도 그림은 장식이라 `alt=""`. 바로 아래 h1이 서비스 이름을 말한다.
- **다크 모드에서만 도도 뒤에 흰 둥근 사각**(`DodoFrame`, 모서리 22%, 안쪽 여백 10px)을 깐다. 원본 아트에서
  얼굴은 투명이라 다크 바탕에선 얼굴이 배경색으로 비치기 때문이다. 얼굴이 외곽선으로 닫혀 있지 않아
  (입선이 목에 닿지 않고 턱 아래가 바깥과 이어짐) 그림을 채우는 대신 배경을 깔기로 했다(2026-12-06 사용자 결정).
  모양은 헤더 로고(`logo.png`: 흰 둥근 사각 안 초록 도도)와 같은 비율로 맞췄다. 흰색은 그림의 흰 날개와 한 색이어야
  해서 토큰이 아닌 고정 `#ffffff`. 라이트는 배경 없음이라 모습이 바뀌지 않는다. 앱은 라이트 고정이라 필요 없다.
- 내용이 화면보다 길면(작은 폰 가로 등) 위가 잘리지 않게 `min-height: 100dvh` + 세로 패딩으로 스크롤된다.
- 안내문은 `word-break: keep-all` + `text-wrap: balance`. 좁은 폭에서 단어 중간이나 마지막 한 단어만
  다음 줄로 떨어지지 않게 한다.

---

## 진입 버튼 문구

| 위치 | 문구 |
|---|---|
| 랜딩 CTA (`ctaButtons.tsx`) | 시작하기 |
| 게스트 배너 (`guestBanner.tsx`) | 로그인하기 |
| 게스트 헤더 (`guestHeader.tsx`) | 로그인 |
| 로그인 화면 게스트 링크 | 로그인 없이 체험하기 (랜딩 보조 버튼과 같음) |

로그인 화면 안의 Google 버튼 레이블 "Google로 로그인", Apple 버튼 "Apple로 로그인"은 그대로다.

---

## 지킬 조건

- **Apple 버튼 동등 노출(App Store 가이드라인 4.8)**: Apple 버튼은 Google 버튼과 크기·위치가 같다.
  `AppleButton`은 `styled(GoogleButton)`이라 크기가 자동으로 같다.
- **Google 버튼 색**: 로고 SVG 색만 Google 브랜딩 고정값이다. 버튼 바탕·테두리·글자는 토큰을 쓴다.
  포커스 링(`:focus-visible`, `brand.strong` outline)은 버튼 바깥에 그려지므로 가이드라인과 충돌하지 않는다.
- **Apple 버튼 색**: 검정 바탕 + 흰 글자 고정. 다크 모드 배경(#121212)과 경계가 약한 건 알려진 점이고,
  이전 카드 안(카드 배경 동일)과 같은 조건이다.
- **색은 토큰만**: `brand.fill`은 글자에 쓰지 않는다(흰 배경 3.39:1, AA 미달). 소개말·안내문은
  `text.secondary`, 게스트 링크는 `brand.strong`.
- **문구는 해요체.**

### 대비 실측 (2026-12-06)

| 요소 | 라이트 | 다크 |
|---|---|---|
| 소개말·안내문 (`text.secondary`) | 6.05:1 | 8.29:1 |
| 게스트 링크 (`brand.strong`) | 6.20:1 | 9.10:1 |

---

## 상태

- 인증 확인 중: 아무것도 그리지 않는다(`useAuth().loading`이면 `null`).
- 로그인 중: Google 버튼 글자가 "로그인 중..."으로 바뀌고 두 버튼 모두 `disabled`.
- 오류: 소개말과 버튼 사이에 `ErrorMessage`. 이미 다른 방법으로 가입한 이메일, 팝업 차단, 그 밖의 오류를 구분한다.
- 이미 로그인됨: `/today`로 보낸다.
