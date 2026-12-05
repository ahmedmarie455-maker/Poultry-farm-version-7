# Supabase migration history recovery

**Status:** Recovered and byte-for-byte verified against the connected project's migration history.  
**Project:** `blhdqgzewggpubfxycwj`  
**Branch:** `feature/supabase-auth-integration`

The seven earlier migration files were missing from the repository even though the connected Supabase project had already applied them. Their original SQL was recovered from the project's `supabase_migrations.schema_migrations` history records. Each recovered file was compared byte-for-byte with the corresponding stored `statements` payload; all seven comparisons matched.

Recovered files:

1. `20261203174002_initial_foundation.sql`
2. `20261203174507_move_security_helpers_private.sql`
3. `20261203174725_policy_and_foreign_key_indexes.sql`
4. `20261203174809_grant_membership_helper_for_rls.sql`
5. `20261203210221_create_production_cycle_management.sql`
6. `20261203210229_tighten_planned_cycle_date_rule.sql`
7. `20261203214821_add_actual_cycle_stocking_and_start_workflow.sql`

The repository now contains all nine migration files corresponding to the nine applied migration-history records, including the two later master-data/inventory migrations already present.

## Safety boundary

- Recovery only adds the original SQL files to Git; it does not execute SQL against the hosted database.
- Do not replay these already-applied migrations on the connected production project.
- Before using Supabase CLI against this project, compare local and remote migration histories and reconcile with the appropriate history-repair workflow; do not blindly run `db push`.
- Future schema changes must be authored as new timestamped migrations, reviewed, tested in a separate staging project, and only then considered for production.
