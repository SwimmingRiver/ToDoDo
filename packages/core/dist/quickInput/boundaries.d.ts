/** i 위치가 단어 시작인가: 앞 글자가 한글·영문·숫자가 아니어야 한다. */
export declare const isWordStart: (text: string, i: number) => boolean;
/** end(배타적 끝 인덱스)가 단어 끝인가: 뒤 글자가 한글·영문·숫자가 아니어야 한다. */
export declare const isWordEnd: (text: string, end: number) => boolean;
/** 일치 뒤에 조사 "에"가 단독으로 붙어 있으면 "에" 뒤로 끝을 옮긴다. */
export declare const absorbParticle: (text: string, end: number) => number;
