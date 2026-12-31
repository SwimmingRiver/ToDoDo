import { type Firestore } from "firebase/firestore";
import type { Todo, TodoFields } from "../types/todo";
/**
 * 목록 조회는 getDocs가 아니라 getDocsFromServer를 쓴다. getDocs는 네트워크가 끊기면 오류 대신
 * 로컬 캐시(앱은 메모리 캐시라 보통 비어 있다)를 성공으로 돌려줘, "할 일이 없어요"로 보인다.
 * 실패를 그대로 던져야 화면이 오류와 다시 시도를 보여줄 수 있다.
 */
export declare const getTodos: (db: Firestore, userId: string) => Promise<Todo[]>;
/**
 * 30일 지나 보관된(archived == true) 할 일. 목록의 `완료` 탭을 처음 열 때만 읽는다.
 * getTodos와 같은 모양의 등호 조건 2개라 새 복합 인덱스가 필요 없다. 완료 탭은 완료일
 * 기준으로 정렬하므로 order 정렬은 하지 않는다(웹 client todoApi.getArchivedTodos와 같은 쿼리).
 */
export declare const getArchivedTodos: (db: Firestore, userId: string) => Promise<Todo[]>;
/** 사용자의 Todo 전체를 한 번 읽는다. archived 문서도 포함한다 — 반복 시리즈의 마지막
 *  인스턴스가 archived된 경우 그걸 빼고 계산하면 이미 지난 날짜를 다시 만들어낸다. */
export declare const fetchAllUserTodos: (db: Firestore, userId: string) => Promise<Todo[]>;
/**
 * 할 일을 만든다. 하위 할 일이면 상위 상태도 다시 계산한다(웹 createChildTodo와 같은 규칙).
 * 그러지 않으면 완료된 상위에 새 하위를 추가해도 상위가 완료로 남는다. 두 쓰기는 한 batch로
 * 묶어 하위만 저장되고 상위가 어긋나는 일을 막는다.
 */
export declare const createTodo: (db: Firestore, userId: string, fields: TodoFields) => Promise<string>;
type TodoUpdateFields = Partial<TodoFields> & {
    status?: Todo["status"];
    doneAt?: string | null;
};
export declare const calcParentStatus: (siblings: Todo[]) => {
    status: Todo["status"];
    doneAt: string | null;
};
export interface TodoWrite {
    id: string;
    updates: TodoUpdateFields;
}
/**
 * 할 일 하나를 고칠 때 함께 바뀌는 문서(하위 전부 완료, 상위 상태 재계산)까지 계산한다.
 * 저장(updateTodo)과 앱의 즉시 화면 반영이 같은 결과를 쓰도록 순수 함수로 둔다 — 따로
 * 계산하면 화면에 먼저 보인 상태와 저장된 상태가 어긋난다.
 *
 * 웹(client/src/features/todo/api/todoApi.ts의 editTodo)과 동일한 부모-자식
 * 캐스케이드다. 이게 없으면 모바일에서 부모만 done으로 바꿔도 자식은 그대로 남아,
 * 30일 아카이빙 스윕이 미완료 자식을 놓치는 문제가 생긴다.
 */
export declare const planTodoUpdate: (id: string, fields: TodoUpdateFields, allTodos: Todo[], now: string) => TodoWrite[];
/**
 * planTodoUpdate로 완료 처리한 것을 되돌릴 쓰기를 계산한다("실행 취소"). 함께 완료된 하위와 다시 계산된
 * 상위까지 누르기 직전 상태로 돌린다.
 * @param before 완료를 누르기 직전 목록
 * @param current 지금 목록. 그 사이 지웠거나 상태를 다시 바꾼 할 일은 되돌리지 않는다.
 */
export declare const planDoneUndo: (id: string, before: Todo[], current: Todo[]) => TodoWrite[];
/** 여러 할 일의 수정을 한 번에 저장한다(전부 성공하거나 전부 실패). */
export declare const writeTodoUpdates: (db: Firestore, writes: TodoWrite[]) => Promise<void>;
/** @param allTodos 바뀌기 전 목록. 이미 바꾼 목록을 넘기면 함께 완료할 하위를 찾지 못한다. */
export declare const updateTodo: (db: Firestore, id: string, fields: TodoUpdateFields, allTodos: Todo[]) => Promise<void>;
export declare const deleteTodo: (db: Firestore, userId: string, id: string) => Promise<void>;
export {};
