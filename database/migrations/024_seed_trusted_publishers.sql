-- ===================================================================
-- VetraGuard IDS/IPS - Seed Trusted Publishers to global_config
-- ===================================================================

INSERT INTO global_config (key, value)
VALUES (
    'filter_engine.trusted_publishers',
    '["Microsoft Corporation", "Microsoft Windows", "Google LLC", "Google Inc.", "Mozilla Corporation", "Adobe Inc.", "Adobe Systems", "Apple Inc.", "Slack Technologies", "Zoom Video Communications", "Cisco Systems", "Dropbox Inc.", "Spotify AB", "JetBrains s.r.o.", "Canonical Ltd."]'
) ON CONFLICT (key) DO NOTHING;
