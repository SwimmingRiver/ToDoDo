const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]/.test(ch);

/** i 위치가 단어 시작인가: 앞 글자가 한글·영문·숫자가 아니어야 한다. */
export const isWordStart = (text: string, i: number): boolean =>
  i <= 0 || !isWordChar(text[i - 1]);

/** end(배타적 끝 인덱스)가 단어 끝인가: 뒤 글자가 한글·영문·숫자가 아니어야 한다. */
export const isWordEnd = (text: string, end: number): boolean =>
  end >= text.length || !isWordChar(text[end]);

/** 일치 뒤에 조사 "에"가 단독으로 붙어 있으면 "에" 뒤로 끝을 옮긴다. */
export const absorbParticle = (text: string, end: number): number =>
  text[end] === "에" && isWordEnd(text, end + 1) ? end + 1 : end;
