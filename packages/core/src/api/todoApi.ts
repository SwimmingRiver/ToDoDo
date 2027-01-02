import {
  collection,
  addDoc,
  getDoc,
  getDocs,
  getDocsFromServer,
  doc,
  query,
  where,
  writeBatch,
  type Firestore,
  type WriteBatch,
} from "firebase/firestore";
import type { Todo, TodoFields } from "../types/todo";
import { mapDocToTodo } from "./todoDocs";
import { resolveDoneAt } from "../utils/doneAt";

const normalizeOrder = (order: number | undefined): number =>
  typeof order === "number" && !Number.isNaN(order) ? order : Infinity;

/**
 * 목록 조회는 getDocs가 아니라 getDocsFromServer를 쓴다. getDocs는 네트워크가 끊기면 오류 대신
 * 로컬 캐시(앱은 메모리 캐시라 보통 비어 있다)를 성공으로 돌려줘, "할 일이 없어요"로 보인다.
 * 실패를 그대로 던져야 화면이 오류와 다시 시도를 보여줄 수 있다.
 */
export const getTodos = async (db: Firestore, userId: string): Promise<Todo[]> => {
  const q = query(
    collection(db, "todos"),
    where("userId", "==", userId),
    where("archived", "==", false),
  );
  const snapshot = await getDocsFromServer(q);
  return snapshot.docs
    .map((d) => mapDocToTodo(d.id, d.data()))
    .sort((a, b) => normalizeOrder(a.order) - normalizeOrder(b.order));
};

/**
 * 30일 지나 보관된(archived == true) 할 일. 목록의 `완료` 탭을 처음 열 때만 읽는다.
 * getTodos와 같은 모양의 등호 조건 2개라 새 복합 인덱스가 필요 없다. 완료 탭은 완료일
 * 기준으로 정렬하므로 order 정렬은 하지 않는다(웹 client todoApi.getArchivedTodos와 같은 쿼리).
 */
export const getArchivedTodos = async (db: Firestore, userId: string): Promise<Todo[]> => {
  const q = query(
    collection(db, "todos"),
    where("userId", "==", userId),
    where("archived", "==", true),
  );
  const snapshot = await getDocsFromServer(q);
  return snapshot.docs.map((d) => mapDocToTodo(d.id, d.data()));
};

/** 사용자의 Todo 전체를 한 번 읽는다. archived 문서도 포함한다 — 반복 시리즈의 마지막
 *  인스턴스가 archived된 경우 그걸 빼고 계산하면 이미 지난 날짜를 다시 만들어낸다. */
export const fetchAllUserTodos = async (db: Firestore, userId: string): Promise<Todo[]> => {
  const snapshot = await getDocs(query(collection(db, "todos"), where("userId", "==", userId)));
  return snapshot.docs.map((d) => mapDocToTodo(d.id, d.data()));
};

/**
 * 할 일을 만든다. 하위 할 일이면 상위 상태도 다시 계산한다(웹 createChildTodo와 같은 규칙).
 * 그러지 않으면 완료된 상위에 새 하위를 추가해도 상위가 완료로 남는다. 두 쓰기는 한 batch로
 * 묶어 하위만 저장되고 상위가 어긋나는 일을 막는다.
 */
export const createTodo = async (
  db: Firestore,
  userId: string,
  fields: TodoFields,
): Promise<string> => {
  const now = new Date().toISOString();
  const data = {
    ...fields,
    userId,
    status: "todo" as const,
    doneAt: null,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };
  const todos = collection(db, "todos");
  if (!fields.parentId) return (await addDoc(todos, data)).id;

  const docRef = doc(todos);
  const siblings = await fetchChildren(db, userId, fields.parentId);
  const batch = writeBatch(db);
  batch.set(docRef, data);
  await stageParentRecalc(db, batch, fields.parentId, [
    ...siblings,
    mapDocToTodo(docRef.id, data),
  ]);
  await batch.commit();
  return docRef.id;
};

type TodoUpdateFields = Partial<TodoFields> & {
  status?: Todo["status"];
  doneAt?: string | null;
};

