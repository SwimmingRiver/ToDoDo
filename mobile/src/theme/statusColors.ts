import { lightTokens } from "@tododo/core/dist/theme/index.js";

/** 할 일 상태 색(할 일=회색, 진행 중=초록, 완료=보라). 값은 core 색상표에 있다. */
export const statusColors = lightTokens.status;

export type Status = keyof typeof statusColors;

export const getStatusColor = (status: Status) => statusColors[status];
