-- Safety controller kind (owner, 2026-12-14): safety controllers (PNOZmulti, Flexi Soft…) get
-- their own kind, with the Standard fields and their own colour. Placed right after SAFETY,
-- because the catalog is sorted by kind.

-- AlterEnum
ALTER TYPE "ComponentKind" ADD VALUE 'SAFETY_CONTROLLER' AFTER 'SAFETY';

-- Hand-written (prisma/sql/constraints.sql): safety controllers can be expandable too. kind is
-- compared as text: the new enum value can't be used in the transaction that adds it.
ALTER TABLE components DROP CONSTRAINT components_expandable_kind;
ALTER TABLE components
  ADD CONSTRAINT components_expandable_kind
  CHECK (NOT expandable OR kind::text IN ('STANDARD', 'SAFETY', 'SAFETY_CONTROLLER', 'FUSE'));
