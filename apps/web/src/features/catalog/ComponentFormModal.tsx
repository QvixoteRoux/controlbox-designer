import {
  BUILT_IN_RAIL,
  centredRailEdgeOffset,
  ComponentInput,
  ComponentKind,
  DEFAULT_STOCK_LENGTH,
  endPlateOf,
  isBuiltIn,
  MAX_TERMINAL_LEVELS,
  RelayAttributes,
  stockLength,
  terminalLevels,
  ThroughHoleAttributes,
  toMm,
  type EndPlateSide,
  type HoleShape,
  unitsToInches,
  type ComponentListItem,
} from "@cabinet-planner/shared";
import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ImageField } from "../../components/ImageField";
import { errorMessage } from "../../lib/api";
import {
  convertingResolver,
  convertLength,
  lengthInputProps,
  lengthToUnits,
  mmInputProps,
  mmToUnits,
  type LengthUnit,
} from "../../lib/forms";
import { typesQuery, useComponentImage, useSaveComponent } from "./api";
import { COMPONENT_KIND_LABELS } from "./labels";

type Num = number | string;

interface Values {
  kind: ComponentKind;
  typeId: string | null;
  manufacturer: string;
  partNumber: string;
  code: string;
  description: string;
  active: boolean;
  inputVoltage: string;
  phases: string; // "", "1" or "3"
  /** Unit of height / width / depth / rail offset. Inches only for standard parts and fuses. */
  unit: LengthUnit;
  height: Num;
  width: Num;
  depth: Num;
  railMount: boolean;
  railEdgeOffset: Num;
  snappable: boolean;
  expandable: boolean;
  attributes: {
    amperage: Num;
    poles: Num;
    levels: string;
    stockLength: Num;
    /** Relays: plugged into a base (typed below) that mounts on the rail. */
    baseMount: boolean;
    base: { manufacturer: string; partNumber: string; width: Num; height: Num; depth: Num };
    /** Relays on a base: base + relay as mounted. */
    mountedDepth: Num;
    /** Through-hole parts: the hole's shape; the body is width (× height) above. */
    shape: HoleShape;
    clearance: Num;
    hasFlange: boolean;
    flange: { width: Num; height: Num };
    /** Terminal blocks: the end plate that closes one side of a strip. */
    hasEndPlate: boolean;
    endPlate: { thickness: Num; side: EndPlateSide; partNumber: string };
  };
}

const LENGTH_FIELDS = ["height", "width", "depth", "railEdgeOffset"] as const;
const BASE_LENGTH_FIELDS = ["width", "height", "depth"] as const;
/** Kinds with the Standard fields (voltage, phases, rail mount, inches). */
const standardLike = (kind: ComponentKind) =>
  kind === "STANDARD" ||
  kind === "SAFETY" ||
  kind === "SAFETY_CONTROLLER" ||
  kind === "FUSE" ||
  kind === "RELAY";
const allowsInches = standardLike;
/** Kinds that can be expandable (rows of modules). Not relays. */
const canExpand = (kind: ComponentKind) =>
  kind === "STANDARD" || kind === "SAFETY" || kind === "SAFETY_CONTROLLER" || kind === "FUSE";
const isTerminal = (kind: ComponentKind) => kind === "TERMINAL_BLOCK" || kind === "GROUND_TERMINAL";
/** Kinds with an input voltage and phases. */
const hasElectrical = (kind: ComponentKind) => standardLike(kind) || kind === "THROUGH_HOLE";

