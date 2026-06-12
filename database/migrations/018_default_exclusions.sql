-- ===================================================================
-- VetraGuard — Default Global Exclusions (Seed Data)
-- ===================================================================
-- Version: 1.0
-- Description: Migrates all hardcoded bypasses from ml_detector.py into
--              database-driven global exclusions. These rules apply to
--              every client (client_id = NULL) and are auto_approved so
--              they enforce immediately (no shadow period).
--
-- After this migration runs, the corresponding hardcoded bypasses in
-- ml_detector.py MUST be removed (Phase 3 of the implementation plan).
--
-- Rules in this file:
--   1. Loopback network traffic    (127.0.0.1, ::1)
--   2. Common browsers             (Chrome, Edge, Firefox, Brave, Opera)
--   3. IDE and developer tools     (VS Code, language server, Git, Node)
--   4. VetraGuard diagnostic scripts (python.exe + admin script cmdline)
-- ===================================================================

-- ===================================================================
-- Rule 1: Loopback network traffic
-- ===================================================================
-- Rationale: Network events with src or dst on the loopback interface
-- (127.0.0.1 or ::1) are definitionally local and cannot represent
-- inbound or outbound attacks. They generate extremely high ML noise.
-- This is the most unambiguous global exclusion — no shadow needed.
INSERT INTO client_exclusions (
    client_id, sensor_id, name, description,
    source, shadow_until, auto_approved, conditions
)
VALUES (
    NULL, NULL,
    'Global: Loopback network traffic',
    'Network events where source or destination is the loopback interface '
    '(127.0.0.1 or ::1). These cannot represent external threats and generate '
    'extremely high-volume ML noise. Safe to exclude immediately.',
    'manual',
    NULL,   -- no shadow: this is unambiguous
    true,
    '{
        "operator": "or",
        "conditions": [
            {"field": "src_ip",         "operator": "equals", "value": "127.0.0.1"},
            {"field": "src_ip",         "operator": "equals", "value": "::1"},
            {"field": "dst_ip",         "operator": "equals", "value": "127.0.0.1"},
            {"field": "dst_ip",         "operator": "equals", "value": "::1"},
            {"field": "source_ip",      "operator": "equals", "value": "127.0.0.1"},
            {"field": "source_ip",      "operator": "equals", "value": "::1"},
            {"field": "destination_ip", "operator": "equals", "value": "127.0.0.1"},
            {"field": "destination_ip", "operator": "equals", "value": "::1"}
        ]
    }'::jsonb
)
ON CONFLICT DO NOTHING;

-- ===================================================================
-- Rule 2: Common web browsers
-- ===================================================================
-- Rationale: Browsers generate enormous volumes of normal network traffic
-- (DNS, HTTPS connections, WebSocket) that pattern-match heavily against
-- beacon detection, C2 polling, and data-exfiltration rules.
-- These processes are not in the LOLBAS list so a single-field condition
-- is permitted. Hashes will be auto-enriched by ExclusionEnricher once
-- process events with process_hash fields are observed.
INSERT INTO client_exclusions (
    client_id, sensor_id, name, description,
    source, shadow_until, auto_approved, conditions
)
VALUES (
    NULL, NULL,
    'Global: Common web browsers',
    'Standard consumer and enterprise web browsers. These generate high volumes '
    'of normal network traffic that triggers beacon/C2 false positives. '
    'Process hashes will be auto-enriched from CIRCL NSRL as they are observed.',
    'manual',
    NULL,
    true,
    '{
        "operator": "or",
        "conditions": [
            {"field": "process_name", "operator": "equals", "value": "chrome.exe"},
            {"field": "process_name", "operator": "equals", "value": "msedge.exe"},
            {"field": "process_name", "operator": "equals", "value": "firefox.exe"},
            {"field": "process_name", "operator": "equals", "value": "brave.exe"},
            {"field": "process_name", "operator": "equals", "value": "opera.exe"},
            {"field": "process_name", "operator": "equals", "value": "vivaldi.exe"},
            {"field": "process_name", "operator": "equals", "value": "iexplore.exe"}
        ]
    }'::jsonb
)
ON CONFLICT DO NOTHING;

