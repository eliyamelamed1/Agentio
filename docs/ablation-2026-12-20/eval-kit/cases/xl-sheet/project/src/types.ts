// The values of a spreadsheet.

export type ErrorCode = '#CYCLE' | '#DIV/0' | '#NAME' | '#PARSE' | '#REF' | '#VALUE';
export type CellError = { error: ErrorCode };
/** What a cell holds once computed. `null` is an empty cell. */
export type Value = number | string | boolean | null | CellError;

export const isError = (v: Value): v is CellError => typeof v === 'object' && v !== null;
