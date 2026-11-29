import { ActionIcon, Group, Text, Tooltip } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api, unwrap } from "./api";

/** How long a refusal stays beside the buttons. */
const MESSAGE_MS = 6000;

/**
 * Undo and redo of the user's own last changes in the book, from the header or
 * with Ctrl+Z and Ctrl+Y (Ctrl+Shift+Z). In a field, the keys keep undoing the
 * typing, as the browser does.
 */
export function UndoButtons({ bookId, role }: { bookId: string; role: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string>();
  const counts = useQuery({
    enabled: role !== "viewer",
    queryKey: ["books", bookId, "undo"],
    queryFn: () => unwrap(api.books[":bookId"].undo.$get({ param: { bookId } })),
  });
  const apply = useMutation({
    mutationFn: (direction: "undo" | "redo") =>
      unwrap(
        direction === "undo"
          ? api.books[":bookId"].undo.$post({ param: { bookId } })
          : api.books[":bookId"].redo.$post({ param: { bookId } }),
      ),
    onSuccess: () => setMessage(undefined),
    onError: (error) =>
      setMessage(
        error instanceof ApiError && error.status === 409 ? t("undo.conflict") : error.message,
      ),
    // Any part of the book may have changed back.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["books", bookId] }),
  });
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const canUndo = (counts.data?.undo ?? 0) > 0 && !apply.isPending;
  const canRedo = (counts.data?.redo ?? 0) > 0 && !apply.isPending;
  const undo = () => canUndo && apply.mutate("undo");
  const redo = () => canRedo && apply.mutate("redo");
  useHotkeys([
    ["mod+Z", undo],
    ["mod+Y", redo],
    ["mod+shift+Z", redo],
  ]);

  // A viewer changes nothing: no buttons.
  if (role === "viewer") return null;
  return (
    <Group gap={4} wrap="nowrap">
      {message && (
        <Text size="xs" c="red" maw={260} lineClamp={2}>
          {message}
        </Text>
      )}
      <Tooltip label={t("undo.undoKeys")}>
        <ActionIcon variant="subtle" aria-label={t("undo.undo")} disabled={!canUndo} onClick={undo}>
          ↶
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t("undo.redoKeys")}>
        <ActionIcon variant="subtle" aria-label={t("undo.redo")} disabled={!canRedo} onClick={redo}>
          ↷
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}
