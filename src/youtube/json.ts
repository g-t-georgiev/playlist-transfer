/** Reads YouTube's undocumented answers without trusting their shape. */

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The value at `path`, or undefined where anything on the way is missing. */
export const at = (value: unknown, ...path: (string | number)[]): unknown =>
  path.reduce<unknown>((current, key) => (isObject(current) ? current[key] : undefined), value);

export const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const asText = (value: unknown): string => (typeof value === "string" ? value : "");

/** Every value stored under `key`, at any depth, in document order. */
export function findAll(value: unknown, key: string): unknown[] {
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([name, child]) => [
    ...(name === key ? [child] : []),
    ...findAll(child, key),
  ]);
}

/** YouTube's older text objects: `{ simpleText }` or `{ runs: [{ text }] }`. */
export const runsText = (value: unknown): string =>
  asText(at(value, "simpleText")) ||
  asArray(at(value, "runs"))
    .map((run) => asText(at(run, "text")))
    .join("");
