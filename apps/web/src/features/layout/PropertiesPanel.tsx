import {
  DEFAULT_TERMINAL_COLOR,
  endPlateOf,
  hasStripOptions,
  hasWarning,
  isProfile,
  isStrip,
  isTerminalKind,
  lengthAlongRail,
  MAX_STRIP_COUNT,
  rotateInPlace,
  TerminalColor,
  ROTATIONS,
  stockLength,
  terminalLevels,
  toMm,
  WIRE_SPACE,
  toUnits,
  type LayoutWarnings,
  type Placement,
  type Rotation,
  type UpdatePlacementInput,
  withEndPlate,
} from "@cabinet-planner/shared";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  CheckIcon,
  ColorSwatch,
  Divider,
  Group,
  Image,
  List,
  NumberInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { useState } from "react";
import { imageUrl } from "../../lib/api";
import { formatDims, formatMm } from "../../lib/format";
import { COMPONENT_KIND_LABELS, TERMINAL_COLOR_LABELS } from "../catalog/labels";
import type { kindColors } from "./colors";

interface Props {
  placement: Placement;
  colors: ReturnType<typeof kindColors>;
  warnings: LayoutWarnings | undefined;
  /** Tags or part numbers of other placements, for the overlap list. */
  nameOf: (id: number) => string;
  editable: boolean;
  topZ: number;
  onChange: (patch: UpdatePlacementInput) => void;
  /** Typed X / Y, snapped like a drag (a part on a rail stays on it). */
  onMoveTo: (to: { x?: number; y?: number }) => void;
  onDelete: () => void;
}

