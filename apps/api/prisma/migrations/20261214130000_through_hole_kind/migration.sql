-- Through-hole kind (owner, 2026-12-14): parts that mount in a hole in a cabinet face, never on
-- the platen (pushbuttons, pilot lights, connectors, HMIs, fans). A round or rectangular hole
-- that holds one has no size of its own: it takes the part's cut (body + clearance) from the
-- catalog, like a gland opening. Listed right after RELAY.

-- AlterEnum
ALTER TYPE "ComponentKind" ADD VALUE 'THROUGH_HOLE' AFTER 'RELAY';

-- Hand-written (prisma/sql/constraints.sql). kind is compared as text: the new enum value can't
-- be used in the transaction that adds it.

-- Openings: a round or rectangular hole has its own size, or none when it holds a part (whose
-- kind the API checks). Only holes hold parts.
ALTER TABLE cabinet_openings DROP CONSTRAINT cabinet_openings_shape;
ALTER TABLE cabinet_openings
  ADD CONSTRAINT cabinet_openings_shape
  CHECK (
       (kind::text = 'WINDOW'       AND width > 0 AND height > 0 AND diameter IS NULL AND gland_id IS NULL AND corner_radius IS NULL AND component_id IS NULL)
    OR (kind::text = 'RECT_HOLE'    AND ((width > 0 AND height > 0) OR (width IS NULL AND height IS NULL AND component_id IS NOT NULL))
                                    AND diameter IS NULL AND gland_id IS NULL AND corner_radius IS NULL)
    OR (kind::text = 'ROUND_HOLE'   AND (diameter > 0 OR (diameter IS NULL AND component_id IS NOT NULL))
                                    AND width IS NULL AND height IS NULL AND gland_id IS NULL AND corner_radius IS NULL)
    OR (kind::text = 'CABLE_GLAND'  AND gland_id IS NOT NULL AND width IS NULL AND height IS NULL AND diameter IS NULL AND corner_radius IS NULL
                                    AND component_id IS NULL)
    OR (kind::text = 'BOTTOM_PLATE' AND face = 'BOTTOM' AND width > 0 AND height > 0 AND diameter IS NULL AND gland_id IS NULL
                                    AND corner_radius >= 0 AND 2 * corner_radius <= LEAST(width, height) AND component_id IS NULL)
  );

-- Components: a through-hole part has a body size and never mounts on a rail.
ALTER TABLE components
  ADD CONSTRAINT components_through_hole
  CHECK (kind::text <> 'THROUGH_HOLE' OR (height > 0 AND NOT rail_mount AND rail_edge_offset IS NULL));
