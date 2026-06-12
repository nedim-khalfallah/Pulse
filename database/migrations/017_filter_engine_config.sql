-- ===================================================================
-- VetraGuard — Filter Engine Global Config Keys
-- ===================================================================
-- Version: 1.0
-- Description: Inserts all global_config keys consumed by FilterEngine
--              and ExclusionEnricher. Values are JSONB (use quoted strings
--              for string values, bare true/false for booleans).
--
-- NOTE: global_config.value is JSONB, so string values must be
--       wrapped in double-quotes, e.g. '"true"'::jsonb not 'true'::jsonb
-- ===================================================================

-- Emergency kill switch
-- Set to false to instantly suspend all auto-enriched exclusions
-- (api_circl, api_virustotal) across every FilterEngine instance.
-- Takes effect within 60 seconds (next TTL cache refresh cycle).
INSERT INTO global_config (key, value, description)
VALUES (
    'filter_engine.auto_enriched_enabled',
    'true'::jsonb,
    'Emergency kill switch. Set to false to suspend all auto-enriched '
    'global exclusions (api_circl, api_virustotal) instantly across all '
    'detection engine instances. Takes effect within 60 seconds.'
)
ON CONFLICT (key) DO NOTHING;

-- Learning mode duration
-- New sensors spend this many days in learning mode before auto-transitioning
-- to active. During learning, all alerts are suppressed in the DB so clients
-- never see a false-positive flood on day one.
INSERT INTO global_config (key, value, description)
VALUES (
    'filter_engine.learning_mode_days',
    '14'::jsonb,
    'Number of days a newly registered sensor spends in learning mode '
    'before automatically transitioning to active status. During this '
    'period all alerts are written with current_state = suppressed.'
)
ON CONFLICT (key) DO NOTHING;

-- Shadow period for analyst-created exclusions (source = manual / from_alert)
-- Rule is created but events still pass through for this many days.
-- Analyst can inspect what would have been filtered before committing.
INSERT INTO global_config (key, value, description)
VALUES (
    'filter_engine.shadow_days.manual',
    '1'::jsonb,
    'Shadow observation period in days for analyst-created exclusions '
    '(source = manual or from_alert). Events are tagged but not dropped '
    'during this window so analysts can validate the rule before it enforces.'
)
ON CONFLICT (key) DO NOTHING;

-- Shadow period for CIRCL NSRL auto-enriched exclusions
-- CIRCL is highly trusted (NIST dataset) but we still observe for 7 days
-- to catch any false confidence (e.g. hash collision edge cases).
INSERT INTO global_config (key, value, description)
VALUES (
    'filter_engine.shadow_days.api_circl',
    '7'::jsonb,
    'Shadow observation period in days for exclusions auto-enriched from '
    'the CIRCL NSRL dataset. CIRCL is highly trusted but a 7-day shadow '
    'window allows anomaly detection before live enforcement.'
)
ON CONFLICT (key) DO NOTHING;

-- Shadow period for VirusTotal auto-enriched exclusions
-- VT verdicts can be manipulated (APT pre-staging), so we observe longer.
INSERT INTO global_config (key, value, description)
VALUES (
    'filter_engine.shadow_days.api_virustotal',
    '14'::jsonb,
    'Shadow observation period in days for exclusions auto-enriched from '
    'VirusTotal. VT verdicts can be gamed (e.g. APT hash pre-staging), so '
    'a longer shadow window catches anomalous suppression before enforcement.'
)
ON CONFLICT (key) DO NOTHING;

-- Cross-client promotion threshold
-- When this many different clients have independently created the same
-- manual exclusion, it becomes a global promotion candidate for super_admin review.
INSERT INTO global_config (key, value, description)
VALUES (
    'filter_engine.cross_client_threshold',
    '5'::jsonb,
    'Number of distinct clients that must independently create the same '
    'manual exclusion before it is promoted as a global exclusion candidate '
    'for super_admin review. Lower = faster propagation, higher = more certainty.'
)
ON CONFLICT (key) DO NOTHING;

-- ===================================================================
-- END OF MIGRATION
-- ===================================================================
