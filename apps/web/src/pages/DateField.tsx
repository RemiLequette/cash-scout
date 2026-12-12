import { Button, Group, TextInput, type TextInputProps } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { today } from "../journal";

/** The day before `date` ("2026-12-12" gives "2026-12-11"). */
function dayBefore(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

type Props = Omit<TextInputProps, "type" | "onChange" | "value"> & {
  value: string;
  onChange: (date: string) => void;
};

/** A date input with shortcuts to set it to yesterday or today. */
export function DateField({ value, onChange, ...input }: Props) {
  const { t } = useTranslation();
  const now = today();
  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      <TextInput
        {...input}
        type="date"
        style={{ flex: 1 }}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
      <Button
        variant={value === dayBefore(now) ? "light" : "default"}
        onClick={() => onChange(dayBefore(now))}
      >
        {t("journal.yesterday")}
      </Button>
      <Button variant={value === now ? "light" : "default"} onClick={() => onChange(now)}>
        {t("journal.today")}
      </Button>
    </Group>
  );
}
