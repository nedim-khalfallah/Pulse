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
        
        print("\n--- pulse-engine logs ---")
        stdin, stdout, stderr = ssh.exec_command("docker logs --tail 100 pulse-engine")
        stdout.channel.recv_exit_status()
        print(stdout.read().decode('utf-8', errors='ignore').encode('ascii', errors='replace').decode('ascii'))
        print(stderr.read().decode('utf-8', errors='ignore').encode('ascii', errors='replace').decode('ascii'))
    except Exception as e:
        print(f"Error: {e}")
    finally:
        ssh.close()

if __name__ == "__main__":
    main()
