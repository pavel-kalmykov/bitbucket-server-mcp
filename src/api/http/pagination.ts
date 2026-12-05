import { z } from "zod";
import { logger } from "../../logging.js";

const paginatedSchema = z.object({
  values: z.array(z.record(z.string(), z.unknown())),
  isLastPage: z.boolean(),
  size: z.number().optional(),
  limit: z.number().optional(),
  start: z.number().optional(),
  nextPageStart: z.number().optional(),
});

// Fallback bar for off-spec pages: any body whose values is an array.
const loosePageSchema = z.object({
  values: z.array(z.unknown()),
});

export type Paginated<T = Record<string, unknown>> = {
  values: T[];
  isLastPage: boolean;
  size?: number;
  limit?: number;
  start?: number;
  nextPageStart?: number;
};

export function validatePaginated<T = Record<string, unknown>>(
  data: unknown,
  context: string,
): Paginated<T> {
  const result = paginatedSchema.safeParse(data);
  if (result.success) {
    // The envelope is schema-validated; the row type is the endpoint's
    // contract, which no runtime schema here can check.
    return { ...result.data, values: result.data.values as unknown as T[] };
  }
  logger.warn(
    `Unexpected paginated response in ${context}`,
    z.flattenError(result.error),
  );
  if (loosePageSchema.safeParse(data).success) {
    // The page is off-spec but usable; return it as-is so callers keep
    // any fields beyond the envelope.
    return data as Paginated<T>;
  }
  throw new Error(`Invalid paginated response from ${context}`);
}

/**
 * Walks every page of a paginated list, yielding one row at a time.
 *
 * The fetcher receives the page window ({@link limit} and {@link start}) and
 * returns one validated page. Spread it into the list call's own params:
 *
 * ```ts
 * for await (const pr of paginate(
 *   (page) => bb.pullRequests.list({ repository: "r", state: "OPEN", ...page }),
 * )) { ... }
 * ```
 *
 * Offset pagination does not produce a consistent snapshot: rows inserted or
 * removed while walking shift every later page. Client-side filters (a list
 * that post-filters rows in memory) can yield empty pages; that is not an
 * end condition. Search results are not supported: their envelope carries
 * `nextStart`, not `nextPageStart`.
 *
 * A `break` inside the loop closes the generator and no further requests
 * are made.
 */
export async function* paginate<T>(
  fetchPage: (page: { limit: number; start: number }) => Promise<Paginated<T>>,
  options?: PaginateOptions,
): AsyncGenerator<T> {
  const limit = options?.pageSize ?? DEFAULT_PAGE_SIZE;
  let start = options?.initialStart ?? 0;
  do {
    const page = await fetchPage({ limit, start });
    yield* page.values;
    if (page.isLastPage) return;
    const next = page.nextPageStart;
    if (next == null || next <= start) {
      throw new Error(
        `Paginated list from the server gave no way to progress: ` +
          `isLastPage=${String(page.isLastPage)} nextPageStart=${String(next)} ` +
          `after start=${start}`,
      );
    }
    start = next;
  } while (true);
}

export interface PaginateOptions {
  /** Page size sent to every request. Defaults to 100. */
  pageSize?: number;
  /** Cursor of the first request. Defaults to 0. */
  initialStart?: number;
}

const DEFAULT_PAGE_SIZE = 100;