/** Form values → the API body for the chosen kind (sizes to 0.1 mm; inches to whole mm). */
function toApi(v: Values) {
  const unit = allowsInches(v.kind) ? v.unit : "mm";
  const len = (n: Num) => lengthToUnits(n, unit);
  const optionalText = (s: string) => (s.trim() === "" ? null : s);
  const identity = {
    kind: v.kind,
    typeId: v.typeId === null ? null : Number(v.typeId),
    manufacturer: v.manufacturer,
    partNumber: v.partNumber,
    code: optionalText(v.code),
    description: optionalText(v.description),
    active: v.active,
  };
  const box = { height: len(v.height), width: len(v.width), depth: len(v.depth) };
  const stock = {
    stockLength:
      v.attributes.stockLength === "" ? DEFAULT_STOCK_LENGTH : mmToUnits(v.attributes.stockLength),
  };
  switch (v.kind) {
    case "STANDARD":
    case "SAFETY":
    case "SAFETY_CONTROLLER":
    case "FUSE":
      return {
        ...identity,
        ...box,
        inputVoltage: optionalText(v.inputVoltage),
        phases: v.phases === "" ? null : Number(v.phases),
        railMount: v.railMount,
        railEdgeOffset: v.railMount && v.railEdgeOffset !== "" ? len(v.railEdgeOffset) : null,
        snappable: v.snappable,
        expandable: v.expandable,
        attributes:
          v.kind === "FUSE"
            ? {
                amperage: typeof v.attributes.amperage === "number" ? v.attributes.amperage : NaN,
                poles: typeof v.attributes.poles === "number" ? v.attributes.poles : NaN,
              }
            : {},
      };
    case "RELAY": {
      const { baseMount, base, mountedDepth } = v.attributes;
      return {
        ...identity,
        ...box,
        inputVoltage: optionalText(v.inputVoltage),
        phases: v.phases === "" ? null : Number(v.phases),
        railMount: v.railMount,
        railEdgeOffset: v.railMount && v.railEdgeOffset !== "" ? len(v.railEdgeOffset) : null,
        snappable: v.snappable,
        attributes: {
          baseMount,
          base: baseMount
            ? {
                manufacturer: base.manufacturer,
                partNumber: base.partNumber,
                width: len(base.width),
                height: len(base.height),
                depth: len(base.depth),
              }
            : null,
          mountedDepth: baseMount ? len(mountedDepth) : null,
        },
      };
    }
    case "THROUGH_HOLE": {
      const { shape, clearance, hasFlange, flange } = v.attributes;
      const round = shape === "ROUND";
      return {
        ...identity,
        inputVoltage: optionalText(v.inputVoltage),
        phases: v.phases === "" ? null : Number(v.phases),
        width: len(v.width),
        height: round ? null : len(v.height),
        depth: v.depth === "" ? 0 : len(v.depth),
        attributes: {
          shape,
          clearance: clearance === "" ? 0 : len(clearance),
          flange: hasFlange
            ? { width: len(flange.width), height: round ? null : len(flange.height) }
            : null,
        },
      };
    }
    case "TERMINAL_BLOCK":
    case "GROUND_TERMINAL":
      return {
        ...identity,
        ...box,
        railEdgeOffset: len(v.railEdgeOffset),
        snappable: v.snappable,
        attributes:
          v.kind === "TERMINAL_BLOCK"
            ? {
                levels: Number(v.attributes.levels),
                endPlate: v.attributes.hasEndPlate
                  ? {
                      thickness: len(v.attributes.endPlate.thickness),
                      side: v.attributes.endPlate.side,
                      partNumber: optionalText(v.attributes.endPlate.partNumber),
                    }
                  : null,
              }
            : {},
      };
    case "GUTTER":
      return {
        ...identity,
        width: len(v.width),
        depth: v.depth === "" ? 0 : len(v.depth),
        attributes: stock,
      };
    case "RAIL":
      // The built-in rail: only these can change.
      return {
        kind: v.kind,
        typeId: identity.typeId,
        code: identity.code,
        description: identity.description,
      };
  }
}

const resolver = convertingResolver(ComponentInput, toApi);

