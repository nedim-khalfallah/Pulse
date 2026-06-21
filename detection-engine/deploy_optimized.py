import paramiko
import os
import subprocess
import logging
import sys
import zipfile

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger("deploy")

hostname = "vps-f16e8d14.vps.ovh.net"
username = "ubuntu"
password = r"Bradaris147.ovh"

exclude_keywords = [
    "verify_sprint2_local",
    "test_sprint4",
    "trace_alert",
    "run_vps_cmd",
    "deploy_all",
    "deploy_optimized",
    ".gemini",
    "walkthrough.md",
    "task.md",
    "implementation_plan.md",
    ".git",
]

def get_git_files():
    try:
        out = subprocess.check_output(["git", "status", "--porcelain"], text=True)
        files = []
        for line in out.splitlines():
            line = line.strip()
            if not line:
                continue
            parts = line.split(None, 1)
            if len(parts) < 2:
                continue
            status, path = parts
            path = path.replace("\\", "/")
            
            # Filter exclusions
            should_exclude = False
            for kw in exclude_keywords:
                if kw in path:
                    should_exclude = True
                    break
            if should_exclude:
                continue
                
            files.append(path)
        return files
    except Exception as e:
        logger.error(f"Failed to get files from git: {e}")
        return []

def make_remote_dir(sftp, remote_directory):
    path_parts = remote_directory.split('/')
    current_path = ""
    for part in path_parts:
        if not part:
            continue
        current_path += "/" + part
        try:
            sftp.stat(current_path)
        except IOError:
            logger.info(f"Creating remote directory: {current_path}")
            sftp.mkdir(current_path)

def run_ssh_command(ssh, cmd):
    logger.info(f"Executing remote command: {cmd}")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    exit_status = stdout.channel.recv_exit_status()
    out = stdout.read().decode('utf-8', errors='ignore')
    err = stderr.read().decode('utf-8', errors='ignore')
    
    if out.strip():
        print(out.encode('ascii', errors='replace').decode('ascii'))
    if err.strip():
        print(err.encode('ascii', errors='replace').decode('ascii'), file=sys.stderr)
    return exit_status

