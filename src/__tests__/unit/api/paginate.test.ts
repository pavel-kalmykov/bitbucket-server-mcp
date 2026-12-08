import { describe, test, expect, vi } from "vitest";
import { paginate } from "../../../api/http/pagination.js";
import type { Paginated } from "../../../api/http/pagination.js";
import {
  type Row,
  collect,
  fetcherOf,
  page,
  rows,
} from "../../fixtures/pagination-test-utils.js";

describe("paginate (decision table)", () => {
  test("table 1: isLastPage true without nextPageStart emits and stops", async () => {
    const { fetchPage, calls } = fetcherOf([page(rows(2))]);
    const out = await collect(paginate(fetchPage));
    expect(out.map((r) => r.id)).toEqual([0, 1]);
    expect(calls).toEqual([{ limit: 100, start: 0 }]);
  });

  test("table 2: isLastPage true with nextPageStart still stops", async () => {
    const { fetchPage, calls } = fetcherOf([
      page(rows(1), { nextPageStart: 1 }),
    ]);
    const out = await collect(paginate(fetchPage));
    expect(out.map((r) => r.id)).toEqual([0]);
    expect(calls).toEqual([{ limit: 100, start: 0 }]);
  });

  test("table 3: isLastPage false with forward cursor walks to the end", async () => {
    const { fetchPage, calls } = fetcherOf([
      page(rows(2), { isLastPage: false, nextPageStart: 2 }),
      page(rows(2, 2)),
    ]);
    const out = await collect(paginate(fetchPage));
    expect(out.map((r) => r.id)).toEqual([0, 1, 2, 3]);
    expect(calls).toEqual([
      { limit: 100, start: 0 },
      { limit: 100, start: 2 },
    ]);
  });

  test("table 4: isLastPage false with non-forward cursor throws after emitting", async () => {
    const { fetchPage } = fetcherOf([
      page(rows(1), { isLastPage: false, nextPageStart: 0 }),
    ]);
    await expect(collect(paginate(fetchPage))).rejects.toThrow(
      /no way to progress/,
    );
  });

  test("table 5: isLastPage false without nextPageStart throws after emitting", async () => {
    const { fetchPage } = fetcherOf([page(rows(1), { isLastPage: false })]);
    await expect(collect(paginate(fetchPage))).rejects.toThrow(
      /no way to progress/,
    );
  });

  test("table 6: off-spec page without isLastPage throws after emitting", async () => {
    const offSpec = { values: rows(1) } as unknown as Paginated<Row>;
    const { fetchPage } = fetcherOf([offSpec]);
    await expect(collect(paginate(fetchPage))).rejects.toThrow(
      /no way to progress/,
    );
  });

  test("table 7: empty non-last page keeps walking", async () => {
    const { fetchPage, calls } = fetcherOf([
      page([], { isLastPage: false, nextPageStart: 100 }),
      page(rows(1, 100)),
    ]);
    const out = await collect(paginate(fetchPage));
    expect(out.map((r) => r.id)).toEqual([100]);
    expect(calls).toEqual([
      { limit: 100, start: 0 },
      { limit: 100, start: 100 },
    ]);
  });
});

describe("paginate (window options)", () => {
  test("initialStart starts the first request at that cursor", async () => {
    const { fetchPage, calls } = fetcherOf([page(rows(1, 5))]);
    const out = await collect(paginate(fetchPage, { initialStart: 5 }));
    expect(out.map((r) => r.id)).toEqual([5]);
    expect(calls).toEqual([{ limit: 100, start: 5 }]);
  });

  test("pageSize is sent on every request", async () => {
    const { fetchPage, calls } = fetcherOf([
      page(rows(2), { isLastPage: false, nextPageStart: 2 }),
      page(rows(2, 2)),
    ]);
    await collect(paginate(fetchPage, { pageSize: 2 }));
    expect(calls).toEqual([
      { limit: 2, start: 0 },
      { limit: 2, start: 2 },
    ]);
  });
});

describe("paginate (generator semantics)", () => {
  test("break after k rows makes no further requests", async () => {
    const { fetchPage, calls } = fetcherOf([
      page(rows(2), { isLastPage: false, nextPageStart: 2 }),
      page(rows(2, 2)),
    ]);
    const out: Row[] = [];
    for await (const row of paginate(fetchPage)) {
      out.push(row);
      // break is the behavior under test: closing the generator after the
      // first row must issue no further page request.
      break;
    }
    expect(out.map((r) => r.id)).toEqual([0]);
    expect(calls).toEqual([{ limit: 100, start: 0 }]);
  });

  test("a fetcher rejection on page k propagates after earlier pages", async () => {
    const seen: number[] = [];
    const fetchPage = vi
      .fn<(page: { limit: number; start: number }) => Promise<Paginated<Row>>>()
      .mockResolvedValueOnce(
        page(rows(2), { isLastPage: false, nextPageStart: 2 }),
      )
      .mockRejectedValueOnce(new Error("boom"));
    const gen = paginate(fetchPage);
    await expect(async () => {
      for await (const row of gen) {
        seen.push(row.id);
      }
    }).rejects.toThrow("boom");
    expect(seen).toEqual([0, 1]);
  });
});
