/** Joins class names, dropping falsy entries. */
export const cx = (...names: Array<string | false | null | undefined>): string =>
    names.filter((name): name is string => typeof name === "string" && name !== "").join(" ");
