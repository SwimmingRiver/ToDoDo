# stats-proxy

매일 00:10 KST(cron `10 15 * * *`)에 실행되는 크론 전용 Cloudflare Worker입니다. 구독·체험·할 일 지표를 집계해 Firestore `adminStats`에 하루치 스냅샷을 저장하고, Discord로 결과를 알립니다(성공 시 숫자 요약, 실패 시 단계·원인). 운영자 관리자 페이지가 이 스냅샷을 읽습니다.

설계: [docs/superpowers/specs/2026-12-07-admin-stats-design.md](../docs/superpowers/specs/2026-12-07-admin-stats-design.md)

## 시크릿

Worker 시크릿 3개를 **사용자 본인 터미널에서** 등록합니다. 값은 절대 레포에 커밋하지 않습니다.

```bash
cd stats-proxy
# 서비스 계정 JSON 파일 내용을 먼저 클립보드에 복사한 뒤
pbpaste | npx wrangler secret put GOOGLE_SERVICE_ACCOUNT
npx wrangler secret put DISCORD_WEBHOOK_URL
npx wrangler secret put EXCLUDED_UIDS   # 통계에서 뺄 uid, 쉼표 구분 (비워도 동작: 제외 대상 없음)
```

## 첫 배포 순서

시크릿이 없으면 크론이 실패하고, 실패 알림(Discord)도 보내지 못합니다. 그래서 **시크릿을 먼저** 등록합니다.

**세 시크릿을 등록하기 전에는 이 Worker를 포함한 변경을 main에 병합하지 말 것** — CI가 main push마다 배포하므로 시크릿 없이 크론이 켜지고, 실패 알림조차 보낼 수 없습니다.

Worker가 아직 없을 때 `wrangler secret put`은 새 Worker를 만들지 묻습니다. wrangler 4.100 소스(`createDraftWorker`)에서 확인한 동작이며 직접 실행해 본 것은 아니므로, 실제 화면 안내를 따르세요. `y`로 답하면 빈 초안 Worker가 만들어지고, 이후 배포가 코드와 cron을 덮어써도 시크릿은 유지되는 것이 기대 동작입니다.

1. 위 시크릿 3개 등록 (Worker 생성 질문에는 `y`)
2. main 병합 → CI가 `npm run deploy` 실행 (또는 로컬 `npx wrangler deploy`)
3. 다음 00:10 KST 첫 크론이 시크릿과 함께 실행됨

## 로컬 수동 실행

로컬 시크릿은 `stats-proxy/.dev.vars`(`.gitignore`에 포함, 커밋 금지)에 `KEY=value` 형태로 둡니다. `GOOGLE_SERVICE_ACCOUNT`는 JSON을 한 줄로 넣습니다.

```bash
npx wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=10+15+*+*+*"
```

`--test-scheduled`는 항상 실행 시각 기준 "어제"를 대상으로 하므로, 다른 날 다시 실행하면 다른 날짜가 기록됩니다(과거 날짜를 백필할 수 없어요).

- 활성 사용자 지표는 **실행 시점 기준 값**이라 크론 시각과 다를 수 있습니다.
- `trialStarted`는 web(trial source)만 상태와 무관하게 센다. apple·google은 스토어 기록에 "체험으로 시작함" 표지가 없어 `trialing` 상태일 때만 세므로, 그날 시작했지만 이미 해지·전환된 스토어 체험은 누락됩니다(알려진 한계).
- `.dev.vars`에 운영 자격 증명(서비스 계정·Discord 웹훅)을 넣으면 **실제 운영 데이터에 기록**되고 실제 알림이 갑니다. 주의하세요.

## 무료 플랜 CPU 10ms 한계

Workers 무료 플랜은 요청당 CPU 시간이 10ms입니다. 데이터가 늘어 초과하면 크론이 중단됩니다. 대응은 유료 플랜(CPU 한도 상향) 전환, 또는 집계를 여러 크론/단계로 분할하는 것입니다.

## 실패 확인

- Discord 알림이 1차 신호입니다. 성공하면 매일 00:10 KST 직후 숫자 요약이, 실패하면 단계·원인이 옵니다. **아무 메시지도 안 왔다면** 크론이 아예 돌지 않았거나 CPU 한도로 중단된 것입니다.
- Workers Logs(observability, Workers & Pages > tododo-stats-proxy > Logs)에 `console.error`가 남습니다.
- Cron Events는 "실행됐다"만 보여 주고 실패 여부는 알려 주지 않습니다(실패해도 throw하지 않으므로 성공으로 기록됨).
- 관리자 페이지에서 해당 날짜가 비어 있으면 그날 크론이 실패한 것입니다. CPU 한도로 중단된 경우까지 잡아 주는 최후의 안전망입니다.
