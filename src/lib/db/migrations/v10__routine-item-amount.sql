-- Pre-filled amount for a Routine item (a Replenish amount in oz today).
-- Nullable with no default: items created on v9 have no amount, read NULL,
-- and keep completing exactly as before. No backfill, no rewrite.
ALTER TABLE routine_entry_type ADD COLUMN numeric_value REAL;
