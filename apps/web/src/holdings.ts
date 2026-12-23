import type {
  AllocationInput,
  AllocationUpdate,
  AssumptionsUpdate,
  HoldingInput,
  HoldingUpdate,
  ValuationInput,
  ValuationUpdate,
} from "@cash-scout/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, unwrap } from "./api";
import { today } from "./journal";

const holdings = api.books[":bookId"].holdings;
export type Holding = InferResponseType<typeof holdings.$get, 200>[number];
export type HoldingDetail = InferResponseType<(typeof holdings)[":id"]["$get"], 200>;
export type Valuation = HoldingDetail["valuations"][number];
export type Flow = HoldingDetail["flows"][number];
export type Allocation = InferResponseType<typeof holdings.allocations.$get, 200>[number];
export type Returns = InferResponseType<typeof holdings.returns.$get, 200>;
export type HoldingReturns = Returns["holdings"][number];

/** The holdings of a book as they stand at `date`: last value, value of the day, due or not. */
export function useHoldings(bookId: string, date: string) {
  return useQuery({
    queryKey: ["books", bookId, "holdings", "list", date],
    queryFn: () => unwrap(holdings.$get({ param: { bookId }, query: { date } })),
  });
}

/** A holding's valuations and the journal entries of its categories. */
export function useHolding(bookId: string, id: string | undefined) {
  return useQuery({
    queryKey: ["books", bookId, "holdings", "detail", id],
    queryFn: () => unwrap(holdings[":id"].$get({ param: { bookId, id: id! } })),
    enabled: id !== undefined,
  });
}

/** What each holding returned, as known today. */
export function useReturns(bookId: string) {
  const now = today();
  return useQuery({
    queryKey: ["books", bookId, "holdings", "returns", now],
    queryFn: () => unwrap(holdings.returns.$get({ param: { bookId }, query: { today: now } })),
  });
}

export function useAllocations(bookId: string) {
  return useQuery({
    queryKey: ["books", bookId, "holdings", "allocations"],
    queryFn: () => unwrap(holdings.allocations.$get({ param: { bookId } })),
  });
}

export type HoldingChange =
  | { action: "create"; body: HoldingInput }
  | { action: "update"; id: string; body: HoldingUpdate }
  | { action: "archive"; id: string; archived: boolean; version: number }
  | { action: "delete"; id: string }
  | { action: "assumptions"; id: string; body: AssumptionsUpdate }
  | { action: "createValuation"; id: string; body: ValuationInput }
  | { action: "updateValuation"; id: string; valuationId: string; body: ValuationUpdate }
  | { action: "deleteValuation"; id: string; valuationId: string }
  | { action: "createAllocation"; body: AllocationInput }
  | { action: "updateAllocation"; id: string; body: AllocationUpdate }
  | { action: "deleteAllocation"; id: string };

/**
 * Changes to the holdings, their valuations and their allocated categories; they
 * are reloaded after each, and the loans too, which a holding links to.
 */
export function useHoldingChange(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: HoldingChange) => {
      const param = { bookId };
      switch (change.action) {
        case "create":
          return unwrap(holdings.$post({ param, json: change.body }));
        case "update":
          return unwrap(
            holdings[":id"].$patch({ param: { ...param, id: change.id }, json: change.body }),
          );
        case "archive":
          return unwrap(
            holdings[":id"].archive.$post({
              param: { ...param, id: change.id },
              json: { archived: change.archived, version: change.version },
            }),
          );
        case "delete":
          return unwrap(holdings[":id"].$delete({ param: { ...param, id: change.id } }));
        case "assumptions":
          return unwrap(
            holdings[":id"].assumptions.$put({
              param: { ...param, id: change.id },
              json: change.body,
            }),
          );
        case "createValuation":
          return unwrap(
            holdings[":id"].valuations.$post({
              param: { ...param, id: change.id },
              json: change.body,
            }),
          );
        case "updateValuation":
          return unwrap(
            holdings[":id"].valuations[":valuationId"].$patch({
              param: { ...param, id: change.id, valuationId: change.valuationId },
              json: change.body,
            }),
          );
        case "deleteValuation":
          return unwrap(
            holdings[":id"].valuations[":valuationId"].$delete({
              param: { ...param, id: change.id, valuationId: change.valuationId },
            }),
          );
        case "createAllocation":
          return unwrap(holdings.allocations.$post({ param, json: change.body }));
        case "updateAllocation":
          return unwrap(
            holdings.allocations[":id"].$patch({
              param: { ...param, id: change.id },
              json: change.body,
            }),
          );
        case "deleteAllocation":
          return unwrap(
            holdings.allocations[":id"].$delete({ param: { ...param, id: change.id } }),
          );
      }
    },
    // Not awaited: a page closes once its change is saved, without waiting for
    // the reload, where a deleted holding would show as not found.
    onSettled: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["books", bookId, "holdings"] }),
        queryClient.invalidateQueries({ queryKey: ["books", bookId, "loans"] }),
      ]);
    },
  });
}
