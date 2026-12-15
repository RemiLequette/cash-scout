import { yearMonths, yearOf, positionOf, yearBounds, yearMonth } from "@cash-scout/domain";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "./api";

/**
 * The first month of the book's year, 1 for January. The book is read with the
 * same key as the book page, so it is fetched once.
 */
export function useYearStart(bookId: string): number {
  const book = useQuery({
    queryKey: ["books", bookId],
    queryFn: () => unwrap(api.books[":bookId"].$get({ param: { bookId } })),
  });
  return book.data?.yearStartMonth ?? 1;
}

export { yearBounds, yearMonth, yearMonths, yearOf, positionOf };

/** "2026" for a year beginning in January, "2026-2027" for one that runs over two calendar years. */
export function yearLabel(year: number, start: number): string {
  return start === 1 ? String(year) : `${year}-${year + 1}`;
}

/** The calendar month, 1 to 12, of the `position`th month of a year. */
export function calendarMonth(position: number, start: number): number {
  return ((start + position - 2) % 12) + 1;
}
