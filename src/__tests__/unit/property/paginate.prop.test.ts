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
    return sizes.map((size, i) => {
      const isLast = i === sizes.length - 1;
      const page: Paginated<Row> = {
        values: rows(size, cursor),
        isLastPage: isLast,
        // An empty non-last page still advances the cursor past itself,
        // like the server does (nextPageStart is a batch cursor, not an
        // offset by row count).
        // eslint-disable-next-line no-restricted-syntax -- oracle: this arithmetic IS the property under test
        ...(isLast ? {} : { nextPageStart: cursor + Math.max(size, 1) }),
      };
      // eslint-disable-next-line no-restricted-syntax -- oracle: this arithmetic IS the property under test
      cursor = isLast ? cursor : cursor + Math.max(size, 1);
      return page;
    });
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
        // eslint-disable-next-line no-restricted-syntax -- assertion via helper: fail loudly on an unexpected extra page request
        if (!next) throw new Error("unexpected extra page request");
        return next;
      })) {
        out.push(row.id);
      }
      expect(out).toEqual(expected);
      const expectedStarts: number[] = [];
      let cursor = 0;
      for (let i = 0; i < pages.length; i++) {
        expectedStarts.push(cursor);
        // eslint-disable-next-line no-restricted-syntax -- oracle: this arithmetic IS the property under test
        if (i < pages.length - 1) {
          cursor += Math.max(pages[i].values.length, 1);
        }
      }
      expect(calls).toEqual(
        expectedStarts.map((start) => ({ limit: 100, start })),
      );
    },
  );
});