/** Selected placement: position, rotation, length, tag, lock, and its catalog data. */
export function PropertiesPanel({
  placement: p,
  colors,
  warnings,
  nameOf,
  editable,
  topZ,
  onChange,
  onMoveTo,
  onDelete,
}: Props) {
  const canEdit = editable && !p.locked;
  const profile = isProfile(p.part.kind);
  const stock = stockLength(p.part);
  const levels = terminalLevels(p.part);
  const onRail = p.railId !== null;

  return (
    <Stack gap="sm">
      <div>
        <Text fw={600}>
          {p.part.manufacturer} {p.part.partNumber}
        </Text>
        <Text size="xs" c="dimmed">
          {COMPONENT_KIND_LABELS[p.part.kind]}
          {levels > 0 && ` · ${levels} level${levels === 1 ? "" : "s"}`}
          {p.part.code && ` · ${p.part.code}`}
        </Text>
        {p.part.description && <Text size="xs">{p.part.description}</Text>}
        {!p.part.active && (
          <Badge size="xs" color="gray" mt={4}>
            Inactive in the catalog
          </Badge>
        )}
      </div>

      {p.part.imagePath && (
        <a
          href={imageUrl(p.part.imagePath)}
          target="_blank"
          rel="noreferrer"
          title="Open full size"
        >
          <Image
            src={imageUrl(p.part.imagePath)}
            alt={`${p.part.manufacturer} ${p.part.partNumber}`}
            mah={180}
            fit="contain"
            radius="sm"
            bd="1px solid var(--mantine-color-gray-3)"
          />
        </a>
      )}

      {hasWarning(warnings) && warnings && (
        <Alert color="red" p="xs">
          <List size="xs">
            {warnings.outside && <List.Item>Sticks out past the platen</List.Item>}
            {warnings.overlaps.length > 0 && (
              <List.Item>Overlaps {warnings.overlaps.map(nameOf).join(", ")}</List.Item>
            )}
            {warnings.tooLong && stock !== null && (
              <List.Item>Longer than the {formatMm(stock)} stock length</List.Item>
            )}
            {warnings.offRail && <List.Item>Hangs past the end of its rail</List.Item>}
            {warnings.wireSpace.length > 0 && (
              <List.Item>
                {isTerminalKind(p.part.kind)
                  ? `Its wire space (${toMm(WIRE_SPACE)} mm) has ${warnings.wireSpace.map(nameOf).join(", ")} in it`
                  : `In the wire space of ${warnings.wireSpace.map(nameOf).join(", ")}`}
              </List.Item>
            )}
          </List>
        </Alert>
      )}

      <TextField
        label="Tag"
        placeholder="-K1"
        value={p.tag ?? ""}
        disabled={!canEdit}
        onCommit={(tag) => onChange({ tag })}
      />

      {isStrip(p.part) && (
        <StripFields
          placement={p}
          colors={colors}
          levels={levels}
          disabled={!canEdit}
          onChange={onChange}
        />
      )}

      <SimpleGrid cols={2} spacing="xs">
        <MmField label="X" value={p.x} disabled={!canEdit} onCommit={(x) => onMoveTo({ x })} />
        <MmField label="Y" value={p.y} disabled={!canEdit} onCommit={(y) => onMoveTo({ y })} />
      </SimpleGrid>
      <Text size="xs" c="dimmed" mt={-6}>
        Top-left corner, from the platen&apos;s top-left. Y down.
      </Text>
      {onRail && (
        <Group gap="xs" justify="space-between">
          <Text size="xs">On rail {nameOf(p.railId ?? 0)}: slides along it and moves with it.</Text>
          {canEdit && (
            <Button size="compact-xs" variant="subtle" onClick={() => onChange({ railId: null })}>
              Take off
            </Button>
          )}
        </Group>
      )}

      {profile && p.length !== null && (
        <MmField
          label="Length"
          value={p.length}
          min={1}
          disabled={!canEdit}
          onCommit={(length) => length > 0 && onChange({ length })}
        />
      )}

      <div>
        <Text size="sm" fw={500} mb={4}>
          Rotation
        </Text>
        <SegmentedControl
          size="xs"
          fullWidth
          disabled={!canEdit || onRail}
          data={ROTATIONS.map((r) => ({
            value: String(r),
            label: profile ? (r === 0 ? "0° ↔ horizontal" : "90° ↕ vertical") : `${r}°`,
          }))}
          value={String(p.rotation)}
          onChange={(value) => {
            const rotation = Number(value) as Rotation;
            onChange({ rotation, ...rotateInPlace(p, rotation) });
          }}
        />
        {onRail && (
          <Text size="xs" c="dimmed" mt={2}>
            Turns with its rail.
          </Text>
        )}
      </div>

      <Switch
        label="Locked"
        description="Can't be moved or edited until unlocked"
        checked={p.locked}
        disabled={!editable}
        onChange={(e) => onChange({ locked: e.currentTarget.checked })}
      />

      {editable && (
        <Group gap="xs">
          <Button
            size="xs"
            variant="default"
            disabled={!canEdit || p.zIndex === topZ}
            onClick={() => onChange({ zIndex: topZ + 1 })}
          >
            Bring to front
          </Button>
          <Button size="xs" color="red" variant="light" disabled={!canEdit} onClick={onDelete}>
            Delete
          </Button>
        </Group>
      )}

      <Divider />
      <Text size="xs" c="dimmed">
        {profile
          ? `Profile ${formatMm(p.part.width)} wide${p.part.depth > 0 ? `, ${formatMm(p.part.depth)} high` : ""}${stock !== null ? `, stock ${formatMm(stock)}` : ""}`
          : `W × H × D ${formatDims(p.part.width, p.part.height, p.part.depth)}`}
        {p.part.railMount &&
          p.part.railEdgeOffset !== null &&
          ` · rail offset ${formatMm(p.part.railEdgeOffset)}`}
      </Text>
    </Stack>
  );
}