def main():
    repo_root = "c:/VetraGuard"
    modified_files = get_git_files()
    
    # Always include the retrained host model files
    host_model_files = [
        "detection-engine/ml_v3/models/host/stage1/host_stage1.joblib",
        "detection-engine/ml_v3/models/host/stage1/host_stage1_calibrator.joblib",
        "detection-engine/ml_v3/models/host/stage1/stage1_threshold.json",
        "detection-engine/ml_v3/models/host/stage2/host_stage2_direct.joblib",
        "detection-engine/ml_v3/models/host/stage2/host_stage2_calibrator.joblib",
        "detection-engine/ml_v3/models/host/stage2/host_stage2_thresholds.json",
        "detection-engine/ml_v3/models/host/stage2/stage2_class_names.json",
    ]
    for mf in host_model_files:
        if mf not in modified_files:
            modified_files.append(mf)

    # Always include the retrained network model files
    network_model_files = [
        "detection-engine/ml_v3/models/network/network_rf.joblib",
        "detection-engine/ml_v3/models/network/network_xgb.joblib",
        "detection-engine/ml_v3/models/network/network_meta.joblib",
        "detection-engine/ml_v3/models/network/network_tabnet.zip",
        "detection-engine/ml_v3/models/network/network_calibrator.joblib",
        "detection-engine/ml_v3/models/network/network_thresholds.json",
        "detection-engine/ml_v3/models/network/network_metadata.json",
    ]
    for mf in network_model_files:
        if mf not in modified_files:
            modified_files.append(mf)

    if not modified_files:
        logger.info("No modified or untracked files to deploy.")
        return

    logger.info(f"Found {len(modified_files)} files to deploy:")
    for f in modified_files:
        print(f"  - {f}")

    logger.info("Connecting to VPS...")
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    
    try:
        ssh.connect(hostname, username=username, password=password, timeout=15)
        logger.info("Connected to VPS!")
        
        sftp = ssh.open_sftp()
        
        # 1. Upload files
        for rel_path in modified_files:
            local_path = os.path.join(repo_root, rel_path).replace("\\", "/")
            remote_path = f"/home/ubuntu/pulse/{rel_path}"
            
            # Ensure remote directory exists
            remote_dir = os.path.dirname(remote_path).replace("\\", "/")
            make_remote_dir(sftp, remote_dir)
            
            if rel_path == "detection-engine/ml_v3/models/network/network_rf.joblib":
                # Zip it first
                local_zip = os.path.join(repo_root, "detection-engine/ml_v3/models/network/network_rf.zip").replace("\\", "/")
                remote_zip = remote_path.replace(".joblib", ".zip")
                
                logger.info(f"Zipping {local_path} -> {local_zip}...")
                with zipfile.ZipFile(local_zip, 'w', zipfile.ZIP_DEFLATED) as zipf:
                    zipf.write(local_path, os.path.basename(local_path))
                
                logger.info(f"Uploading zipped: {local_zip} -> {remote_zip}")
                sftp.put(local_zip, remote_zip)
                
                # Cleanup local zip
                try:
                    os.remove(local_zip)
                except Exception as e:
                    logger.warning(f"Failed to remove local zip file: {e}")
            else:
                logger.info(f"Uploading: {local_path} -> {remote_path}")
                sftp.put(local_path, remote_path)
            
        sftp.close()
        logger.info("All files uploaded successfully!")
        
        # 1.5 Extract network_rf.zip on VPS
        if "detection-engine/ml_v3/models/network/network_rf.joblib" in modified_files:
            logger.info("Extracting network_rf.zip on VPS...")
            extract_cmd = "cd /home/ubuntu/pulse/detection-engine/ml_v3/models/network && python3 -c \"import zipfile; zipf = zipfile.ZipFile('network_rf.zip', 'r'); zipf.extractall('.'); zipf.close()\" && rm network_rf.zip"
            run_ssh_command(ssh, extract_cmd)
        
        # 2. Run DB migrations on VPS
        logger.info("Running SQL migrations on VPS database...")
        migrations = [
            "database/migrations/027_add_needs_review_state.sql",
            "database/migrations/028_sensor_endpoint_profile.sql",
            "database/migrations/029_ml_feedback.sql",
            "database/migrations/030_per_client_ml_thresholds.sql",
            "database/migrations/031_sensor_suspended_status.sql",
        ]
        
        for m in migrations:
            remote_sql_path = f"/home/ubuntu/pulse/{m}"
            check_cmd = f"test -f {remote_sql_path}"
            if run_ssh_command(ssh, check_cmd) == 0:
                logger.info(f"Applying migration: {m}")
                migrate_cmd = f"cat {remote_sql_path} | docker exec -i pulse-db psql -U postgres -d pulse"
                run_ssh_command(ssh, migrate_cmd)
            else:
                logger.warning(f"Migration file {remote_sql_path} not found on VPS, skipping.")

        # 3. Determine docker compose command on the VPS
        exit_code = run_ssh_command(ssh, "docker compose version")
        compose_cmd = "docker compose" if exit_code == 0 else "docker-compose"
        
        # 4. Rebuild and restart modified services
        logger.info("Rebuilding and restarting pulse-backend, pulse-admin, and pulse-engine...")
        build_cmd = f"cd /home/ubuntu/pulse && {compose_cmd} up --build -d pulse-backend pulse-admin pulse-engine"
        run_ssh_command(ssh, build_cmd)
        
        # 5. Verify container status
        logger.info("Checking remote container status...")
        run_ssh_command(ssh, "docker ps")
        
        logger.info("DEPLOYMENT COMPLETED SUCCESSFULLY!")
        
    except Exception as e:
        logger.error(f"Deployment failed: {e}")
    finally:
        ssh.close()
        logger.info("SSH connection closed.")

if __name__ == "__main__":
    main()
