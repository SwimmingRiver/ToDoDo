/** 날짜 칩 라벨. 상대어(word)가 있으면 앞에 붙이고, until이면 "마감 · "을 붙인다. */
export declare const formatDateLabel: (date: Date, word?: string, until?: boolean) => string;
/** 시간 칩 라벨. 12시간제 "오후 3:00" 형식. until이면 날짜 칩처럼 "마감 · "을 붙인다. */
export declare const formatTimeLabel: (hour: number, minute: number, until?: boolean) => string;
/** 반복 칩 라벨. */
export declare const formatRecurrenceLabel: (r: {
    type: "daily";
} | {
    type: "weekly";
    weekdays?: number[];
    word?: "\uD3C9\uC77C" | "\uC8FC\uB9D0";
} | {
    type: "monthly";
    monthDay?: number;
}) => string;