export const calcParentStatus = (
  siblings: Todo[],
): { status: Todo["status"]; doneAt: string | null } => {
  const now = new Date().toISOString();
  if (siblings.every((s) => s.status === "done")) {
    return { status: "done", doneAt: now };
  }
  if (siblings.some((s) => s.status === "doing" || s.status === "done")) {
    return { status: "doing", doneAt: null };
  }
  return { status: "todo", doneAt: null };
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
export const planTodoUpdate = (
  id: string,
  fields: TodoUpdateFields,
  allTodos: Todo[],
  now: string,
): TodoWrite[] => {
  const current = allTodos.find((t) => t.id === id);
  // 완료 시각은 저장된 이전 상태로 정한다(resolveDoneAt 참고). 호출부가 넘긴 doneAt은 새로 완료할 때만 쓴다.
  const updates = fields.status
    ? { ...fields, doneAt: resolveDoneAt(current, fields.status, fields.doneAt ?? now) }
    : fields;
  const writes: TodoWrite[] = [{ id, updates }];

  // 상위 done → 하위 전부 done. 이미 완료된 하위는 건드리지 않는다(완료 시각 보존).
  if (fields.status === "done") {
    allTodos
      .filter((t) => t.parentId === id && t.status !== "done")
      .forEach((child) => {
        writes.push({ id: child.id, updates: { status: "done", doneAt: now } });
      });
  }

  // 하위 변경 → 상위 상태 재계산. fields에 parentId가 포함돼 있으면(재부모
  // 지정) 캐시상의 옛 parentId가 아니라 새 parentId를 기준으로 재계산해야
  // 새로 옮겨간 부모의 상태가 갱신된다 — 웹 editTodo는 이미 병합된 todo를
  // 받아 이 문제가 없지만, 여기는 partial fields라 명시적으로 처리한다.
  const parentId = fields.parentId !== undefined ? fields.parentId : (current?.parentId ?? null);
  if (parentId) {
    const updatedTodos = allTodos.map((t) => (t.id === id ? { ...t, ...fields } : t));
    const siblings = updatedTodos.filter((t) => t.parentId === parentId);
    const { status } = calcParentStatus(siblings);
    const parent = allTodos.find((t) => t.id === parentId);
    writes.push({ id: parentId, updates: { status, doneAt: resolveDoneAt(parent, status, now) } });
  }

  return writes;
};

/**
 * planTodoUpdate로 완료 처리한 것을 되돌릴 쓰기를 계산한다("실행 취소"). 함께 완료된 하위와 다시 계산된
 * 상위까지 누르기 직전 상태로 돌린다.
 * @param before 완료를 누르기 직전 목록
 * @param current 지금 목록. 그 사이 지웠거나 상태를 다시 바꾼 할 일은 되돌리지 않는다.
 */
export const planDoneUndo = (id: string, before: Todo[], current: Todo[]): TodoWrite[] => {
  const now = new Date().toISOString();
  const beforeById = new Map(before.map((t) => [t.id, t]));
  const currentById = new Map(current.map((t) => [t.id, t]));
  const previous = beforeById.get(id);
  if (!previous || currentById.get(id)?.status !== "done") return [];

  const writes = planTodoUpdate(id, { status: "done" }, before, now).flatMap<TodoWrite>((done) => {
    const old = beforeById.get(done.id);
    const changed = currentById.get(done.id);
    if (!old || !changed || changed.status !== done.updates.status || changed.status === old.status) return [];
    return [{ id: done.id, updates: { status: old.status, doneAt: old.doneAt ?? null } }];
  });

  // 그 사이 형제가 바뀌었으면 상위의 예전 상태가 더는 맞지 않는다. 지금 하위들로 다시 계산한다.
  const parent = previous.parentId ? currentById.get(previous.parentId) : undefined;
  if (!parent) return writes;
  const siblingsOf = (todos: Todo[]) => todos.filter((t) => t.parentId === parent.id && t.id !== id);
  const siblings = siblingsOf(current);
  const isUnchanged =
    siblings.length === siblingsOf(before).length &&
    siblings.every((t) => beforeById.get(t.id)?.status === t.status);
  if (isUnchanged) return writes;

  const { status } = calcParentStatus([...siblings, previous]);
  return [
    ...writes.filter((write) => write.id !== parent.id),
    { id: parent.id, updates: { status, doneAt: resolveDoneAt(parent, status, now) } },
  ];
};

/** 여러 할 일의 수정을 한 번에 저장한다(전부 성공하거나 전부 실패). */
export const writeTodoUpdates = async (db: Firestore, writes: TodoWrite[]): Promise<void> => {
  const updatedAt = new Date().toISOString();
  const batch = writeBatch(db);
  writes.forEach(({ id, updates }) => {
    batch.update(doc(db, "todos", id), { ...updates, updatedAt });
  });
  await batch.commit();
};

/** @param allTodos 바뀌기 전 목록. 이미 바꾼 목록을 넘기면 함께 완료할 하위를 찾지 못한다. */
export const updateTodo = async (
  db: Firestore,
  id: string,
  fields: TodoUpdateFields,
  allTodos: Todo[],
): Promise<void> => {
  await writeTodoUpdates(db, planTodoUpdate(id, fields, allTodos, new Date().toISOString()));
};

/**
 * rules는 없는 문서의 읽기를 permission-denied로 거부한다. 그 경우만 "상위 없음"으로 봐야
 * 고아 하위(상위가 이미 없는 문서)를 지울 수 있고, 하위 추가도 막히지 않는다. 다른 오류는 그대로 던진다.
 */
const readParent = async (db: Firestore, parentId: string) => {
  try {
    return await getDoc(doc(db, "todos", parentId));
  } catch (error) {
    if ((error as { code?: string }).code === "permission-denied") return null;
    throw error;
  }
};

/** userId 조건이 없으면 rules가 쿼리를 통째로 거부한다(deleteTodo의 하위 조회 주석 참고). */
const fetchChildren = async (db: Firestore, userId: string, parentId: string): Promise<Todo[]> => {
  const snapshot = await getDocs(
    query(collection(db, "todos"), where("userId", "==", userId), where("parentId", "==", parentId)),
  );
  return snapshot.docs.map((d) => mapDocToTodo(d.id, d.data()));
};

/**
 * 하위가 추가·삭제된 뒤의 형제 목록(siblings)으로 상위 상태를 다시 계산해 batch에 담는다.
 * 형제가 0명이면 calcParentStatus([])가 every()의 빈 배열 특성상 "done"을
 * 반환하므로 상위를 건드리지 않는다.
 */
const stageParentRecalc = async (
  db: Firestore,
  batch: WriteBatch,
  parentId: string,
  siblings: Todo[],
): Promise<void> => {
  if (siblings.length === 0) return;

  const parent = await readParent(db, parentId);
  if (!parent?.exists()) return;

  const now = new Date().toISOString();
  const { status } = calcParentStatus(siblings);
  batch.update(doc(db, "todos", parentId), {
    status,
    // 이미 완료된 상위는 처음 완료 시각을 유지한다.
    doneAt: resolveDoneAt(parent.data(), status, now),
    updatedAt: now,
  });
};

export const deleteTodo = async (db: Firestore, userId: string, id: string): Promise<void> => {
  const docRef = doc(db, "todos", id);
  const existing = await getDoc(docRef);
  const parentId = existing.exists() ? ((existing.data().parentId as string | null) ?? null) : null;

  const batch = writeBatch(db);
  batch.delete(docRef);

  if (parentId) {
    const siblings = await fetchChildren(db, userId, parentId);
    await stageParentRecalc(db, batch, parentId, siblings.filter((sibling) => sibling.id !== id));
  } else {
    // 대상이 루트 할 일이면 하위 할 일도 함께 지워야 parentId가 존재하지 않는
    // 문서를 가리키는 고아 문서가 남지 않는다.
    // userId 조건은 필수다: firestore.rules의 read가 resource.data.userId == auth.uid라
    // 이 조건이 없는 쿼리는 결과와 무관하게 permission-denied로 거부된다.
    const childrenSnapshot = await getDocs(
      query(collection(db, "todos"), where("userId", "==", userId), where("parentId", "==", id)),
    );
    childrenSnapshot.docs.forEach((childDoc) => {
      batch.delete(childDoc.ref);
    });
  }

  await batch.commit();
};
