/**
 * VetraGuard Mock Data Generator
 * Generates realistic test data for all database tables
 */

const { Client } = require('pg');
const bcrypt = require('bcrypt');

// Database connection configuration
const config = {
    host: process.argv[2] || 'localhost',
    port: parseInt(process.argv[3]) || 5432,
    user: process.argv[4] || 'postgres',
    password: process.argv[5] || '',
    database: 'vetraguard'
};

const client = new Client(config);

// Helper functions
const randomChoice = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const randomDate = (start, end) => new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));

// Generate realistic IP addresses
const generateIP = () => `192.168.${randomInt(1, 255)}.${randomInt(1, 255)}`;

// Generate MAC addresses
const generateMAC = () => {
    const hex = '0123456789ABCDEF';
    let mac = '';
    for (let i = 0; i < 6; i++) {
        mac += hex[randomInt(0, 15)] + hex[randomInt(0, 15)];
        if (i < 5) mac += ':';
    }
    return mac;
};

async function generateMockData() {
    try {
        await client.connect();
        console.log('\n✓ Connected to database');

        // ===================================================================
        // 1. USERS & ROLES
        // ===================================================================
        console.log('\n[1/8] Generating users and roles...');

        const passwordHash = await bcrypt.hash('VetraGuard2026!', 10);

        const users = [
            { email: 'admin@vetraguard.local', name: 'System Administrator', role: 'super_admin' },
            { email: 'john.analyst@vetraguard.local', name: 'John Analyst', role: 'analyst' },
            { email: 'jane.admin@vetraguard.local', name: 'Jane Admin', role: 'admin' },
            { email: 'mike.security@vetraguard.local', name: 'Mike Security', role: 'analyst' },
            { email: 'sarah.ops@vetraguard.local', name: 'Sarah Operations', role: 'admin' },
            { email: 'tom.viewer@vetraguard.local', name: 'Tom Viewer', role: 'viewer' },
            { email: 'lisa.analyst@vetraguard.local', name: 'Lisa Analyst', role: 'analyst' },
            { email: 'bob.security@vetraguard.local', name: 'Bob Security', role: 'analyst' },
            { email: 'alice.viewer@vetraguard.local', name: 'Alice Viewer', role: 'viewer' },
            { email: 'charlie.analyst@vetraguard.local', name: 'Charlie Analyst', role: 'analyst' }
        ];

        const userIds = {};
        for (const user of users) {
            const result = await client.query(
                'INSERT INTO users (email, full_name, is_active) VALUES ($1, $2, $3) RETURNING id',
                [user.email, user.name, true]
            );
            userIds[user.email] = result.rows[0].id;

            // Insert credentials
            await client.query(
                'INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, $2)',
                [userIds[user.email], passwordHash]
            );

            // Assign role
            const roleResult = await client.query('SELECT id FROM roles WHERE name = $1', [user.role]);
            if (roleResult.rows.length > 0) {
                await client.query(
                    'INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)',
                    [userIds[user.email], roleResult.rows[0].id, userIds['admin@vetraguard.local'] || null]
                );
            }
        }

        console.log(`  ✓ Created ${users.length} users`);

        // ===================================================================
        // 2. SENSORS
        // ===================================================================
        console.log('\n[2/8] Generating sensors...');

        const sensorTypes = ['host_sensor', 'network_sensor', 'cloud_sensor'];
        const sensorStatuses = ['active', 'inactive', 'maintenance'];
        const hostnames = [
            'web-server-01', 'db-server-01', 'app-server-01', 'mail-server-01',
            'file-server-01', 'web-server-02', 'app-server-02', 'workstation-01',
            'gateway-fw-01', 'switch-core-01', 'router-edge-01', 'vpn-gateway-01',
            'cloud-linux-01', 'cloud-win-01', 'backup-server-01'
        ];

        const sensorIds = [];
        for (let i = 0; i < 15; i++) {
            const sensorType = i < 8 ? 'host_sensor' : (i < 13 ? 'network_sensor' : 'cloud_sensor');
            const status = i < 10 ? 'active' : (i < 13 ? 'inactive' : 'maintenance');
            const serialNumber = `SN-${String(i + 1).padStart(6, '0')}-VG`;
            const hostname = hostnames[i];

            const metadata = {
                os: sensorType === 'host_sensor' ? randomChoice(['Windows Server 2022', 'Windows 11', 'Ubuntu 22.04']) : null,
                location: randomChoice(['Datacenter A', 'Datacenter B', 'Cloud Region US-East', 'Cloud Region EU-West']),
                department: randomChoice(['IT', 'Finance', 'HR', 'Operations', 'Development']),
                criticality: randomChoice(['high', 'medium', 'low'])
            };

            const result = await client.query(`
                INSERT INTO sensors (serial_number, hostname, sensor_type, status, ip_address, mac_address, software_version, last_seen_at, last_heartbeat_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                RETURNING id
            `, [
                serialNumber,
                hostname,
                sensorType,
                status,
                generateIP(),
                generateMAC(),
                '1.0.0',
                status === 'active' ? new Date() : randomDate(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), new Date()),
                status === 'active' ? new Date() : null
            ]);

            sensorIds.push(result.rows[0].id);

            // Insert sensor metadata
            await client.query(
                'INSERT INTO sensor_metadata (sensor_id, metadata) VALUES ($1, $2)',
                [result.rows[0].id, JSON.stringify(metadata)]
            );
        }

        console.log(`  ✓ Created ${sensorIds.length} sensors`);

        // ===================================================================
        // 3. DETECTION SIGNATURES
        // ===================================================================
        console.log('\n[3/8] Generating detection signatures...');

        const signatures = [
            { name: 'Suspicious Process Execution', severity: 'high', category: 'malware', mitre: ['T1059'] },
            { name: 'Unauthorized File Access', severity: 'medium', category: 'data_access', mitre: ['T1005'] },
            { name: 'Port Scan Detected', severity: 'medium', category: 'reconnaissance', mitre: ['T1046'] },
            { name: 'SQL Injection Attempt', severity: 'critical', category: 'web_attack', mitre: ['T1190'] },
            { name: 'Brute Force Login Attempt', severity: 'high', category: 'intrusion', mitre: ['T1110'] },
            { name: 'Data Exfiltration via DNS', severity: 'critical', category: 'data_exfiltration', mitre: ['T1048'] },
            { name: 'Malware Communication C2', severity: 'critical', category: 'malware', mitre: ['T1071'] },
            { name: 'Privilege Escalation Attempt', severity: 'high', category: 'privilege_escalation', mitre: ['T1068'] },
            { name: 'Suspicious Registry Modification', severity: 'medium', category: 'persistence', mitre: ['T1112'] },
            { name: 'Lateral Movement Detected', severity: 'high', category: 'lateral_movement', mitre: ['T1021'] },
            { name: 'Ransomware File Encryption', severity: 'critical', category: 'malware', mitre: ['T1486'] },
            { name: 'Credential Dumping', severity: 'high', category: 'credential_access', mitre: ['T1003'] },
            { name: 'Suspicious PowerShell Execution', severity: 'medium', category: 'execution', mitre: ['T1059.001'] },
            { name: 'DDoS Attack Pattern', severity: 'high', category: 'denial_of_service', mitre: ['T1498'] },
            { name: 'File Integrity Violation', severity: 'medium', category: 'defense_evasion', mitre: ['T1222'] },
            { name: 'Unauthorized Network Connection', severity: 'medium', category: 'command_control', mitre: ['T1071'] },
            { name: 'Phishing Email Detected', severity: 'low', category: 'initial_access', mitre: ['T1566'] },
            { name: 'Suspicious DLL Loading', severity: 'medium', category: 'execution', mitre: ['T1055'] },
            { name: 'Service Creation', severity: 'low', category: 'persistence', mitre: ['T1543'] },
            { name: 'Network Anomaly Detected', severity: 'low', category: 'discovery', mitre: ['T1046'] },
            { name: 'XSS Attack Attempt', severity: 'medium', category: 'web_attack', mitre: ['T1189'] },
            { name: 'Unauthorized API Access', severity: 'high', category: 'intrusion', mitre: ['T1190'] },
            { name: 'Zero-Day Exploit Signature', severity: 'critical', category: 'exploit', mitre: ['T1068'] },
            { name: 'Suspicious Scheduled Task', severity: 'low', category: 'persistence', mitre: ['T1053'] },
            { name: 'Insider Threat Behavior', severity: 'medium', category: 'collection', mitre: ['T1213'] }
        ];

        const signatureIds = [];
        for (const sig of signatures) {
            const ruleDefinition = {
                conditions: [
                    { field: 'event_type', operator: 'equals', value: 'process_create' },
                    { field: 'process_name', operator: 'matches', value: '.*cmd.*' }
                ],
                actions: ['generate_alert', 'log_event']
            };

            const result = await client.query(`
                INSERT INTO detection_signatures (signature_name, signature_version, severity, category, rule_definition, rule_format, description, mitre_attack_ids, is_enabled, created_by)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                RETURNING id
            `, [
                sig.name,
                '1.0',
                sig.severity,
                sig.category,
                JSON.stringify(ruleDefinition),
                'json',
                `Detection rule for ${sig.name}`,
                sig.mitre,
                true,
                userIds['admin@vetraguard.local']
            ]);

            signatureIds.push(result.rows[0].id);
        }

        console.log(`  ✓ Created ${signatureIds.length} detection signatures`);

        // ===================================================================
        // 4. TELEMETRY
        // ===================================================================
        console.log('\n[4/8] Generating telemetry data...');

        const eventTypes = ['process_create', 'network_connection', 'file_access', 'dns_query', 'registry_modification'];
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        let telemetryCount = 0;
        const activeSensors = sensorIds.slice(0, 10); // Only active sensors

        for (let batchNum = 0; batchNum < 50; batchNum++) {
            const sensorId = randomChoice(activeSensors);
            const eventsInBatch = randomInt(15, 25);
            const batchReceivedAt = randomDate(sevenDaysAgo, now);

            // Create batch
            const batchResult = await client.query(`
                INSERT INTO telemetry_batches (sensor_id, batch_sequence, event_count, compression_type, compressed_size, uncompressed_size, received_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                RETURNING id
            `, [sensorId, batchNum, eventsInBatch, 'zstd', randomInt(5000, 15000), randomInt(20000, 60000), batchReceivedAt]);

            const batchId = batchResult.rows[0].id;

            // Create events in batch
            for (let i = 0; i < eventsInBatch; i++) {
                const eventType = randomChoice(eventTypes);
                const eventTimestamp = new Date(batchReceivedAt.getTime() - randomInt(0, 300000)); // Within 5 minutes of batch

                let payload = {};
                if (eventType === 'process_create') {
                    payload = {
                        process_name: randomChoice(['cmd.exe', 'powershell.exe', 'chrome.exe', 'notepad.exe', 'explorer.exe']),
                        process_id: randomInt(1000, 9999),
                        parent_process_id: randomInt(100, 999),
                        command_line: 'C:\\Windows\\System32\\cmd.exe',
                        user: randomChoice(['SYSTEM', 'Administrator', 'user1', 'svc_account'])
                    };
                } else if (eventType === 'network_connection') {
                    payload = {
                        source_ip: generateIP(),
                        destination_ip: generateIP(),
                        source_port: randomInt(49152, 65535),
                        destination_port: randomChoice([80, 443, 22, 3389, 3306, 5432]),
                        protocol: randomChoice(['TCP', 'UDP']),
                        bytes_sent: randomInt(100, 10000),
                        bytes_received: randomInt(100, 10000)
                    };
                } else if (eventType === 'file_access') {
                    payload = {
                        file_path: randomChoice(['C:\\Windows\\System32\\config\\SAM', 'C:\\Users\\Documents\\data.xlsx', 'C:\\Program Files\\App\\config.ini']),
                        action: randomChoice(['read', 'write', 'delete', 'modify']),
                        user: randomChoice(['Administrator', 'user1', 'SYSTEM']),
                        process_name: 'explorer.exe'
                    };
                }

                await client.query(`
                    INSERT INTO telemetry_events (batch_id, sensor_id, event_type, payload, event_timestamp, received_at)
                    VALUES ($1, $2, $3, $4, $5, $6)
                `, [batchId, sensorId, eventType, JSON.stringify(payload), eventTimestamp, batchReceivedAt]);

                telemetryCount++;
            }
        }

        console.log(`  ✓ Created ${telemetryCount} telemetry events in 50 batches`);

        // ===================================================================
        // 5. ALERTS
        // ===================================================================
        console.log('\n[5/8] Generating alerts...');

        const alertStates = ['new', 'acknowledged', 'investigating', 'resolved', 'false_positive'];
        const stateWeights = [30, 40, 35, 25, 20]; // Distribution
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

        const alertIds = [];
        for (let i = 0; i < 150; i++) {
            const sensorId = randomChoice(activeSensors);
            const signatureId = randomChoice(signatureIds);
            const detectedAt = randomDate(thirtyDaysAgo, now);

            // Get signature severity
            const sigResult = await client.query('SELECT severity FROM detection_signatures WHERE id = $1', [signatureId]);
            const severity = sigResult.rows[0].severity;

            // Weighted random state
            let cumulative = 0;
            const random = randomInt(0, 150);
            let currentState = 'new';
            for (let j = 0; j < alertStates.length; j++) {
                cumulative += stateWeights[j];
                if (random <= cumulative) {
                    currentState = alertStates[j];
                    break;
                }
            }

            const assignedTo = currentState !== 'new' ? randomChoice(Object.values(userIds)) : null;
            const assignedAt = assignedTo ? new Date(detectedAt.getTime() + randomInt(300000, 3600000)) : null;

            const context = {
                source_ip: generateIP(),
                destination_ip: generateIP(),
                affected_files: randomInt(0, 10),
                event_count: randomInt(1, 50),
                confidence: randomChoice([0.7, 0.8, 0.85, 0.9, 0.95])
            };

            const result = await client.query(`
                INSERT INTO alerts (sensor_id, signature_id, severity, current_state, title, description, context, assigned_to, assigned_at, detected_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                RETURNING id
            `, [
                sensorId,
                signatureId,
                severity,
                currentState,
                `Security Alert: ${signatures[signatureIds.indexOf(signatureId)]?.name || 'Unknown'}`,
                `Detected suspicious activity matching signature ${signatureId}`,
                JSON.stringify(context),
                assignedTo,
                assignedAt,
                detectedAt
            ]);

            alertIds.push(result.rows[0].id);

            // Create state transitions
            const transitions = ['new'];
            if (currentState === 'acknowledged') transitions.push('acknowledged');
            if (currentState === 'investigating') transitions.push('acknowledged', 'investigating');
            if (currentState === 'resolved') transitions.push('acknowledged', 'investigating', 'resolved');
            if (currentState === 'false_positive') transitions.push('acknowledged', 'false_positive');

            let prevState = null;
            for (let j = 0; j < transitions.length; j++) {
                const transitionTime = new Date(detectedAt.getTime() + j * randomInt(600000, 3600000));
                await client.query(`
                    INSERT INTO alert_state_transitions (alert_id, from_state, to_state, changed_by, changed_at)
                    VALUES ($1, $2, $3, $4, $5)
                `, [result.rows[0].id, prevState, transitions[j], assignedTo || userIds['admin@vetraguard.local'], transitionTime]);
                prevState = transitions[j];
            }
        }

        console.log(`  ✓ Created ${alertIds.length} alerts with state transitions`);

        // ===================================================================
        // 6. DASHBOARD LAYOUTS
        // ===================================================================
        console.log('\n[6/8] Generating dashboard layouts...');

        let layoutCount = 0;
        for (const [email, userId] of Object.entries(userIds)) {
            const layouts = [
                { name: 'Security Overview', isDefault: true },
                { name: 'Threat Analysis', isDefault: false },
                { name: 'System Health', isDefault: false }
            ];

            for (const layout of layouts) {
                const result = await client.query(`
                    INSERT INTO dashboard_layouts (user_id, name, is_default, grid_config)
                    VALUES ($1, $2, $3, $4)
                    RETURNING id
                `, [userId, layout.name, layout.isDefault, JSON.stringify({ cols: 12, rowHeight: 100 })]);

                layoutCount++;

                // Add widgets to layout
                const layoutId = result.rows[0].id;
                const widgetTypes = ['alert_summary', 'sensor_status', 'timeline', 'threat_map', 'metrics_chart', 'top_threats'];

                for (let i = 0; i < randomInt(6, 10); i++) {
                    const widgetType = randomChoice(widgetTypes);
                    await client.query(`
                        INSERT INTO dashboard_widgets (layout_id, widget_type, title, config, position_x, position_y, width, height, display_order)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                    `, [
                        layoutId,
                        widgetType,
                        `${widgetType.replace(/_/g, ' ').toUpperCase()} Widget`,
                        JSON.stringify({ refresh_interval: 30, filter: {} }),
                        i % 3 * 4,
                        Math.floor(i / 3) * 2,
                        4,
                        2,
                        i
                    ]);
                }
            }
        }

        console.log(`  ✓ Created ${layoutCount} dashboard layouts`);

        // ===================================================================
        // 7. AUDIT LOGS
        // ===================================================================
        console.log('\n[7/8] Generating audit logs...');

        const actions = ['login', 'logout', 'create_alert', 'update_alert', 'delete_sensor', 'update_signature', 'view_telemetry'];

        for (let i = 0; i < 200; i++) {
            const userId = randomChoice(Object.values(userIds));
            const userResult = await client.query('SELECT email FROM users WHERE id = $1', [userId]);
            const action = randomChoice(actions);
            const timestamp = randomDate(thirtyDaysAgo, now);

            await client.query(`
                INSERT INTO audit_logs (user_id, username, action, resource_type, resource_id, ip_address, success, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            `, [userId, userResult.rows[0].email, action, 'alerts', randomInt(1, 150), generateIP(), true, timestamp]);
        }

        console.log('  ✓ Created 200 audit log entries');

        // ===================================================================
        // 8. SYSTEM LOGS
        // ===================================================================
        console.log('\n[8/8] Generating system logs...');

        const logLevels = ['debug', 'info', 'notice', 'warning', 'error'];
        const components = ['api', 'detection_engine', 'sensor_manager', 'database', 'auth'];

        for (let i = 0; i < 300; i++) {
            const level = randomChoice(logLevels);
            const component = randomChoice(components);
            const timestamp = randomDate(sevenDaysAgo, now);

            await client.query(`
                INSERT INTO system_logs (level, component, message, context, created_at)
                VALUES ($1, $2, $3, $4, $5)
            `, [
                level,
                component,
                `${component} ${level} message ${i}`,
                JSON.stringify({ request_id: `req_${i}`, duration_ms: randomInt(10, 500) }),
                timestamp
            ]);
        }

        console.log('  ✓ Created 300 system log entries');

        console.log('\n✓ Mock data generation complete!\n');

    } catch (error) {
        console.error('\n✗ Error generating mock data:', error.message);
        console.error(error.stack);
        process.exit(1);
    } finally {
        await client.end();
    }
}

// Run the generator
generateMockData();
