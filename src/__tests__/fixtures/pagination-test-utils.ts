import { expect, vi } from "vitest";
import type { Paginated } from "../../api/http/pagination.js";

export type Row = { id: number };

export function page(
  rows: Row[],
  extra: Partial<Paginated<Row>> = {},
): Paginated<Row> {
  return { values: rows, isLastPage: true, ...extra };
}

export function fetcherOf(pages: Paginated<Row>[]) {
  const calls: Array<{ limit: number; start: number }> = [];
  const fetchPage = vi.fn(
    async ({ limit, start }: { limit: number; start: number }) => {
      calls.push({ limit, start });
      const next = pages.shift();
      // The expect fails the test when the caller requests more pages than
      // it staged; it does not narrow the shift's undefined, so the return
      // below asserts the result of that expectation.
      expect(next, "unexpected extra page request").toBeDefined();
      return next as Paginated<Row>;
    },
  );
  return { fetchPage, calls };
}

export async function collect(gen: AsyncGenerator<Row>): Promise<Row[]> {
  const rows: Row[] = [];
  for await (const row of gen) {
    rows.push(row);
  }
  return rows;
}

export const rows = (n: number, offset = 0): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: offset + i }));
