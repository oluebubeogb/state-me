/** A configured label used mid-sentence: lower-cased unless it is an acronym such as "LGA" or "LGAs". */
export const inSentence = (s: string) => (/^[A-Z0-9]{2,}s?$/.test(s.trim()) ? s : s.toLowerCase());
