# stats-proxy

매일 00:10 KST(cron `10 15 * * *`)에 실행되는 크론 전용 Cloudflare Worker입니다. 구독·체험·할 일 지표를 집계해 Firestore `adminStats`에 하루치 스냅샷을 저장하고, 실패하면 Discord로 알립니다. 운영자 관리자 페이지가 이 스냅샷을 읽습니다.

설계: [docs/superpowers/specs/2026-12-07-admin-stats-design.md](../docs/superpowers/specs/2026-12-07-admin-stats-design.md)

## 시크릿

Worker 시크릿 3개를 **사용자 본인 터미널에서** 등록합니다. 값은 절대 레포에 커밋하지 않습니다.

```bash
cd stats-proxy
# 서비스 계정 JSON 파일 내용을 먼저 클립보드에 복사한 뒤
pbpaste | npx wrangler secret put GOOGLE_SERVICE_ACCOUNT
npx wrangler secret put DISCORD_WEBHOOK_URL
npx wrangler secret put EXCLUDED_UIDS   # 통계에서 뺄 uid, 쉼표 구분
```

## 첫 배포 순서

시크릿이 없으면 크론이 실패하고, 실패 알림(Discord)도 보내지 못합니다. 그래서 **시크릿을 먼저** 등록합니다.

`wrangler secret put`은 Worker가 아직 없으면 "Worker를 새로 만들고 시크릿을 추가할까요?"라고 묻고(wrangler 4.100 확인), `y`로 답하면 빈 초안 Worker를 만들어 시크릿을 붙입니다. 이후 배포가 코드와 cron을 덮어써도 시크릿은 유지됩니다.

1. 위 시크릿 3개 등록 (Worker 생성 질문에는 `y`)
2. main 병합 → CI가 `npm run deploy` 실행 (또는 로컬 `npx wrangler deploy`)
3. 다음 00:10 KST 첫 크론이 시크릿과 함께 실행됨

## 로컬 수동 실행

```bash
npx wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=10+15+*+*+*"
```

- 활성 사용자 지표는 **실행 시점 기준 값**이라 크론 시각과 다를 수 있습니다.
- 운영 시크릿으로 로컬 실행하면 **실제 운영 데이터에 기록**됩니다. 주의하세요.

## 무료 플랜 CPU 10ms 한계

Workers 무료 플랜은 요청당 CPU 시간이 10ms입니다. 데이터가 늘어 초과하면 크론이 중단됩니다. 대응은 유료 플랜(CPU 한도 상향) 전환, 또는 집계를 여러 크론/단계로 분할하는 것입니다.

## 실패 확인

- Discord 알림 (실패 시 전송)
- Cloudflare 대시보드의 Cron Events / 로그 (Workers & Pages > tododo-stats-proxy)
- 관리자 페이지에서 해당 날짜가 비어 있으면 그날 크론이 실패한 것
