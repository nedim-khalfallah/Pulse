import io
import json
import logging
import pathlib
import pandas as pd
import paramiko

logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(levelname)-7s  %(message)s")
logger = logging.getLogger("export_benign_flows")

_SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
_ML_V3_ROOT = _SCRIPT_DIR.parent
_OUTPUT_PATH = _ML_V3_ROOT / "data" / "network" / "benign_flows.parquet"

# VPS Credentials
VPS_HOST = "vps-f16e8d14.vps.ovh.net"
VPS_USER = "ubuntu"
VPS_PASS = r"Bradaris147.ovh"

def main():
    logger.info("Connecting to production VPS (%s)...", VPS_HOST)
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    
    try:
        ssh.connect(VPS_HOST, username=VPS_USER, password=VPS_PASS, timeout=30)
        logger.info("Connected to VPS! Streaming clean connection telemetry...")
        
        # We query up to 100,000 connection_established events with data flow (src_bytes > 0)
        # We export as CSV using COPY to STDOUT for fast and reliable streaming over SSH
        sql_cmd = (
            "COPY ("
            "  SELECT event_timestamp, payload "
            "  FROM telemetry_events "
            "  WHERE event_type = 'connection_established' "
            "    AND (payload->>'src_bytes')::float > 0 "
            "  LIMIT 100000"
            ") TO STDOUT WITH CSV HEADER"
        )
        
        docker_cmd = f'docker exec -i pulse-db psql -U postgres -d pulse -c "{sql_cmd}"'
        
        stdin, stdout, stderr = ssh.exec_command(docker_cmd)
        
        # Read the raw stream
        raw_data = stdout.read().decode('utf-8', errors='ignore')
        err_data = stderr.read().decode('utf-8', errors='ignore')
        
        if err_data:
            logger.warning("Stderr received: %s", err_data)
            
        logger.info("Finished streaming. Parsing CSV...")
        df_raw = pd.read_csv(io.StringIO(raw_data))
        logger.info("Loaded %d raw telemetry rows. Expanding JSON payloads...", len(df_raw))
        
        # Expand the JSON payload column into individual columns
        payloads = []
        for val in df_raw["payload"]:
            if pd.isna(val):
                payloads.append({})
            else:
                try:
                    payloads.append(json.loads(val))
                except Exception:
                    payloads.append({})
                    
        df_payload = pd.DataFrame(payloads, index=df_raw.index)
        
        # Merge back
        df_final = pd.concat([df_raw.drop(columns=["payload"]), df_payload], axis=1)
        
        # Set label to "Benign" since this is clean production traffic
        df_final["label"] = "Benign"
        
        # Save local parquet
        _OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        df_final.to_parquet(_OUTPUT_PATH, index=False)
        logger.info("Successfully exported and saved benign flows to %s", _OUTPUT_PATH)
        logger.info("Dataset shape: %s", df_final.shape)
        
    except Exception as e:
        logger.error("Failed to export benign flows: %s", e)
    finally:
        ssh.close()
        logger.info("SSH connection closed.")

if __name__ == "__main__":
    main()
