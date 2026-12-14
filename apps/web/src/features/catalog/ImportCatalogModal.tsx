import {
  tableLabel,
  type CatalogImportPreview,
  type CatalogImportResult,
  type CatalogRowDiff,
  type CatalogTable,
  CATALOG_TABLES,
} from "@cabinet-planner/shared";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  FileButton,
  Group,
  List,
  Modal,
  ScrollArea,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { errorMessage } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import { useApplyImport, useImportPreview } from "./api";
import {
  changeText,
  defaultTicked,
  selectionOf,
  tick,
  tickedCount,
  type Ticked,
} from "./importSelection";

const STATUS = {
  new: { color: "green", label: "New" },
  changed: { color: "blue", label: "Changed" },
  same: { color: "gray", label: "Same" },
  error: { color: "red", label: "Can't import" },
} as const;

/**
 * Import a catalog ZIP from the export: pick the file, see what it would add or change, tick
 * the rows to apply. Nothing is deleted; changed rows are only updated when ticked.
 */
export function ImportCatalogModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const previewing = useImportPreview();
  const applying = useApplyImport();
  const [preview, setPreview] = useState<CatalogImportPreview | null>(null);
  const [ticked, setTicked] = useState<Ticked | null>(null);
  const [result, setResult] = useState<CatalogImportResult | null>(null);

  const reset = () => {
    setPreview(null);
    setTicked(null);
    setResult(null);
    previewing.reset();
    applying.reset();
  };
  const close = () => {
    reset();
    onClose();
  };

  const pick = (file: File | null) => {
    if (!file) return;
    reset();
    previewing.mutate(file, {
      onSuccess: (p) => {
        setPreview(p);
        setTicked(defaultTicked(p));
      },
    });
  };

  const apply = () => {
    if (!preview || !ticked) return;
    applying.mutate(
      { token: preview.token, selection: selectionOf(ticked) },
      {
        onSuccess: (r) => {
          setResult(r);
          notifications.show({ color: "green", message: "Catalog imported" });
        },
      },
    );
  };

  const chooseFile = (label: string, variant = "filled") => (
    <FileButton onChange={pick} accept=".zip,application/zip">
      {(props) => (
        <Button {...props} variant={variant} loading={previewing.isPending}>
          {label}
        </Button>
      )}
    </FileButton>
  );

  return (
    <Modal opened={opened} onClose={close} title="Import catalog" size="xl">
      {result ? (
        <ImportResult result={result} onClose={close} />
      ) : preview && ticked ? (
        <Stack>
          <Text size="sm" c="dimmed">
            Exported {formatDateTime(preview.exportedAt)}. Tick the rows to apply: new rows are
            ticked, changed ones aren&apos;t, so the catalog keeps its own values unless you choose
            the file&apos;s. Nothing is deleted.
          </Text>
          <ScrollArea.Autosize mah="60vh" offsetScrollbars>
            <Stack gap="lg">
              {CATALOG_TABLES.map((table) => (
                <TableSection
                  key={table}
                  table={table}
                  rows={preview[table]}
                  ticked={ticked[table]}
                  onTick={(indexes, on) => setTicked(tick(preview, ticked, table, indexes, on))}
                />
              ))}
            </Stack>
          </ScrollArea.Autosize>
          {applying.isError && <Alert color="red">{errorMessage(applying.error)}</Alert>}
          <Group justify="space-between">
            {chooseFile("Choose another file", "default")}
            <Button
              onClick={apply}
              loading={applying.isPending}
              disabled={tickedCount(ticked) === 0}
            >
              Apply {tickedCount(ticked)} row{tickedCount(ticked) === 1 ? "" : "s"}
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack>
          <Text size="sm">
            Choose a ZIP made with <b>Export catalog</b>, from this install or another one. You will
            see what it adds or changes before anything is saved.
          </Text>
          {previewing.isError && <Alert color="red">{errorMessage(previewing.error)}</Alert>}
          <Group>{chooseFile("Choose catalog ZIP…")}</Group>
        </Stack>
      )}
    </Modal>
  );
}

function TableSection({
  table,
  rows,
  ticked,
  onTick,
}: {
  table: CatalogTable;
  rows: CatalogRowDiff[];
  ticked: ReadonlySet<number>;
  onTick: (indexes: number[], on: boolean) => void;
}) {
  const count = (status: CatalogRowDiff["status"]) =>
    rows.filter((r) => r.status === status).length;
  const shown = rows.filter((r) => r.status !== "same");
  const changed = rows.filter((r) => r.status === "changed").map((r) => r.index);
  const allChangedTicked = changed.length > 0 && changed.every((i) => ticked.has(i));

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Group gap="xs">
          <Title order={5}>{tableLabel[table]}</Title>
          {(["new", "changed", "same", "error"] as const).map(
            (s) =>
              count(s) > 0 && (
                <Badge key={s} color={STATUS[s].color} variant="light">
                  {count(s)} {STATUS[s].label.toLowerCase()}
                </Badge>
              ),
          )}
          {rows.length === 0 && (
            <Text size="sm" c="dimmed">
              none in the file
            </Text>
          )}
        </Group>
        {changed.length > 0 && (
          <Button size="xs" variant="subtle" onClick={() => onTick(changed, !allChangedTicked)}>
            {allChangedTicked ? "Untick changed" : "Tick all changed"}
          </Button>
        )}
      </Group>
      {shown.length > 0 && (
        <Table striped verticalSpacing={4}>
          <Table.Tbody>
            {shown.map((r) => (
              <Table.Tr key={r.index}>
                <Table.Td w={32}>
                  <Checkbox
                    aria-label={`Apply ${r.label}`}
                    checked={ticked.has(r.index)}
                    disabled={r.status === "error"}
                    onChange={(e) => onTick([r.index], e.currentTarget.checked)}
                  />
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {r.label}
                  </Text>
                  <RowDetail row={r} />
                </Table.Td>
                <Table.Td w={120} ta="right">
                  <Badge color={STATUS[r.status].color} variant="light">
                    {STATUS[r.status].label}
                  </Badge>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}

function RowDetail({ row }: { row: CatalogRowDiff }) {
  const lines =
    row.status === "error"
      ? row.errors
      : [
          ...row.changes.map(changeText),
          ...row.requires.map((t) => `comes with its new type "${t}"`),
        ];
  if (lines.length === 0) return null;
  return (
    <List size="xs" c={row.status === "error" ? "red" : "dimmed"} spacing={0}>
      {lines.map((line) => (
        <List.Item key={line}>{line}</List.Item>
      ))}
    </List>
  );
}

function ImportResult({ result, onClose }: { result: CatalogImportResult; onClose: () => void }) {
  const line = (table: CatalogTable) => {
    const added = result.added[table];
    const updated = result.updated[table];
    if (added + updated === 0) return null;
    return (
      <List.Item key={table}>
        {tableLabel[table]}: {added} added, {updated} updated
      </List.Item>
    );
  };
  return (
    <Stack>
      <Alert color="green" title="Catalog imported">
        <List size="sm">
          {CATALOG_TABLES.map(line)}
          <List.Item>Pictures saved: {result.imagesSaved}</List.Item>
        </List>
      </Alert>
      {result.problems.length > 0 && (
        <Alert color="yellow" title="Some things didn't work out">
          <List size="sm">
            {result.problems.map((p) => (
              <List.Item key={p}>{p}</List.Item>
            ))}
          </List>
        </Alert>
      )}
      <Group justify="flex-end">
        <Button onClick={onClose}>Close</Button>
      </Group>
    </Stack>
  );
}
