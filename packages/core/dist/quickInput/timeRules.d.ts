import type { Rule } from "./types";
/**
 * 시 값을 24시간제로 바꾼다. 인식하지 않는 값(0시, 오전 12시, 범위 밖)은 null.
 * 접두어 없음: 1~6시는 오후, 7~11시는 오전, 12시는 정오, 13~23은 24시간제 그대로.
 */
export declare const to24Hour: (prefix: string | undefined, hour: number) => number | null;
export declare const timeRules: Rule[];
