import { describe, expect } from "vitest";
import { test, fc } from "@fast-check/vitest";
import { paginate } from "../../../api/http/pagination.js";
import type { Paginated } from "../../../api/http/pagination.js";

type Row = { id: number };

const rows = (n: number, offset: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: offset + i }));

// Arbitrary: 1-5 pages of 0-3 rows each; every non-last page carries
// nextPageStart pointing past its rows, the last one is isLastPage.
const pagesArb = fc
  .array(fc.integer({ min: 0, max: 3 }), { minLength: 1, maxLength: 5 })
  .map((sizes) => {
    let cursor = 0;
    const allButLast = sizes.slice(0, -1).map((size) => {
      const page: Paginated<Row> = {
        values: rows(size, cursor),
        isLastPage: false,
        // An empty page still advances the cursor past itself, like the
        // server does (nextPageStart is a batch cursor, not an offset by
        // row count).
        nextPageStart: cursor + Math.max(size, 1),
      };
      cursor += Math.max(size, 1);
      return page;
    });
    const last = sizes.at(-1)!;
    return [
      ...allButLast,
      {
        values: rows(last, cursor),
        isLastPage: true,
        nextPageStart: cursor + Math.max(last, 1),
      },
    ];
  });

describe("paginate (property)", () => {
  test.prop([pagesArb])(
    "emits every row in order, with one call per page",
    async (pages) => {
      const expected = pages.flatMap((p) => p.values.map((r) => r.id));
      const calls: Array<{ limit: number; start: number }> = [];
      const queue = [...pages];
      const out: number[] = [];
      for await (const row of paginate<Row>(async (window) => {
        calls.push(window);
        const next = queue.shift();
        expect(next, "unexpected extra page request").toBeDefined();
        return next as Paginated<Row>;
      })) {
        out.push(row.id);
      }
      expect(out).toEqual(expected);
      // One request per page: start 0, then every staged page's
      // nextPageStart except the last page's (never requested).
      expect(calls).toEqual([
        { limit: 100, start: 0 },
        ...pages
          .slice(0, -1)
          .map((p) => ({ limit: 100, start: p.nextPageStart! })),
      ]);
    },
  );
});