function initialValues(c: ComponentListItem | null): Values {
  const mm = (u: number | null | undefined) => (u == null ? "" : toMm(u));
  const attrs = (c?.attributes ?? {}) as Partial<Record<"amperage" | "poles", number>>;
  const stock = c ? stockLength(c) : null;
  // A relay keeps its own size and its base as typed; its columns hold the outline of both.
  const relay = c?.kind === "RELAY" ? RelayAttributes.safeParse(c.attributes).data : undefined;
  const hole =
    c?.kind === "THROUGH_HOLE" ? ThroughHoleAttributes.safeParse(c.attributes).data : undefined;
  const plate = c ? endPlateOf(c) : null;
  const sizes = relay?.relay ?? c;
  return {
    kind: c?.kind ?? "STANDARD",
    typeId: c?.typeId == null ? null : String(c.typeId),
    manufacturer: c?.manufacturer ?? "",
    partNumber: c?.partNumber ?? "",
    code: c?.code ?? "",
    description: c?.description ?? "",
    active: c?.active ?? true,
    inputVoltage: c?.inputVoltage ?? "",
    phases: c?.phases == null ? "" : String(c.phases),
    unit: "mm",
    height: sizes && sizes.height > 0 ? mm(sizes.height) : "",
    width: sizes && c?.kind !== "RAIL" ? mm(sizes.width) : "",
    depth: sizes && sizes.depth > 0 ? mm(sizes.depth) : "",
    railMount: c?.railMount ?? false,
    railEdgeOffset: mm(relay?.baseMount ? relay.baseRailEdgeOffset : c?.railEdgeOffset),
    snappable: c?.snappable ?? true,
    expandable: c?.expandable ?? false,
    attributes: {
      amperage: attrs.amperage ?? "",
      poles: attrs.poles ?? "",
      levels: String(c ? Math.max(terminalLevels(c), 1) : 1),
      stockLength: toMm(stock ?? DEFAULT_STOCK_LENGTH),
      baseMount: relay?.baseMount ?? true,
      base: {
        manufacturer: relay?.base?.manufacturer ?? "",
        partNumber: relay?.base?.partNumber ?? "",
        width: mm(relay?.base?.width),
        height: mm(relay?.base?.height),
        depth: mm(relay?.base?.depth),
      },
      mountedDepth: mm(relay?.mountedDepth),
      shape: hole?.shape ?? "ROUND",
      clearance: hole ? mm(hole.clearance) : 0,
      hasFlange: (hole?.flange ?? null) !== null,
      flange: { width: mm(hole?.flange?.width), height: mm(hole?.flange?.height) },
      hasEndPlate: plate !== null,
      endPlate: {
        thickness: mm(plate?.thickness),
        side: plate?.side ?? "RIGHT",
        partNumber: plate?.partNumber ?? "",
      },
    },
  };
}

type ImageChange = { file: File } | "remove" | null;

interface Props {
  /** undefined = closed, null = new component. */
  component: ComponentListItem | null | undefined;
  onClose: () => void;
}

export function ComponentFormModal({ component, onClose }: Props) {
  return (
    <Modal
      opened={component !== undefined}
      onClose={onClose}
      size="lg"
      title={component ? `Edit ${component.manufacturer} ${component.partNumber}` : "Add component"}
    >
      {component !== undefined && <ComponentForm component={component} onDone={onClose} />}
    </Modal>
  );
}

