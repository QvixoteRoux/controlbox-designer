import {
  BOTTOM_PLATE_RADIUS,
  Face,
  faceSize,
  fitsHole,
  GlandArrayInput,
  gridWarnings,
  OpeningInput,
  OpeningKind,
  throughHoleOf,
  toMm,
  type Opening,
} from "@cabinet-planner/shared";
import {
  Alert,
  Button,
  Group,
  List,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { errorMessage } from "../../lib/api";
import { formatDims, formatMm } from "../../lib/format";
import { convertingResolver, mmInputProps, mmToUnits, unitsToMm } from "../../lib/forms";
import { componentsQuery } from "../catalog/api";
import { partLabel } from "../catalog/labels";
import { glandsQuery } from "../glands/api";
import { useCreateGlandArray, useSaveOpening, type RevisionRef } from "./api";
import { FACE_LABELS, KIND_LABELS } from "./labels";

interface Values {
  kind: OpeningKind;
  face: Face;
  x: number | string;
  y: number | string;
  width: number | string;
  height: number | string;
  diameter: number | string;
  /** Bottom plates only. */
  cornerRadius: number | string;
  glandId: string | null;
  /** Round and rectangular holes: the through-hole part mounted in the hole. */
  componentId: string | null;
  label: string;
  /** Cable glands only, when adding: create a grid instead of one hole. */
  array: boolean;
  columns: number | string;
  rows: number | string;
  pitchX: number | string;
  pitchY: number | string;
}

const label = (v: Values) => (v.label.trim() === "" ? null : v.label);
const glandId = (v: Values) => (v.glandId === null ? undefined : Number(v.glandId));
const count = (n: number | string) => (typeof n === "number" ? n : NaN);
/** A size the hole may leave out when it holds a through-hole part (the API then asks for it). */
const optionalSize = (n: number | string) => (n === "" ? null : mmToUnits(n));
const componentId = (v: Values) => (v.componentId === null ? null : Number(v.componentId));

/** Form values (mm) → the API's OpeningInput for the chosen kind (0.1 mm units). */
function toOpening(v: Values) {
  const base = { face: v.face, x: mmToUnits(v.x), y: mmToUnits(v.y), label: label(v) };
  switch (v.kind) {
    case "WINDOW":
      return { kind: v.kind, ...base, width: mmToUnits(v.width), height: mmToUnits(v.height) };
    case "RECT_HOLE":
      return {
        kind: v.kind,
        ...base,
        width: optionalSize(v.width),
        height: optionalSize(v.height),
        componentId: componentId(v),
      };
    case "ROUND_HOLE":
      return {
        kind: v.kind,
        ...base,
        diameter: optionalSize(v.diameter),
        componentId: componentId(v),
      };
    case "CABLE_GLAND":
      return { kind: v.kind, ...base, glandId: glandId(v) };
    case "BOTTOM_PLATE":
      return {
        kind: v.kind,
        ...base,
        face: "BOTTOM" as const,
        width: mmToUnits(v.width),
        height: mmToUnits(v.height),
        cornerRadius: v.cornerRadius === "" ? 0 : mmToUnits(v.cornerRadius),
      };
  }
}

/** Kinds placed by their top-left corner (the rest by their centre). */
const byCorner = (kind: OpeningKind) =>
  kind === "WINDOW" || kind === "RECT_HOLE" || kind === "BOTTOM_PLATE";

/** Form values (mm) → the API's GlandArrayInput. An empty pitch counts as 0. */
const toGlandArray = (v: Values) => ({
  face: v.face,
  x: mmToUnits(v.x),
  y: mmToUnits(v.y),
  glandId: glandId(v),
  columns: count(v.columns),
  rows: count(v.rows),
  pitchX: v.pitchX === "" ? 0 : mmToUnits(v.pitchX),
  pitchY: v.pitchY === "" ? 0 : mmToUnits(v.pitchY),
  label: label(v),
});

const openingResolver = convertingResolver(OpeningInput, toOpening);
const arrayResolver = convertingResolver(GlandArrayInput, toGlandArray);

interface Props {
  revision: RevisionRef;
  cabinet: { id: number; width: number; height: number; depth: number };
  /** null = closed; { face } = new opening on that face; an Opening = edit it. */
  target: Opening | { face: Face } | null;
  onClose: () => void;
}

export function OpeningFormModal({ revision, cabinet, target, onClose }: Props) {
  const editing = target !== null && "id" in target ? target : undefined;
  return (
    <Modal
      opened={target !== null}
      onClose={onClose}
      title={editing ? `Edit ${KIND_LABELS[editing.kind].toLowerCase()}` : "Add opening"}
    >
      {target !== null && (
        <OpeningForm
          revision={revision}
          cabinet={cabinet}
          opening={editing}
          face={target.face}
          onDone={onClose}
        />
      )}
    </Modal>
  );
}

function OpeningForm({
  revision,
  cabinet,
  opening,
  face,
  onDone,
}: {
  revision: RevisionRef;
  cabinet: Props["cabinet"];
  opening?: Opening;
  face: Face;
  onDone: () => void;
}) {
  const save = useSaveOpening(revision, cabinet.id);
  const createArray = useCreateGlandArray(revision, cabinet.id);
  const glands = useQuery(glandsQuery);
  const components = useQuery(componentsQuery);
  const mm = (u: number | null | undefined) => (u == null ? "" : unitsToMm(u));
  // Arrays are only for adding cable glands; an existing opening is edited on its own.
  const isArray = (v: Values) => !opening && v.kind === "CABLE_GLAND" && v.array;

  const form = useForm<Values>({
    initialValues: {
      kind: opening?.kind ?? "ROUND_HOLE",
      face: opening?.face ?? face,
      x: mm(opening?.x ?? 0),
      y: mm(opening?.y ?? 0),
      width: mm(opening?.width),
      height: mm(opening?.height),
      diameter: mm(opening?.diameter),
      cornerRadius: mm(opening?.cornerRadius ?? BOTTOM_PLATE_RADIUS),
      glandId: opening?.glandId == null ? null : String(opening.glandId),
      componentId: opening?.componentId == null ? null : String(opening.componentId),
      label: opening?.label ?? "",
      array: false,
      columns: 2,
      rows: 1,
      pitchX: "",
      pitchY: "",
    },
    validate: (values) => (isArray(values) ? arrayResolver(values) : openingResolver(values)),
  });
  const values = form.getValues();
  const { kind } = values;
  const arrayMode = isArray(values);
  // A bottom plate always goes on the bottom face.
  const kindProps = form.getInputProps("kind");
  const chooseKind = (k: string | null) => {
    const next = OpeningKind.safeParse(k);
    if (!next.success) return;
    // A part fits one shape of hole only, so another kind of opening starts without one.
    if (next.data !== form.getValues().kind) form.setFieldValue("componentId", null);
    form.setFieldValue("kind", next.data);
    if (next.data === "BOTTOM_PLATE") form.setFieldValue("face", "BOTTOM");
  };

  // Active glands, plus the current one even if it was deactivated since.
  const glandOptions = (glands.data ?? [])
    .filter((g) => g.active || g.id === opening?.glandId)
    .map((g) => ({
      value: String(g.id),
      label: `${g.size} (hole ${formatMm(g.holeDiameter)})${g.active ? "" : " – inactive"}`,
    }));
  const selectedGland = glands.data?.find((g) => String(g.id) === values.glandId);

  // Through-hole parts of the hole's shape: active ones, plus the current one even if it was
  // deactivated since (or, in an older hole, isn't a through-hole part).
  const isHole = kind === "ROUND_HOLE" || kind === "RECT_HOLE";
  const componentOptions = isHole
    ? (components.data ?? [])
        .filter((c) => c.id === opening?.componentId || (c.active && fitsHole(c, kind)))
        .map((c) => ({
          value: String(c.id),
          label: `${partLabel(c)}${c.description ? ` – ${c.description}` : ""}${c.active ? "" : " (inactive)"}`,
        }))
    : [];
  // The chosen part's cut and flange: then the hole has no size of its own.
  const chosen = components.data?.find((c) => String(c.id) === values.componentId);
  const throughHole =
    isHole && values.componentId !== null
      ? chosen
        ? throughHoleOf(chosen)
        : String(opening?.componentId) === values.componentId
          ? (opening?.throughHole ?? null)
          : null
      : null;
  const sizeText = (s: { width: number; height: number }) =>
    kind === "ROUND_HOLE" ? `Ø ${formatMm(s.width)}` : formatDims(s.width, s.height);

  // Live warnings for the array, once enough is filled in to place the holes.
  const parsedArray = arrayMode ? GlandArrayInput.safeParse(toGlandArray(values)) : null;
  const arrayWarnings =
    parsedArray?.success && selectedGland
      ? gridWarnings(parsedArray.data, selectedGland.holeDiameter, faceSize(cabinet, values.face))
      : null;
  const holeCount = count(values.columns) * count(values.rows);

  const submit = form.onSubmit((v) => {
    if (isArray(v)) {
      createArray.mutate(GlandArrayInput.parse(toGlandArray(v)), {
        onSuccess: (created) => {
          notifications.show({ color: "green", message: `${created.length} cable glands added` });
          onDone();
        },
      });
      return;
    }
    save.mutate(
      { id: opening?.id, input: OpeningInput.parse(toOpening(v)) },
      { onSuccess: onDone },
    );
  });
  const error = arrayMode ? createArray.error : save.error;
  const pending = save.isPending || createArray.isPending;

  return (
    <form onSubmit={submit}>
      <Stack>
        {error != null && <Alert color="red">{errorMessage(error)}</Alert>}
        <SimpleGrid cols={2}>
          <Select
            label="Kind"
            data={OpeningKind.options.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
            allowDeselect={false}
            {...kindProps}
            onChange={chooseKind}
          />
          <Select
            label="Face"
            data={Face.options.map((f) => ({ value: f, label: FACE_LABELS[f] }))}
            allowDeselect={false}
            disabled={kind === "BOTTOM_PLATE"}
            {...form.getInputProps("face")}
          />
        </SimpleGrid>

        {kind === "CABLE_GLAND" && (
          <Select
            label="Cable gland"
            description="The hole size comes from the gland list"
            data={glandOptions}
            nothingFoundMessage="No cable glands yet: add them under Cable glands"
            searchable
            {...form.getInputProps("glandId")}
          />
        )}
        {kind === "CABLE_GLAND" && !opening && (
          <Switch
            label="Array of glands"
            description="Several glands in rows and columns, saved as separate openings"
            {...form.getInputProps("array", { type: "checkbox" })}
          />
        )}

        <Text size="sm" c="dimmed">
          {arrayMode
            ? "Centre of the first (top-left) hole; the array grows to the right and down"
            : byCorner(kind)
              ? "Position of the top-left corner"
              : "Position of the centre"}
          , measured from the top-left corner of the face, seen from outside: X to the right, Y
          down.
        </Text>
        <SimpleGrid cols={2}>
          <NumberInput
            label="X"
            {...mmInputProps}
            allowNegative
            data-autofocus
            {...form.getInputProps("x")}
          />
          <NumberInput label="Y" {...mmInputProps} allowNegative {...form.getInputProps("y")} />
        </SimpleGrid>

        {isHole && (
          <Select
            label="Mounted part"
            description={`Optional: a ${kind === "ROUND_HOLE" ? "round" : "rectangular"} through-hole part (pushbutton, pilot light, HMI…). Its size sets the hole's.`}
            placeholder="None"
            data={componentOptions}
            clearable
            searchable
            nothingFoundMessage="No through-hole parts of this shape in the catalog"
            {...form.getInputProps("componentId")}
          />
        )}
        {throughHole && (
          <Alert color="gray" p="xs">
            Hole to cut: {sizeText(throughHole.cut)}, from the catalog
            {throughHole.flange &&
              `; flange ${sizeText(throughHole.flange)} outside, centred on it`}
            .
          </Alert>
        )}

        {byCorner(kind) && !throughHole && (
          <SimpleGrid cols={2}>
            <NumberInput label="Width" {...mmInputProps} {...form.getInputProps("width")} />
            <NumberInput label="Height" {...mmInputProps} {...form.getInputProps("height")} />
          </SimpleGrid>
        )}
        {kind === "BOTTOM_PLATE" && (
          <NumberInput
            label="Corner radius"
            description="Rounded corners of the opening; 0 for square"
            {...mmInputProps}
            {...form.getInputProps("cornerRadius")}
          />
        )}
        {kind === "ROUND_HOLE" && !throughHole && (
          <NumberInput label="Diameter" {...mmInputProps} {...form.getInputProps("diameter")} />
        )}

        {arrayMode && (
          <>
            <SimpleGrid cols={2}>
              <NumberInput
                label="Columns"
                min={1}
                max={50}
                allowDecimal={false}
                allowNegative={false}
                {...form.getInputProps("columns")}
              />
              <NumberInput
                label="Rows"
                min={1}
                max={50}
                allowDecimal={false}
                allowNegative={false}
                {...form.getInputProps("rows")}
              />
              <NumberInput
                label="Spacing X"
                description="Centre to centre, between columns"
                disabled={values.columns === 1}
                {...mmInputProps}
                {...form.getInputProps("pitchX")}
              />
              <NumberInput
                label="Spacing Y"
                description="Centre to centre, between rows"
                disabled={values.rows === 1}
                {...mmInputProps}
                {...form.getInputProps("pitchY")}
              />
            </SimpleGrid>
            {arrayWarnings &&
              selectedGland &&
              (arrayWarnings.overlapX || arrayWarnings.overlapY || arrayWarnings.outside) && (
                <Alert color="yellow" title="Check the spacing">
                  <List size="sm">
                    {arrayWarnings.overlapX && (
                      <List.Item>
                        Neighbouring columns overlap: spacing X is less than the{" "}
                        {toMm(selectedGland.holeDiameter)} mm hole.
                      </List.Item>
                    )}
                    {arrayWarnings.overlapY && (
                      <List.Item>
                        Neighbouring rows overlap: spacing Y is less than the{" "}
                        {toMm(selectedGland.holeDiameter)} mm hole.
                      </List.Item>
                    )}
                    {arrayWarnings.outside && (
                      <List.Item>Some holes stick out past the edge of the face.</List.Item>
                    )}
                  </List>
                  <Text size="xs" mt={4}>
                    You can still save; the holes are shown in red afterwards.
                  </Text>
                </Alert>
              )}
          </>
        )}

        <TextInput
          label="Label"
          placeholder={arrayMode ? "Optional prefix, e.g. PG → PG1, PG2…" : "Optional, e.g. S1"}
          {...form.getInputProps("label")}
        />

        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            {arrayMode && Number.isFinite(holeCount) ? `Add ${holeCount} glands` : "Save"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
