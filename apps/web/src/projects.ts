import type { ProjectInput, ProjectUpdate } from "@cash-scout/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useMemo } from "react";
import { api, unwrap } from "./api";

const projects = api.books[":bookId"].projects;
export type ProjectList = InferResponseType<typeof projects.$get, 200>;
export type Project = ProjectList["projects"][number];
export type ProjectDetail = InferResponseType<(typeof projects)[":id"]["$get"], 200>;

// Under the journal's key: a project is read through the journal's entries, so
// every change of the journal reloads it, and the book's events do the same.
const key = (bookId: string) => ["books", bookId, "journal", "projects"] as const;

/** The projects of a book, with their number of entries and their net amount. */
export function useProjects(bookId: string) {
  return useQuery({
    queryKey: [...key(bookId), "list"],
    queryFn: () => unwrap(projects.$get({ param: { bookId } })),
  });
}

/** The labelled entries added up by set of labels, sub-category and budget month. */
export function useLabelGrid(bookId: string) {
  return useQuery({
    queryKey: [...key(bookId), "grid"],
    queryFn: () => unwrap(projects.grid.$get({ param: { bookId } })),
  });
}

/** One project, with its entries added up by sub-category and month. */
export function useProject(bookId: string, id: string | undefined) {
  return useQuery({
    queryKey: [...key(bookId), "detail", id],
    queryFn: () => unwrap(projects[":id"].$get({ param: { bookId, id: id! } })),
    enabled: id !== undefined,
  });
}

export type ProjectChange =
  | { action: "create"; body: ProjectInput }
  | { action: "update"; id: string; body: ProjectUpdate }
  | { action: "delete"; id: string };

/** Changes to the projects; they are reloaded after each, and the journal with them. */
export function useProjectChange(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: ProjectChange) => {
      const param = { bookId };
      switch (change.action) {
        case "create":
          return unwrap(projects.$post({ param, json: change.body }));
        case "update":
          return unwrap(
            projects[":id"].$patch({ param: { ...param, id: change.id }, json: change.body }),
          );
        case "delete":
          return unwrap(projects[":id"].$delete({ param: { ...param, id: change.id } }));
      }
    },
    // Not awaited: a page closes once its change is saved, without waiting for the reload.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId, "journal"] });
    },
  });
}

/**
 * The projects to choose from, as options of a list: the open ones, and the
 * archived ones an entry already has (`keep`).
 */
export function useProjectOptions(
  bookId: string,
  keep: readonly (string | null | undefined)[] = [],
) {
  const list = useProjects(bookId);
  const kept = keep.join();
  return useMemo(
    () =>
      (list.data?.projects ?? [])
        .filter((p) => !p.archived || kept.split(",").includes(p.id))
        .map((p) => ({ value: p.id, label: p.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [list.data, kept],
  );
}
