import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, unwrap } from "./api";
import { today } from "./journal";

const endpoint = api.books[":bookId"]["net-worth"].$get;
/** What a book owns and owes at the end of each period. */
export type NetWorthData = InferResponseType<typeof endpoint, 200>;

/**
 * The net worth: the months of `year`, or every year when null. Under a key of
 * its own, which every change to the book's figures reloads (see sync.ts).
 */
export function useNetWorth(bookId: string, year: number | null) {
  const now = today();
  return useQuery({
    queryKey: ["books", bookId, "net-worth", year, now],
    queryFn: () =>
      unwrap(
        endpoint({
          param: { bookId },
          query: { today: now, ...(year === null ? {} : { year: String(year) }) },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}
