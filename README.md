# ToDoDo

계획만 세우고 못 지키는 사람을 위한, 오늘 끝내기 할 일 앱입니다. 못 끝낸 일은 오늘로 옮겨 다시 시작할 수 있어요.

![해야 할 일, 오늘 안에 끝내기 — ToDoDo 오늘 화면과 마스코트 도도](client/public/og-card.png)

- **웹**: https://tododo-app.com
- **로그인 없이 체험**: https://tododo-app.com/guest
- **iPhone**: [App Store에서 받기](https://apps.apple.com/kr/app/id6839237131)

## 할 수 있는 것

| 기능 | 설명 | 요금 |
| --- | --- | --- |
| 오늘 | 오늘 할 일과 진행률을 보고, 놓친 일을 오늘로 옮겨요 | 무료 |
| 목록·보드·캘린더 | 같은 할 일을 세 가지 방식으로 봐요 (보드는 웹만) | 무료 |
| 반복 할 일 | 반복 규칙과 종료일을 정해요 | 무료 |
| 마감 알림 | 마감 전에 푸시 알림을 보내요 | 무료 |
| AI 할 일 플랜 | 목표를 적으면 실행 단계와 날짜로 나눠 제안해요 | 프리미엄 |
| 구글 캘린더 연동 | 할 일을 구글 캘린더로 보내고, 구글 일정을 함께 봐요 | 프리미엄 |
| 완료 통계 | 완료율, 연속 달성일, 우선순위 분포를 봐요 | 프리미엄 |

## 구조

웹과 앱이 Firebase(Auth, Firestore)를 직접 사용합니다. 비밀 키나 외부 API가 필요한 일만 Cloudflare Workers가 맡습니다.

```mermaid
flowchart LR
  web["client<br/>React 웹"] --> firebase[("Firebase<br/>Auth · Firestore")]
  app["mobile<br/>React Native 앱"] --> firebase
  web --> workers["*-proxy<br/>Cloudflare Workers"]
  app --> workers
  workers --> firebase
  workers --> external["Anthropic · Google Calendar<br/>Paddle · App Store · FCM"]
```

| 폴더 | 역할 |
| --- | --- |
| `client/` | 웹. React, TypeScript, Vite, TanStack Query, styled-components |
| `mobile/` | iOS 앱. React Native, Expo |
| `packages/core/` | 웹과 앱이 함께 쓰는 도메인 로직(반복, 상태 계산, 캘린더 동기화 규칙) |
| `packages/worker-auth/` | Workers가 함께 쓰는 인증 코드 |
| `ai-proxy/` | AI 할 일 플랜 |
| `billing-proxy/` | 결제와 구독 |
| `calendar-proxy/` | 구글 캘린더 연동 |
| `reminder-proxy/` | 마감 알림 발송 |
| `feedback-proxy/` | 의견 보내기 |
| `stats-proxy/` | 운영 통계 집계 |
| `firestore.rules` | 사용자별 데이터 접근 규칙 |

`server/`와 `docker-compose.yml`은 로컬 실험용이며 실제 서비스에 쓰이지 않습니다.

## 만들면서 푼 문제

- **반복 할 일이 두 개씩 생기는 문제**: 탭이나 기기를 여러 개 열어 두면 같은 날짜의 할 일이 겹쳐 생길 수 있었습니다. 문서 ID를 "반복 ID + 날짜"로 고정해, 동시에 만들어도 하나로 합쳐집니다. 규칙은 [반복 할 일 데이터 모델](docs/data-model/recurring-todos.md)에 정리했습니다.
- **날짜가 하루 어긋나는 문제**: 마감은 UTC로 저장하므로 문자열을 그대로 자르면 한국에서 날짜가 달라질 수 있습니다. 날짜를 비교할 때는 현지 시간으로 바꿔 계산합니다.

## 웹 실행하기

Node.js 20.19 이상의 20.x 또는 22.12 이상과 Firebase 프로젝트가 필요합니다.

```bash
cd client
npm ci
cp .env.example .env   # VITE_FIREBASE_* 7개를 채웁니다
npm run dev
```

AI 플랜, 결제, 캘린더 연동 같은 기능은 해당 Worker 주소를 `.env`에 넣어야 동작합니다.

```bash
npm test        # 단위 테스트
npm run lint
npm run build
```

## 의견

버그나 제안은 [Issues](https://github.com/SwimmingRiver/ToDoDo/issues)나 앱의 "의견 보내기"로 알려 주세요.
