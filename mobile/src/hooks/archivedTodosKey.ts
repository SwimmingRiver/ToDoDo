/**
 * 보관분 쿼리 키의 앞부분(무효화용). 실제 키는 `[...ARCHIVED_TODOS_KEY, uid]`.
 *
 * - 일부러 ["todos"] 밖에 둔다: 할 일을 고치는 훅들은 모두 ["todos", uid]를 무효화하는데,
 *   그 아래 두면 완료 탭을 다시 열 때마다 쌓이기만 하는 보관 문서 전체를 다시 읽는다.
 *   보관분이 실제로 바뀌는 경로(앱 진입 스윕 written > 0, 반복 시리즈 삭제)에서만 무효화한다.
 * - uid를 키에 넣는다: 로그아웃은 signOut에서 캐시를 비우지만, 계정이 섞일 여지를 아예 없앤다.
 *
 * firebase를 끌어오지 않도록 훅과 분리했다(스윕·삭제 훅이 키만 import한다).
 * 웹 client/src/features/todo/hooks/useGetArchivedTodos.ts와 같은 규칙.
 */
export const ARCHIVED_TODOS_KEY = ["archivedTodos"] as const;