-- ===================================================================
-- Rule 3: IDE and developer tools
-- ===================================================================
-- Rationale: Developer tools (VS Code, language servers, Git, Node) generate
-- high-frequency process events and outbound connections (LSP protocol,
-- package manager calls, version checks) that resemble lateral movement
-- or data exfiltration patterns in ML models.
-- These are not LOLBAS — safe to exclude on process name alone.
INSERT INTO client_exclusions (
    client_id, sensor_id, name, description,
    source, shadow_until, auto_approved, conditions
)
VALUES (
    NULL, NULL,
    'Global: IDE and developer tools',
    'VS Code and associated developer tools (language servers, git, node). '
    'These generate constant outbound connections (LSP, NPM, package checks) '
    'that produce lateral movement and exfiltration false positives in ML models.',
    'manual',
    NULL,
    true,
    '{
        "operator": "or",
        "conditions": [
            {"field": "process_name", "operator": "equals", "value": "code.exe"},
            {"field": "process_name", "operator": "equals", "value": "language_server.exe"},
            {"field": "process_name", "operator": "equals", "value": "git.exe"},
            {"field": "process_name", "operator": "equals", "value": "git-remote-https.exe"},
            {"field": "process_name", "operator": "equals", "value": "node.exe"},
            {"field": "process_name", "operator": "equals", "value": "antigravity.exe"},
            {"field": "process_name", "operator": "equals", "value": "nvsphelper64.exe"},
            {"field": "process_name", "operator": "equals", "value": "nvshare.exe"}
        ]
    }'::jsonb
)
ON CONFLICT DO NOTHING;

-- ===================================================================
-- Rule 4: VetraGuard diagnostic Python scripts
-- ===================================================================
-- Rationale: VetraGuard's own administrative scripts (vps_*.py, test_*.py,
-- etc.) are run by operators and intentionally simulate suspicious-looking
-- activity (SSH connections, DB queries, log parsing). This was previously
-- hardcoded in ml_detector.py.
-- NOTE: python.exe is NOT in the LOLBAS list, but we still use 2 conditions
-- here (process name + command line) as best practice for Python exclusions,
-- since malware commonly uses python.exe as a loader.
INSERT INTO client_exclusions (
    client_id, sensor_id, name, description,
    source, shadow_until, auto_approved, conditions
)
VALUES (
    NULL, NULL,
    'Global: VetraGuard diagnostic and administrative scripts',
    'VetraGuard operator scripts prefixed with vps_, trigger_, test_, check_, '
    'cleanup_, deploy_, or simulate_ run under python.exe and intentionally '
    'generate suspicious-looking telemetry. Two-condition rule (process + cmdline) '
    'prevents overly broad python.exe whitelisting. Migrated from ml_detector.py.',
    'manual',
    NULL,
    true,
    '{
        "operator": "and",
        "conditions": [
            {
                "field": "process_name",
                "operator": "equals",
                "value": "python.exe"
            },
            {
                "operator": "or",
                "conditions": [
                    {"field": "command_line", "operator": "wildcard", "value": "*vps_*"},
                    {"field": "command_line", "operator": "wildcard", "value": "*trigger_*"},
                    {"field": "command_line", "operator": "wildcard", "value": "*test_*"},
                    {"field": "command_line", "operator": "wildcard", "value": "*check_*"},
                    {"field": "command_line", "operator": "wildcard", "value": "*cleanup_*"},
                    {"field": "command_line", "operator": "wildcard", "value": "*deploy_*"},
                    {"field": "command_line", "operator": "wildcard", "value": "*simulate_*"},
                    {"field": "cmdline",      "operator": "wildcard", "value": "*vps_*"},
                    {"field": "cmdline",      "operator": "wildcard", "value": "*trigger_*"},
                    {"field": "cmdline",      "operator": "wildcard", "value": "*check_*"},
                    {"field": "cmdline",      "operator": "wildcard", "value": "*deploy_*"}
                ]
            }
        ]
    }'::jsonb
)
ON CONFLICT DO NOTHING;

-- ===================================================================
-- Verification query (run after migration to confirm seeding)
-- ===================================================================
-- SELECT id, name, source, auto_approved,
--        shadow_until IS NULL AS live_immediately
-- FROM client_exclusions
-- WHERE client_id IS NULL
-- ORDER BY id;
--
-- Expected: 4 rows, all with auto_approved = true and live_immediately = true

-- ===================================================================
-- END OF MIGRATION
-- ===================================================================
