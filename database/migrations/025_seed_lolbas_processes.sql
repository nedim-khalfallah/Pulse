-- ===================================================================
-- VetraGuard IDS/IPS - Seed LoLBAS Processes to global_config
-- ===================================================================

INSERT INTO global_config (key, value)
VALUES (
    'filter_engine.lolbas_processes',
    '["powershell.exe", "pwsh.exe", "cmd.exe", "wscript.exe", "cscript.exe", "mshta.exe", "rundll32.exe", "regsvr32.exe", "certutil.exe", "bitsadmin.exe", "msiexec.exe", "wmic.exe", "schtasks.exe", "at.exe", "net.exe", "net1.exe", "sc.exe", "reg.exe", "bcdedit.exe", "vssadmin.exe", "nltest.exe"]'
) ON CONFLICT (key) DO NOTHING;
