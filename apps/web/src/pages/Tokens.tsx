import {
  ActionIcon,
  Alert,
  Button,
  CopyButton,
  Group,
  Stack,
  Table,
  TextInput,
} from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { api, unwrap } from "../api";
import { DataTable } from "../table";

const KEY = ["tokens"];

/** The user's access tokens, for assistants reading their books (online help: Assistant). */
export function Tokens() {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [name, setName] = useState("");
  /** The secret of the token just made: shown here once, never again. */
  const [secret, setSecret] = useState<string>();

  const tokens = useQuery({ queryKey: KEY, queryFn: () => unwrap(api.tokens.$get()) });
  const refresh = () => client.invalidateQueries({ queryKey: KEY });

  const create = useMutation({
    mutationFn: () => unwrap(api.tokens.$post({ json: { name } })),
    onSuccess: (made) => {
      setSecret(made.token);
      setName("");
      void refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => unwrap(api.tokens[":id"].$delete({ param: { id } })),
    onSuccess: refresh,
  });

  const date = (value: string | null) =>
    value ? new Date(value).toLocaleDateString(i18n.language) : t("tokens.never");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) create.mutate();
  }

  const error = create.error ?? revoke.error ?? tokens.error;

  return (
    <Stack>
      {error && <Alert color="red">{t("common.error", { message: error.message })}</Alert>}
      {secret && (
        <Group wrap="nowrap" align="flex-end">
          <TextInput
            label={t("tokens.secret")}
            value={secret}
            readOnly
            style={{ flex: 1 }}
            onFocus={(e) => e.currentTarget.select()}
          />
          <CopyButton value={secret}>
            {({ copied, copy }) => (
              <Button variant="default" onClick={copy}>
                {copied ? t("tokens.copied") : t("tokens.copy")}
              </Button>
            )}
          </CopyButton>
        </Group>
      )}
      <form onSubmit={submit}>
        <Group align="flex-end" wrap="nowrap">
          <TextInput
            label={t("tokens.name")}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.currentTarget.value)}
            style={{ flex: 1 }}
          />
          <Button type="submit" loading={create.isPending} disabled={!name.trim()}>
            {t("common.create")}
          </Button>
        </Group>
      </form>
      {tokens.data && tokens.data.length > 0 && (
        <DataTable minWidth={420}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("tokens.name")}</Table.Th>
              <Table.Th>{t("tokens.created")}</Table.Th>
              <Table.Th>{t("tokens.lastUsed")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {tokens.data.map((token) => (
              <Table.Tr key={token.id}>
                <Table.Td>{token.name}</Table.Td>
                <Table.Td>{date(token.createdAt)}</Table.Td>
                <Table.Td>{date(token.lastUsedAt)}</Table.Td>
                <Table.Td>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label={t("tokens.revoke")}
                    title={t("tokens.revoke")}
                    loading={revoke.isPending && revoke.variables === token.id}
                    onClick={() => revoke.mutate(token.id)}
                  >
                    ×
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </DataTable>
      )}
    </Stack>
  );
}
