"""
Check what raw fields are actually populated in the parsed Sysmon events,
specifically for CredentialDumping (T1003) files.
"""
import sys
sys.path.insert(0, "src")
from pathlib import Path
from config import HOST_SPLUNK_DIR
from host_features import discover_log_files, load_sysmon_events
import pandas as pd

manifest = discover_log_files()

# Filter to CredentialDumping only
cred_files = manifest[manifest["label"] == "CredentialDumping"]
print(f"CredentialDumping files: {len(cred_files)}")
print(cred_files[["file_path","format"]].to_string())

# Parse just those files
raw = load_sysmon_events(cred_files)
print(f"\nTotal events: {len(raw)}")
print(f"Columns: {list(raw.columns)}")

# Show which EventIDs are present
print(f"\nEventID breakdown:")
print(raw["event_id"].value_counts().to_string())

# Show fill rates for key columns
key_cols = ["Image","ParentImage","CommandLine","TargetImage","GrantedAccess",
            "SourceImage","TargetFilename","IntegrityLevel","User"]
print(f"\nColumn fill rates (non-empty):")
for c in key_cols:
    if c in raw.columns:
        filled = (raw[c].fillna("") != "").sum()
        print(f"  {c:20s}: {filled:>6,} / {len(raw):,}  ({100*filled/len(raw):.1f}%)")

# Sample actual TargetImage and GrantedAccess for EventID 10
eid10 = raw[raw["event_id"] == 10]
if len(eid10):
    print(f"\nEventID 10 (ProcessAccess) samples — {len(eid10)} events:")
    cols10 = [c for c in ["Image","TargetImage","GrantedAccess"] if c in eid10.columns]
    print(eid10[cols10].drop_duplicates().head(20).to_string())
