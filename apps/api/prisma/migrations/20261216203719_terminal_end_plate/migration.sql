-- AlterTable
ALTER TABLE "placements" ADD COLUMN     "end_plate" BOOLEAN NOT NULL DEFAULT false;

-- End plates are for terminal block strips only. Only those have a colour (NULL for every
-- other kind), so a plate needs one; the API checks the kind. Mirrored in sql/constraints.sql.
ALTER TABLE placements
  ADD CONSTRAINT placements_end_plate
  CHECK (NOT end_plate OR color IS NOT NULL);