/** A mm input that saves on blur or Enter (not on every keystroke). */
function MmField({
  label,
  value,
  disabled,
  min,
  onCommit,
}: {
  label: string;
  value: number;
  disabled: boolean;
  min?: number;
  onCommit: (units: number) => void;
}) {
  const [draft, setDraft] = useState<number | string>(toMm(value));
  // Follow outside changes (dragging, undo) unless the user is typing.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(toMm(value));
  }
  const commit = () => {
    if (typeof draft !== "number") return setDraft(toMm(value));
    const units = toUnits(draft);
    if (units !== value) onCommit(units);
  };
  return (
    <NumberInput
      label={label}
      size="xs"
      decimalScale={1}
      suffix=" mm"
      min={min}
      value={draft}
      disabled={disabled}
      onChange={setDraft}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

/** Strip (terminals or an expandable part): count, and for terminal blocks the group label, colour and bridges. */
function StripFields({
  placement: p,
  colors,
  levels,
  disabled,
  onChange,
}: {
  placement: Placement;
  colors: ReturnType<typeof kindColors>;
  levels: number;
  disabled: boolean;
  onChange: (patch: UpdatePlacementInput) => void;
}) {
  const color = p.color ?? DEFAULT_TERMINAL_COLOR;
  const terminal = isTerminalKind(p.part.kind);
  const plate = endPlateOf(p.part);
  return (
    <Stack gap="xs">
      <Divider label={terminal ? "Terminal strip" : "Row of modules"} labelPosition="left" />
      <CountField
        label={terminal ? "Terminals" : "Modules"}
        value={p.count}
        disabled={disabled}
        onCommit={(count) => onChange({ count })}
      />
      <Text size="xs" c="dimmed" mt={-6}>
        {formatMm(lengthAlongRail(p))} along the rail. It grows from its start end.
      </Text>
      {plate && (
        <Switch
          size="xs"
          label="End plate"
          description={[
            `${formatMm(plate.thickness)}, ${plate.side === "LEFT" ? "left (start)" : "right (far)"} end`,
            plate.partNumber,
          ]
            .filter(Boolean)
            .join(" · ")}
          checked={p.endPlate}
          disabled={disabled}
          // The terminals stay where they are; a plate on the start end moves the strip's corner.
          onChange={(e) => {
            const on = e.currentTarget.checked;
            onChange({ endPlate: on, ...withEndPlate(p, on) });
          }}
        />
      )}
      {hasStripOptions(p.part.kind) && (
        <>
          <TextField
            label="Group label"
            placeholder="X1"
            value={p.groupLabel ?? ""}
            disabled={disabled}
            onCommit={(groupLabel) => onChange({ groupLabel })}
          />
          <div>
            <Text size="sm" fw={500} mb={4}>
              Colour
            </Text>
            <Group gap={6}>
              {TerminalColor.options.map((c) => (
                <Tooltip key={c} label={TERMINAL_COLOR_LABELS[c]}>
                  <ColorSwatch
                    component="button"
                    type="button"
                    aria-label={TERMINAL_COLOR_LABELS[c]}
                    color={colors.terminal[c].fill}
                    size={22}
                    disabled={disabled}
                    style={{ cursor: disabled ? "default" : "pointer" }}
                    onClick={() => c !== color && onChange({ color: c })}
                  >
                    {c === color && <CheckIcon size={10} color={colors.terminal[c].text} />}
                  </ColorSwatch>
                </Tooltip>
              ))}
            </Group>
          </div>
          <Checkbox.Group
            label="Bridged levels"
            description="A bridge joins every terminal of the strip on that level"
            value={p.bridgedLevels.map(String)}
            onChange={(v) => onChange({ bridgedLevels: v.map(Number) })}
          >
            <Group gap="sm" mt={4}>
              {Array.from({ length: levels }, (_, i) => (
                <Checkbox
                  key={i}
                  size="xs"
                  value={String(i + 1)}
                  label={`Level ${i + 1}`}
                  disabled={disabled}
                />
              ))}
            </Group>
          </Checkbox.Group>
        </>
      )}
    </Stack>
  );
}

/** Number of terminals; saves on blur or Enter. */
function CountField({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onCommit: (count: number) => void;
}) {
  const [draft, setDraft] = useState<number | string>(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = () => {
    if (typeof draft !== "number" || draft < 1 || draft > MAX_STRIP_COUNT) return setDraft(value);
    if (draft !== value) onCommit(draft);
  };
  return (
    <NumberInput
      label={label}
      size="xs"
      min={1}
      max={MAX_STRIP_COUNT}
      allowDecimal={false}
      allowNegative={false}
      value={draft}
      disabled={disabled}
      onChange={setDraft}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

function TextField({
  label,
  placeholder,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  placeholder?: string;
  value: string;
  disabled: boolean;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = () => draft.trim() !== value && onCommit(draft.trim());
  return (
    <TextInput
      label={label}
      size="xs"
      placeholder={placeholder}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}
