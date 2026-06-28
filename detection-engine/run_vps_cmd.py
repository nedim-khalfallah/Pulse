import paramiko

hostname = "vps-f16e8d14.vps.ovh.net"
username = "ubuntu"
password = r"Bradaris147.ovh"

def main():
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        ssh.connect(hostname, username=username, password=password, timeout=15)
        print("Connected to VPS!")
        
        print("\n--- DB Update ---")
        stdin, stdout, stderr = ssh.exec_command('docker exec pulse-db psql -U postgres -d pulse -c "UPDATE clients SET deleted_at = NULL WHERE id = 1;"')
        stdout.channel.recv_exit_status()
        print(stdout.read().decode('utf-8', errors='ignore'))
        print(stderr.read().decode('utf-8', errors='ignore'))
    except Exception as e:
        print(f"Error: {e}")
    finally:
        ssh.close()

if __name__ == "__main__":
    main()