function ComponentForm({
  component,
  onDone,
}: {
  component: ComponentListItem | null;
  onDone: () => void;
}) {
  const save = useSaveComponent();
  const image = useComponentImage();
  const types = useQuery(typesQuery("component-types"));
  const [imageChange, setImageChange] = useState<ImageChange>(null);
  const form = useForm<Values>({ initialValues: initialValues(component), validate: resolver });
  const v = form.getValues();
  const { kind } = v;
  const unit = allowsInches(kind) ? v.unit : "mm";
  const len = lengthInputProps(unit);
  // Placements and holes depend on the kind (and a hole on its part's shape), so they're fixed
  // once the part is used.
  const kindLocked = component?.inUse ?? false;
  const round = v.attributes.shape === "ROUND";
  // The hole to cut, shown as the sizes are typed: body + clearance.
  const cutText = (() => {
    const clear = typeof v.attributes.clearance === "number" ? v.attributes.clearance : 0;
    const plus = (n: Num) => (typeof n === "number" ? `${+(n + clear).toFixed(1)}` : "?");
    return round ? `Ø ${plus(v.width)} mm` : `${plus(v.width)} × ${plus(v.height)} mm`;
  })();
  // The DIN rail is built in: fixed kind, identity and sizes. No other part can become a rail.
  const builtIn = component !== null && isBuiltIn(component);
  const kindOptions = ComponentKind.options
    .filter((k) => builtIn || !isBuiltIn({ kind: k }))
    .map((k) => ({ value: k, label: COMPONENT_KIND_LABELS[k] }));

  const typeOptions = (types.data ?? [])
    .filter((t) => t.active || String(t.id) === v.typeId)
    .map((t) => ({ value: String(t.id), label: t.active ? t.name : `${t.name} – inactive` }));

  // "Centre on rail": the offset that lines the part's centre up with the rail's. A relay on a
  // base is measured from the base, so the base's height counts.
  const onBase = kind === "RELAY" && v.attributes.baseMount;
  const centred = centredRailEdgeOffset(
    lengthToUnits(onBase ? v.attributes.base.height : v.height, unit),
  );
  const centreOnRail = () => {
    if (centred === null) return;
    form.setFieldValue("railEdgeOffset", unit === "mm" ? toMm(centred) : unitsToInches(centred));
  };

  const switchUnit = (to: LengthUnit) => {
    const values = form.getValues();
    for (const field of LENGTH_FIELDS) {
      form.setFieldValue(field, convertLength(values[field], v.unit, to));
    }
    for (const field of BASE_LENGTH_FIELDS) {
      form.setFieldValue(
        `attributes.base.${field}`,
        convertLength(values.attributes.base[field], v.unit, to),
      );
    }
    form.setFieldValue(
      "attributes.mountedDepth",
      convertLength(values.attributes.mountedDepth, v.unit, to),
    );
    form.setFieldValue("unit", to);
  };

  const submit = form.onSubmit((values) => {
    const input = ComponentInput.parse(toApi(values));
    save.mutate(
      { id: component?.id, input },
      {
        onSuccess: (saved) => {
          const done = () => {
            notifications.show({ color: "green", message: `${saved.partNumber} saved` });
            onDone();
          };
          if (imageChange === null) return done();
          image.mutate(
            { id: saved.id, file: imageChange === "remove" ? null : imageChange.file },
            {
              onSuccess: done,
              onError: (err) =>
                notifications.show({
                  color: "red",
                  message: `Saved, but the picture failed: ${errorMessage(err)}`,
                }),
            },
          );
        },
      },
    );
  });

  const currentImage = imageChange === "remove" ? null : (component?.imagePath ?? null);

  return (
    <form onSubmit={submit}>
      <Stack>
        {save.isError && <Alert color="red">{errorMessage(save.error)}</Alert>}

        <SimpleGrid cols={2}>
          <Select
            label="Kind"
            data={kindOptions}
            allowDeselect={false}
            disabled={kindLocked || builtIn}
            description={
              builtIn ? "Built in" : kindLocked ? "In use: the kind can't change" : undefined
            }
            {...form.getInputProps("kind")}
          />
          <Select
            label="Type"
            placeholder="None"
            data={typeOptions}
            clearable
            searchable
            nothingFoundMessage="No types yet: add them under Types"
            {...form.getInputProps("typeId")}
          />
          <TextInput
            label="Manufacturer"
            data-autofocus
            disabled={builtIn}
            {...form.getInputProps("manufacturer")}
          />
          <TextInput label="Part number" disabled={builtIn} {...form.getInputProps("partNumber")} />
          <TextInput
            label="Code"
            placeholder="Optional internal ID"
            {...form.getInputProps("code")}
          />
        </SimpleGrid>
        <Textarea label="Description" autosize minRows={1} {...form.getInputProps("description")} />

        {/* ── Sizes, per kind ── */}
        {kind === "RAIL" && (
          <Alert color="gray" p="xs">
            The standard DIN rail, {toMm(BUILT_IN_RAIL.width)} × {toMm(BUILT_IN_RAIL.depth)} mm,{" "}
            {toMm(BUILT_IN_RAIL.stockLength)} mm stock length: the same across manufacturers. It's
            built in, so only its type, code, description and picture can change. Each placed rail
            is cut to length; mounting holes are ignored.
          </Alert>
        )}

        {kind === "GUTTER" && (
          <>
            <Text size="sm" c="dimmed">
              The width is what matters on the platen; the length is cut to fit when it's placed.
            </Text>
            <SimpleGrid cols={3}>
              <NumberInput label="Width" {...mmInputProps} {...form.getInputProps("width")} />
              <NumberInput
                label="Height"
                description="Optional, for 3D"
                {...mmInputProps}
                {...form.getInputProps("depth")}
              />
              <NumberInput
                label="Stock length"
                {...mmInputProps}
                {...form.getInputProps("attributes.stockLength")}
              />
            </SimpleGrid>
          </>
        )}

        {kind === "THROUGH_HOLE" && (
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              Mounts in a hole in a cabinet face, never on the platen. Picking it for a hole sets
              the hole's size.
            </Text>
            <Group justify="space-between" align="flex-end">
              <Text size="sm" fw={500}>
                Body (the part that goes through the hole)
              </Text>
              <SegmentedControl
                size="xs"
                disabled={kindLocked}
                data={[
                  { value: "ROUND", label: "Round" },
                  { value: "RECT", label: "Rectangular" },
                ]}
                {...form.getInputProps("attributes.shape")}
              />
            </Group>
            {kindLocked && (
              <Text size="xs" c="dimmed">
                In use: the shape can't change.
              </Text>
            )}
            <SimpleGrid cols={3}>
              <NumberInput
                label={round ? "Diameter" : "Width"}
                {...mmInputProps}
                {...form.getInputProps("width")}
              />
              {!round && (
                <NumberInput label="Height" {...mmInputProps} {...form.getInputProps("height")} />
              )}
              <NumberInput
                label="Depth"
                description="Behind the panel, optional"
                {...mmInputProps}
                {...form.getInputProps("depth")}
              />
            </SimpleGrid>
            <SimpleGrid cols={3}>
              <NumberInput
                label="Clearance"
                description="Added to each size"
                {...mmInputProps}
                {...form.getInputProps("attributes.clearance")}
              />
              <Stack gap={0} justify="flex-end" style={{ gridColumn: "span 2" }}>
                <Text size="sm">Hole to cut: {cutText}</Text>
              </Stack>
            </SimpleGrid>
            <Switch
              label="Flange"
              description="Outside the cabinet and larger than the hole (a bezel, an HMI's front frame), centred on it"
              {...form.getInputProps("attributes.hasFlange", { type: "checkbox" })}
            />
            {v.attributes.hasFlange && (
              <SimpleGrid cols={3}>
                <NumberInput
                  label={round ? "Flange diameter" : "Flange width"}
                  {...mmInputProps}
                  {...form.getInputProps("attributes.flange.width")}
                />
                {!round && (
                  <NumberInput
                    label="Flange height"
                    {...mmInputProps}
                    {...form.getInputProps("attributes.flange.height")}
                  />
                )}
              </SimpleGrid>
            )}
          </Stack>
        )}

        {kind !== "RAIL" && kind !== "GUTTER" && kind !== "THROUGH_HOLE" && (
          <>
            <Group justify="space-between" align="flex-end">
              <Text size="sm" fw={500}>
                {kind === "RELAY" ? "Relay size" : "Size as mounted"}
              </Text>
              {allowsInches(kind) && (
                <SegmentedControl
                  size="xs"
                  data={[
                    { value: "mm", label: "mm" },
                    { value: "in", label: "inches" },
                  ]}
                  value={v.unit}
                  onChange={switchUnit}
                />
              )}
            </Group>
            {unit === "in" && (
              <Text size="xs" c="dimmed">
                Inches are rounded to the nearest whole millimetre when saved.
              </Text>
            )}
            <SimpleGrid cols={3}>
              <NumberInput
                label="Width"
                description={isTerminal(kind) ? "Along the rail" : undefined}
                {...len}
                {...form.getInputProps("width")}
              />
              <NumberInput label="Height" {...len} {...form.getInputProps("height")} />
              <NumberInput label="Depth" {...len} {...form.getInputProps("depth")} />
            </SimpleGrid>
          </>
        )}

        {kind === "RELAY" && (
          <Stack gap="xs">
            <Switch
              label="Base mount"
              description="The relay plugs into a base (socket, its own part number) that mounts on the rail and takes the wiring. The size above is the relay's; it's drawn centred on the base."
              {...form.getInputProps("attributes.baseMount", { type: "checkbox" })}
            />
            {v.attributes.baseMount && (
              <>
                <SimpleGrid cols={2}>
                  <TextInput
                    label="Base manufacturer"
                    {...form.getInputProps("attributes.base.manufacturer")}
                  />
                  <TextInput
                    label="Base part number"
                    {...form.getInputProps("attributes.base.partNumber")}
                  />
                </SimpleGrid>
                <SimpleGrid cols={3}>
                  <NumberInput
                    label="Base width"
                    {...len}
                    {...form.getInputProps("attributes.base.width")}
                  />
                  <NumberInput
                    label="Base height"
                    {...len}
                    {...form.getInputProps("attributes.base.height")}
                  />
                  <NumberInput
                    label="Base depth"
                    {...len}
                    {...form.getInputProps("attributes.base.depth")}
                  />
                </SimpleGrid>
                <NumberInput
                  label="Mounted depth"
                  description="Base and relay together, from the platen to the top of the relay"
                  {...len}
                  {...form.getInputProps("attributes.mountedDepth")}
                />
              </>
            )}
          </Stack>
        )}

        {kind === "TERMINAL_BLOCK" && (
          <Stack gap="xs">
            <Select
              label="Levels"
              data={Array.from({ length: MAX_TERMINAL_LEVELS }, (_, i) => String(i + 1))}
              allowDeselect={false}
              {...form.getInputProps("attributes.levels")}
            />
            <Switch
              label="End plate"
              description="Closes one side of each strip; switched on or off per strip on the platen"
              {...form.getInputProps("attributes.hasEndPlate", { type: "checkbox" })}
            />
            {v.attributes.hasEndPlate && (
              <SimpleGrid cols={3}>
                <NumberInput
                  label="Thickness"
                  {...mmInputProps}
                  {...form.getInputProps("attributes.endPlate.thickness")}
                />
                <Stack gap={4}>
                  <Text size="sm" fw={500}>
                    Side
                  </Text>
                  <SegmentedControl
                    size="xs"
                    data={[
                      { value: "LEFT", label: "Left" },
                      { value: "RIGHT", label: "Right" },
                    ]}
                    {...form.getInputProps("attributes.endPlate.side")}
                  />
                </Stack>
                <TextInput
                  label="Part number"
                  placeholder="Optional"
                  {...form.getInputProps("attributes.endPlate.partNumber")}
                />
              </SimpleGrid>
            )}
          </Stack>
        )}
        {kind === "GROUND_TERMINAL" && (
          <Text size="sm" c="dimmed">
            Ground terminals are always 1 level, drawn green/yellow.
          </Text>
        )}

        {kind === "FUSE" && (
          <SimpleGrid cols={2}>
            <NumberInput
              label="Amperage"
              suffix=" A"
              decimalScale={2}
              allowNegative={false}
              {...form.getInputProps("attributes.amperage")}
            />
            <NumberInput
              label="Poles"
              allowDecimal={false}
              allowNegative={false}
              {...form.getInputProps("attributes.poles")}
            />
          </SimpleGrid>
        )}

        {hasElectrical(kind) && (
          <SimpleGrid cols={2}>
            <TextInput
              label={kind === "RELAY" ? "Coil voltage" : "Input voltage"}
              placeholder="e.g. 24VDC, 230VAC"
              {...form.getInputProps("inputVoltage")}
            />
            <Select
              label="Phases"
              placeholder="DC / not applicable"
              data={[
                { value: "1", label: "1 phase" },
                { value: "3", label: "3 phases" },
              ]}
              clearable
              value={v.phases === "" ? null : v.phases}
              onChange={(p) => form.setFieldValue("phases", p ?? "")}
              error={form.errors.phases}
            />
          </SimpleGrid>
        )}

        {/* ── Rail mounting ── */}
        {standardLike(kind) && (
          <>
            <Switch
              label="Mounts on DIN rail"
              {...form.getInputProps("railMount", { type: "checkbox" })}
            />
            {canExpand(kind) && (
              <Switch
                label="Expandable"
                description="Placed as a row of identical modules side by side (a count), like a terminal strip"
                {...form.getInputProps("expandable", { type: "checkbox" })}
              />
            )}
          </>
        )}
        {(isTerminal(kind) || (standardLike(kind) && v.railMount)) && (
          <SimpleGrid cols={2}>
            <Stack gap={4}>
              <NumberInput
                label="Rail edge offset"
                description={
                  onBase
                    ? "From the base's top edge to the rail's top edge"
                    : "From the part's top edge to the rail's top edge"
                }
                {...len}
                {...form.getInputProps("railEdgeOffset")}
              />
              <Tooltip
                label={
                  centred === null
                    ? `Needs a ${onBase ? "base " : ""}height of at least 35 mm`
                    : `Puts the ${onBase ? "base" : "part"}'s centre on the rail's centre line`
                }
              >
                <Button
                  variant="subtle"
                  size="compact-xs"
                  style={{ alignSelf: "flex-start" }}
                  data-disabled={centred === null || undefined}
                  onClick={centreOnRail}
                >
                  Centre on rail
                </Button>
              </Tooltip>
            </Stack>
            <Switch
              mt="lg"
              label="Snappable"
              description="Butts up against its neighbours on the rail"
              {...form.getInputProps("snappable", { type: "checkbox" })}
            />
          </SimpleGrid>
        )}

        <ImageField
          imagePath={currentImage}
          pending={imageChange !== null && imageChange !== "remove" ? imageChange.file : null}
          onPick={(file) => setImageChange({ file })}
          onRemove={() => setImageChange(component?.imagePath ? "remove" : null)}
        />

        {component && !builtIn && (
          <Switch
            label="Active"
            description="Inactive parts are hidden when adding to a layout; existing uses stay"
            {...form.getInputProps("active", { type: "checkbox" })}
          />
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending || image.isPending}>
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
