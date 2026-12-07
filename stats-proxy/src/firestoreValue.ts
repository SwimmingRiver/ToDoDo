// billing-proxy/src/entitlementStore.ts에서 읽기 전용으로 복사(패키지 간 공유 안 함).
export interface FirestoreValue {
  stringValue?: string;
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

export const fromFirestoreValue = (value: FirestoreValue): unknown => {
  if (typeof value.stringValue === "string") return value.stringValue;
  if (typeof value.booleanValue === "boolean") return value.booleanValue;
  if (typeof value.integerValue === "string") return Number(value.integerValue);
  if (value.mapValue) {
    return Object.fromEntries(
      Object.entries(value.mapValue.fields ?? {}).map(([key, child]) => [key, fromFirestoreValue(child)]),
    );
  }
  return null;
};
