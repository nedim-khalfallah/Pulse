import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { ClientExclusion } from './entities/exclusion.entity';
import { CreateExclusionDto } from './dto/create-exclusion.dto';
import { UpdateExclusionDto } from './dto/update-exclusion.dto';

interface LeafCondition {
    field?: string;
    operator?: string;
    value?: any;
}

@Injectable()
export class ExclusionsService {
    private readonly logger = new Logger(ExclusionsService.name);

    constructor(
        @InjectRepository(ClientExclusion)
        private exclusionsRepository: Repository<ClientExclusion>,
    ) { }

    private getLeafConditions(cond: any, leaves: LeafCondition[]) {
        if (!cond || typeof cond !== 'object') return;
        const groupOp = cond.operator || cond.group_operator;
        if (groupOp && (groupOp.toLowerCase() === 'and' || groupOp.toLowerCase() === 'or' || groupOp.toLowerCase() === 'not')) {
            const sub = cond.conditions;
            if (Array.isArray(sub)) {
                for (const s of sub) {
                    this.getLeafConditions(s, leaves);
                }
            }
        } else {
            leaves.push({
                field: cond.field,
                operator: cond.operator,
                value: cond.value,
            });
        }
    }

    async validateConditions(conditions: any): Promise<{ valid: boolean; errors: string[]; warnings: string[] }> {
        const errors: string[] = [];
        const warnings: string[] = [];
        const leaves: LeafCondition[] = [];

        if (!conditions || Object.keys(conditions).length === 0) {
            return { valid: false, errors: ['Match conditions cannot be empty.'], warnings };
        }

        // Recursively fetch leaves
        this.getLeafConditions(conditions, leaves);

        if (leaves.length === 0) {
            return { valid: false, errors: ['No valid condition criteria found.'], warnings };
        }

        const lolbasList = await this.getLoLBASProcesses();
        const lolbasSet = new Set(lolbasList.map(p => p.toLowerCase()));

        const uniqueFields = new Set<string>();
        let processNameVal: string | null = null;
        let hasStrongIdentity = false;

        for (const leaf of leaves) {
            if (!leaf.field || !leaf.operator) {
                errors.push('Condition is missing field or operator.');
                continue;
            }

            uniqueFields.add(leaf.field);

            // Check strong identity fields
            if (leaf.field === 'process_hash' || leaf.field === 'process_path' || leaf.field === 'command_line') {
                hasStrongIdentity = true;
            }

            if (leaf.field === 'process_name' && leaf.operator.toLowerCase() === 'equals') {
                processNameVal = String(leaf.value).toLowerCase();
            }

            // Reject bare wildcards
            if (typeof leaf.value === 'string' && ['*', '**', '?'].includes(leaf.value.trim())) {
                errors.push(`Wildcard value '${leaf.value}' is too broad.`);
            }

            // Reject short values
            if (typeof leaf.value === 'string' && leaf.value.trim().length < 3) {
                errors.push(`Value '${leaf.value}' must be at least 3 characters.`);
            }

            // Reject CIDRs broader than /16
            if (['src_ip', 'dst_ip', 'source_ip', 'destination_ip'].includes(leaf.field) && typeof leaf.value === 'string') {
                if (leaf.value.includes('/')) {
                    const prefix = parseInt(leaf.value.split('/')[1], 10);
                    if (isNaN(prefix) || prefix < 16) {
                        errors.push(`CIDR range '${leaf.value}' is too broad (prefix must be /16 or larger).`);
                    }
                }
            }
        }

        // LOLBAS checks
        if (processNameVal && lolbasSet.has(processNameVal)) {
            if (uniqueFields.size < 2) {
                errors.push(`LOLBAS process '${processNameVal}' cannot be excluded by process name alone (requires at least 2 distinct condition fields).`);
            }
        }

        // Weak identity warnings
        if (!hasStrongIdentity) {
            warnings.push('Exclusion does not reference a process_hash, process_path, or command_line (identity is weak).');
        }

        if (leaves.length === 1 && processNameVal && !lolbasSet.has(processNameVal)) {
            warnings.push(`Broad exclusion: matching process name '${processNameVal}' with no other limiting conditions.`);
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings,
        };
    }

    async getGlobalConfigValue(key: string, defaultValue: string): Promise<string> {
        try {
            const rows = await this.exclusionsRepository.manager.query(
                "SELECT value #>> '{}' as val FROM global_config WHERE key = $1 LIMIT 1",
                [key]
            );
            return rows[0]?.val ?? defaultValue;
        } catch (e) {
            this.logger.warn(`Failed to fetch global config key '${key}': ${e}`);
            return defaultValue;
        }
    }

    async findAll(clientId: number): Promise<ClientExclusion[]> {
        return this.exclusionsRepository.createQueryBuilder('exclusion')
            .where('exclusion.clientId = :clientId OR exclusion.clientId IS NULL', { clientId })
            .andWhere('exclusion.isEnabled = true')
            .andWhere('(exclusion.expiresAt IS NULL OR exclusion.expiresAt > NOW())')
            .orderBy('CASE WHEN exclusion.clientId IS NULL THEN 0 ELSE 1 END', 'ASC')
            .addOrderBy('exclusion.id', 'ASC')
            .getMany();
    }

    async findOne(id: number): Promise<ClientExclusion> {
        const exclusion = await this.exclusionsRepository.findOne({ where: { id } });
        if (!exclusion) {
            throw new NotFoundException(`Exclusion with ID ${id} not found.`);
        }
        return exclusion;
    }

    async create(dto: CreateExclusionDto, userId: number): Promise<ClientExclusion> {
        const valResult = await this.validateConditions(dto.conditions);
        if (!valResult.valid) {
            throw new BadRequestException(valResult.errors.join('; '));
        }

        // Fetch shadow days configuration
        const source = dto.source || 'manual';
        let configKey = 'filter_engine.shadow_days.manual';
        if (source === 'api_circl') configKey = 'filter_engine.shadow_days.api_circl';
        if (source === 'api_virustotal') configKey = 'filter_engine.shadow_days.api_virustotal';

        const shadowDaysStr = await this.getGlobalConfigValue(configKey, '1');
        const shadowDays = parseInt(shadowDaysStr, 10);

        const shadowUntil = new Date();
        shadowUntil.setDate(shadowUntil.getDate() + shadowDays);

        const revalidateDays = source.includes('virustotal') ? 30 : 90;
        const revalidateAfter = new Date();
        revalidateAfter.setDate(revalidateAfter.getDate() + revalidateDays);

        const exclusion = this.exclusionsRepository.create({
            clientId: dto.clientId || null,
            sensorId: dto.sensorId || null,
            name: dto.name,
            description: dto.description || '',
            ruleId: dto.ruleId || null,
            mlClass: dto.mlClass || null,
            conditions: dto.conditions,
            source: source,
            shadowUntil: shadowUntil,
            autoApproved: source === 'manual',
            revalidateAfter: ['api_circl', 'api_virustotal'].includes(source) ? revalidateAfter : null,
            isEnabled: source !== 'from_alert',
            createdBy: userId,
        });

        return this.exclusionsRepository.save(exclusion);
    }

    async update(id: number, dto: UpdateExclusionDto, clientId: number, isSuperAdmin: boolean): Promise<ClientExclusion> {
        const exclusion = await this.findOne(id);

        if (!isSuperAdmin && exclusion.clientId !== clientId) {
            throw new ForbiddenException('You do not have permission to update this exclusion.');
        }

        if (dto.conditions) {
            const valResult = await this.validateConditions(dto.conditions);
            if (!valResult.valid) {
                throw new BadRequestException(valResult.errors.join('; '));
            }
            exclusion.conditions = dto.conditions;
        }

        if (dto.name !== undefined) exclusion.name = dto.name;
        if (dto.description !== undefined) exclusion.description = dto.description;
        if (dto.isEnabled !== undefined) exclusion.isEnabled = dto.isEnabled;
        if (dto.reviewNotes !== undefined) exclusion.reviewNotes = dto.reviewNotes;

        return this.exclusionsRepository.save(exclusion);
    }

    async remove(id: number, clientId: number, isSuperAdmin: boolean): Promise<void> {
        const exclusion = await this.findOne(id);

        if (!isSuperAdmin && exclusion.clientId !== clientId) {
            throw new ForbiddenException('You do not have permission to delete this exclusion.');
        }

        await this.exclusionsRepository.remove(exclusion);
    }

    async listGlobal(page: number = 1, limit: number = 100): Promise<{ data: any[], total: number, page: number, limit: number }> {
        const [exclusions, total] = await this.exclusionsRepository.findAndCount({
            order: { id: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
        });

        const clients = await this.exclusionsRepository.manager.query(
            'SELECT id, name FROM clients'
        );

        const clientMap = new Map<number, string>();
        for (const c of clients) {
            clientMap.set(Number(c.id), c.name);
        }

        const data = exclusions.map(e => ({
            ...e,
            clientName: e.clientId ? (clientMap.get(Number(e.clientId)) || `Client #${e.clientId}`) : 'Global'
        }));

        return {
            data,
            total,
            page,
            limit,
        };
    }

    async createGlobal(dto: CreateExclusionDto, userId: number): Promise<ClientExclusion> {
        return this.create({
            ...dto,
            clientId: null,
        }, userId);
    }

    async toggleKillSwitch(enabled: boolean, reason: string, userId: number): Promise<void> {
        // Update key in global_config
        const valueStr = enabled ? 'true' : 'false';
        await this.exclusionsRepository.manager.query(
            "UPDATE global_config SET value = $1::jsonb WHERE key = 'filter_engine.auto_enriched_enabled'",
            [valueStr]
        );

        // Write to audit_logs table (fail silently if audit_logs schema is not exactly as expected)
        try {
            await this.exclusionsRepository.manager.query(
                `INSERT INTO audit_logs (action, user_id, changes, created_at)
                 VALUES ('filter_engine.kill_switch', $1, $2, NOW())`,
                [userId, JSON.stringify({ from: !enabled, to: enabled, reason })]
            );
        } catch (e) {
            this.logger.warn(`Failed to write to audit_logs: ${e}`);
        }
    }

    async getTrustedPublishers(): Promise<string[]> {
        const rows = await this.exclusionsRepository.manager.query(
            "SELECT value FROM global_config WHERE key = 'filter_engine.trusted_publishers' LIMIT 1"
        );
        if (rows.length > 0) {
            const val = rows[0].value;
            if (typeof val === 'string') {
                return JSON.parse(val);
            }
            if (Array.isArray(val)) {
                return val;
            }
        }
        return [
            "Microsoft Corporation", "Microsoft Windows",
            "Google LLC", "Google Inc.",
            "Mozilla Corporation",
            "Adobe Inc.", "Adobe Systems",
            "Apple Inc.",
            "Slack Technologies",
            "Zoom Video Communications",
            "Cisco Systems",
            "Dropbox Inc.",
            "Spotify AB",
            "JetBrains s.r.o.",
            "Canonical Ltd."
        ];
    }

    async updateTrustedPublishers(publishers: string[], userId: number): Promise<void> {
        if (!Array.isArray(publishers)) {
            throw new BadRequestException('Publishers must be a string array.');
        }
        const valueStr = JSON.stringify(publishers);
        await this.exclusionsRepository.manager.query(
            "UPDATE global_config SET value = $1::jsonb WHERE key = 'filter_engine.trusted_publishers'",
            [valueStr]
        );

        // Audit log
        let username = 'system';
        try {
            const userRow = await this.exclusionsRepository.manager.query(
                "SELECT username FROM users WHERE id = $1 LIMIT 1",
                [userId]
            );
            if (userRow.length > 0) {
                username = userRow[0].username;
            }
        } catch (e) {}

        try {
            await this.exclusionsRepository.manager.query(
                `INSERT INTO audit_logs (action, user_id, username, changes, resource_type, created_at)
                 VALUES ('update_trusted_publishers', $1, $2, $3::jsonb, 'exclusions_config', NOW())`,
                [userId, username, JSON.stringify({ publishers })]
            );
        } catch (e) {
            this.logger.warn(`Failed to write to audit_logs: ${e}`);
        }
    }

    async getLoLBASProcesses(): Promise<string[]> {
        const rows = await this.exclusionsRepository.manager.query(
            "SELECT value FROM global_config WHERE key = 'filter_engine.lolbas_processes' LIMIT 1"
        );
        if (rows.length > 0) {
            const val = rows[0].value;
            if (typeof val === 'string') {
                return JSON.parse(val);
            }
            if (Array.isArray(val)) {
                return val;
            }
        }
        return [
            'powershell.exe', 'pwsh.exe', 'cmd.exe',
            'wscript.exe', 'cscript.exe', 'mshta.exe',
            'rundll32.exe', 'regsvr32.exe',
            'certutil.exe', 'bitsadmin.exe',
            'msiexec.exe', 'wmic.exe',
            'schtasks.exe', 'at.exe',
            'net.exe', 'net1.exe', 'sc.exe',
            'reg.exe', 'bcdedit.exe',
            'vssadmin.exe', 'nltest.exe',
        ];
    }

    async updateLoLBASProcesses(processes: string[], userId: number): Promise<void> {
        if (!Array.isArray(processes)) {
            throw new BadRequestException('Processes must be a string array.');
        }
        const valueStr = JSON.stringify(processes);
        await this.exclusionsRepository.manager.query(
            "UPDATE global_config SET value = $1::jsonb WHERE key = 'filter_engine.lolbas_processes'",
            [valueStr]
        );

        // Audit log
        let username = 'system';
        try {
            const userRow = await this.exclusionsRepository.manager.query(
                "SELECT username FROM users WHERE id = $1 LIMIT 1",
                [userId]
            );
            if (userRow.length > 0) {
                username = userRow[0].username;
            }
        } catch (e) {}

        try {
            await this.exclusionsRepository.manager.query(
                `INSERT INTO audit_logs (action, user_id, username, changes, resource_type, created_at)
                 VALUES ('update_lolbas_processes', $1, $2, $3::jsonb, 'exclusions_config', NOW())`,
                [userId, username, JSON.stringify({ processes })]
            );
        } catch (e) {
            this.logger.warn(`Failed to write to audit_logs: ${e}`);
        }
    }

    async approveVtPending(id: number, userId: number): Promise<void> {
        const exclusion = await this.findOne(id);
        exclusion.isEnabled = true;
        exclusion.autoApproved = true;
        exclusion.reviewedBy = userId;
        exclusion.reviewedAt = new Date();
        await this.exclusionsRepository.save(exclusion);
    }

    async rejectVtPending(id: number, reason: string, userId: number): Promise<void> {
        const exclusion = await this.findOne(id);
        exclusion.isEnabled = false;
        exclusion.reviewNotes = reason;
        exclusion.reviewedBy = userId;
        exclusion.reviewedAt = new Date();
        await this.exclusionsRepository.save(exclusion);
    }

    async generateFromAlert(alertId: number, clientId: number): Promise<any> {
        const rows = await this.exclusionsRepository.manager.query(
            "SELECT context, title, severity FROM alerts WHERE id = $1 AND (client_id = $2 OR client_id IS NULL) LIMIT 1",
            [alertId, clientId]
        );

        if (rows.length === 0) {
            throw new NotFoundException(`Alert with ID ${alertId} not found.`);
        }

        const alert = rows[0];
        const ctx = alert.context || {};
        const rawEvent = ctx.raw_event || {};

        const processName = ctx.process_name || rawEvent.process_name || '';
        const processPath = ctx.process_path || rawEvent.process_path || '';
        const processHash = ctx.process_hash || rawEvent.process_hash || '';
        const cmdline = ctx.command_line || rawEvent.command_line || ctx.cmdline || rawEvent.cmdline || '';
        const srcIp = ctx.source_ip || rawEvent.source_ip || ctx.src_ip || rawEvent.src_ip || '';
        const dstIp = ctx.destination_ip || rawEvent.destination_ip || ctx.dst_ip || rawEvent.dst_ip || '';

        // Priority 1: match by process hash
        let conditions: any = {};
        if (processHash) {
            conditions = {
                operator: 'equals',
                field: 'process_hash',
                value: processHash,
            };
        }
        // Priority 2: path and cmdline
        else if (processPath && cmdline) {
            conditions = {
                operator: 'and',
                conditions: [
                    { operator: 'equals', field: 'process_path', value: processPath },
                    { operator: 'wildcard', field: 'command_line', value: cmdline },
                ],
            };
        }
        // Priority 3: name and source IP
        else {
            const conds: any[] = [];
            if (processName) {
                conds.push({ operator: 'equals', field: 'process_name', value: processName });
            }
            if (srcIp) {
                conds.push({ operator: 'equals', field: 'src_ip', value: srcIp });
            }
            conditions = conds.length > 1 ? { operator: 'and', conditions: conds } : (conds[0] || {});
        }

        return {
            name: `Exclusion: False Positive filter for ${processName || alert.title}`,
            description: `Generated from alert: ${alert.title} (severity: ${alert.severity})`,
            clientId,
            conditions,
            source: 'from_alert',
        };
    }

    async getImpact(id: number, clientId: number, isSuperAdmin: boolean): Promise<any> {
        const exclusion = await this.findOne(id);

        if (!isSuperAdmin && exclusion.clientId !== clientId) {
            throw new ForbiddenException('You do not have permission to view impact for this exclusion.');
        }

        return this.calculateImpact(exclusion.conditions, exclusion.clientId);
    }

    async getDraftImpact(conditions: any, clientId: number): Promise<any> {
        const valResult = await this.validateConditions(conditions);
        if (!valResult.valid) {
            throw new BadRequestException(valResult.errors.join('; '));
        }
        return this.calculateImpact(conditions, clientId);
    }

    async getEnricherStats(): Promise<any> {
        const vtPending = await this.exclusionsRepository.count({
            where: { autoApproved: false, source: 'api_virustotal' }
        });

        const circlHits = await this.exclusionsRepository.createQueryBuilder('exclusion')
            .where("exclusion.source = 'api_circl'")
            .select('SUM(exclusion.hitCount)', 'sum')
            .getRawOne();

        const revalidationsDue = await this.exclusionsRepository.createQueryBuilder('exclusion')
            .where("exclusion.revalidateAfter <= NOW() + INTERVAL '7 days'")
            .andWhere('exclusion.isEnabled = true')
            .getCount();

        const killSwitchVal = await this.getGlobalConfigValue('filter_engine.auto_enriched_enabled', 'true');
        const autoEnrichedEnabled = killSwitchVal === 'true';

        return {
            queue_depth: 0,
            circl_hits_today: parseInt(circlHits?.sum || '0', 10),
            vt_pending_count: vtPending,
            revalidations_due_this_week: revalidationsDue,
            last_enrichment_at: new Date().toISOString(),
            auto_enriched_enabled: autoEnrichedEnabled
        };
    }

    private async calculateImpact(conditions: any, clientId: number | null): Promise<any> {
        const leaves: LeafCondition[] = [];
        this.getLeafConditions(conditions, leaves);

        let whereClause = "created_at >= NOW() - INTERVAL '7 days'";
        const params: any[] = [];
        let paramIdx = 1;

        for (const leaf of leaves) {
            if (leaf.field && leaf.value) {
                if (leaf.operator === 'equals') {
                    whereClause += ` AND payload->>$${paramIdx} = $${paramIdx + 1}`;
                    params.push(leaf.field, leaf.value);
                    paramIdx += 2;
                } else if (leaf.operator === 'wildcard') {
                    const likeVal = String(leaf.value).replace(/\*/g, '%').replace(/\?/g, '_');
                    whereClause += ` AND payload->>$${paramIdx} LIKE $${paramIdx + 1}`;
                    params.push(leaf.field, likeVal);
                    paramIdx += 2;
                }
            }
        }

        let telemetryCount = 0;
        let alertCount = 0;
        let topProcesses: string[] = [];
        let topSensors: string[] = [];

        try {
            // Count telemetry events
            const telRows = await this.exclusionsRepository.manager.query(
                `SELECT COUNT(*) as count FROM telemetry_events WHERE ${whereClause}`,
                params
            );
            telemetryCount = parseInt(telRows[0]?.count || '0', 10);

            // Count alerts
            // alerts column 'context' has the event payload properties
            let alertWhere = "detected_at >= NOW() - INTERVAL '7 days'";
            const alertParams: any[] = [];
            let aIdx = 1;
            for (const leaf of leaves) {
                if (leaf.field && leaf.value) {
                    if (leaf.operator === 'equals') {
                        alertWhere += ` AND context->>$${aIdx} = $${aIdx + 1}`;
                        alertParams.push(leaf.field, leaf.value);
                        aIdx += 2;
                    } else if (leaf.operator === 'wildcard') {
                        const likeVal = String(leaf.value).replace(/\*/g, '%').replace(/\?/g, '_');
                        alertWhere += ` AND context->>$${aIdx} LIKE $${aIdx + 1}`;
                        alertParams.push(leaf.field, likeVal);
                        aIdx += 2;
                    }
                }
            }
            if (clientId) {
                alertWhere += ` AND client_id = $${aIdx}`;
                alertParams.push(clientId);
            }

            const alertRows = await this.exclusionsRepository.manager.query(
                `SELECT COUNT(*) as count FROM alerts WHERE ${alertWhere}`,
                alertParams
            );
            alertCount = parseInt(alertRows[0]?.count || '0', 10);

            // Top processes query
            let procWhere = "created_at >= NOW() - INTERVAL '7 days'";
            // find process_name leaf if exists
            const nameLeaf = leaves.find(l => l.field === 'process_name');
            if (nameLeaf && nameLeaf.operator === 'equals') {
                procWhere += ` AND payload->>'process_name' = $1`;
                const procRows = await this.exclusionsRepository.manager.query(
                    `SELECT payload->>'process_name' as process, COUNT(*) as count
                     FROM telemetry_events WHERE ${procWhere}
                     GROUP BY process ORDER BY count DESC LIMIT 3`,
                    [nameLeaf.value]
                );
                topProcesses = procRows.map(r => r.process);
            } else {
                const procRows = await this.exclusionsRepository.manager.query(
                    `SELECT payload->>'process_name' as process, COUNT(*) as count
                     FROM telemetry_events WHERE ${procWhere}
                     GROUP BY process ORDER BY count DESC LIMIT 3`
                );
                topProcesses = procRows.map(r => r.process).filter(Boolean);
            }

            // Top sensors query
            const sensorRows = await this.exclusionsRepository.manager.query(
                `SELECT s.hostname, COUNT(*) as count
                 FROM telemetry_events t
                 JOIN sensors s ON t.sensor_id = s.id
                 WHERE t.created_at >= NOW() - INTERVAL '7 days'
                 GROUP BY s.hostname ORDER BY count DESC LIMIT 3`
            );
            topSensors = sensorRows.map(r => r.hostname);

        } catch (e) {
            this.logger.error(`Failed to calculate impact metrics: ${e}`);
        }

        return {
            matched_events_7d: telemetryCount,
            matched_alerts_7d: alertCount,
            top_processes: topProcesses,
            top_sensors: topSensors,
            warning: alertCount > 0 ? `${alertCount} alerts would have been suppressed — review them before activating` : null,
        };
    }

    async findPending(clientId: number): Promise<ClientExclusion[]> {
        return this.exclusionsRepository.find({
            where: {
                clientId: clientId,
                source: 'from_alert',
                autoApproved: false,
                isEnabled: false
            },
            order: { id: 'ASC' }
        });
    }

    async approveFromAlert(id: number, userId: number, clientId: number, isSuperAdmin: boolean): Promise<ClientExclusion> {
        const exclusion = await this.findOne(id);
        if (exclusion.source !== 'from_alert') {
            throw new BadRequestException('Exclusion is not from an alert source.');
        }
        if (exclusion.autoApproved) {
            throw new BadRequestException('Exclusion is already approved.');
        }
        if (!isSuperAdmin && exclusion.clientId !== clientId) {
            throw new ForbiddenException('You do not have permission to approve this exclusion.');
        }

        exclusion.isEnabled = true;
        exclusion.autoApproved = true;
        exclusion.reviewedBy = userId;
        exclusion.reviewedAt = new Date();
        exclusion.reviewNotes = `Approved by admin user ${userId}.`;

        return this.exclusionsRepository.save(exclusion);
    }

    async rejectFromAlert(id: number, clientId: number, isSuperAdmin: boolean): Promise<void> {
        const exclusion = await this.findOne(id);
        if (exclusion.source !== 'from_alert') {
            throw new BadRequestException('Exclusion is not from an alert source.');
        }
        if (!isSuperAdmin && exclusion.clientId !== clientId) {
            throw new ForbiddenException('You do not have permission to reject this exclusion.');
        }

        await this.exclusionsRepository.remove(exclusion);
    }

    async approvePromotion(id: number, userId: number): Promise<void> {
        const exclusion = await this.findOne(id);
        if (exclusion.source !== 'cross_client') {
            throw new BadRequestException('Exclusion is not a cross-client promotion candidate.');
        }

        exclusion.isEnabled = true;
        exclusion.autoApproved = true;
        exclusion.reviewedBy = userId;
        exclusion.reviewedAt = new Date();
        exclusion.reviewNotes = `Approved promotion by superadmin user ${userId}.`;
        await this.exclusionsRepository.save(exclusion);

        // Audit log
        let username = 'system';
        try {
            const userRow = await this.exclusionsRepository.manager.query(
                "SELECT username FROM users WHERE id = $1 LIMIT 1",
                [userId]
            );
            if (userRow.length > 0) {
                username = userRow[0].username;
            }
        } catch (e) {}

        try {
            await this.exclusionsRepository.manager.query(
                `INSERT INTO audit_logs (action, user_id, username, changes, resource_type, resource_id, created_at)
                 VALUES ('approve_promotion', $1, $2, $3::jsonb, 'exclusions', $4, NOW())`,
                [userId, username, JSON.stringify({ name: exclusion.name, id: exclusion.id }), exclusion.id]
            );
        } catch (e) {
            this.logger.warn(`Failed to write to audit_logs: ${e}`);
        }
    }

    async rejectPromotion(id: number, reason: string, userId: number): Promise<void> {
        const exclusion = await this.findOne(id);
        if (exclusion.source !== 'cross_client') {
            throw new BadRequestException('Exclusion is not a cross-client promotion candidate.');
        }

        await this.exclusionsRepository.remove(exclusion);

        // Audit log
        let username = 'system';
        try {
            const userRow = await this.exclusionsRepository.manager.query(
                "SELECT username FROM users WHERE id = $1 LIMIT 1",
                [userId]
            );
            if (userRow.length > 0) {
                username = userRow[0].username;
            }
        } catch (e) {}

        try {
            await this.exclusionsRepository.manager.query(
                `INSERT INTO audit_logs (action, user_id, username, changes, resource_type, resource_id, created_at)
                 VALUES ('reject_promotion', $1, $2, $3::jsonb, 'exclusions', $4, NOW())`,
                [userId, username, JSON.stringify({ name: exclusion.name, id: exclusion.id, reason }), id]
            );
        } catch (e) {
            this.logger.warn(`Failed to write to audit_logs: ${e}`);
        }
    }

    async getSuppressedEvents(exclusionId: number) {
        return this.exclusionsRepository.manager.query(
            `
            SELECT 
                se.id,
                se.event_type as "eventType",
                se.event_payload as "eventPayload",
                se.suppressed_at as "suppressedAt",
                s.serial_number as "sensorSerialNumber",
                s.hostname as "sensorHostname"
            FROM suppressed_events se
            LEFT JOIN sensors s ON se.sensor_id = s.id
            WHERE se.exclusion_id = $1
            ORDER BY se.suppressed_at DESC
            LIMIT 100
            `,
            [exclusionId]
        );
    }

    async exportAuditLog(clientId: number | null): Promise<string> {
        let query = `
            SELECT 
                ce.id,
                ce.name,
                ce.source,
                ce.conditions::text as conditions,
                ce.is_enabled,
                ce.hit_count,
                ce.last_hit_at,
                ce.shadow_until,
                ce.revalidate_after,
                ce.expires_at,
                ce.created_at,
                u.username as created_by_username
            FROM client_exclusions ce
            LEFT JOIN users u ON ce.created_by = u.id
        `;
        const params: any[] = [];
        if (clientId !== null) {
            query += ` WHERE ce.client_id = $1`;
            params.push(clientId);
        }
        query += ` ORDER BY ce.id DESC`;

        const rows = await this.exclusionsRepository.manager.query(query, params);

        const headers = [
            'id', 'name', 'source', 'conditions', 'is_enabled', 'hit_count', 
            'last_hit_at', 'shadow_until', 'revalidate_after', 'expires_at', 
            'created_at', 'created_by_username'
        ];

        let csv = headers.join(',') + '\n';
        for (const r of rows) {
            const rowData = headers.map(h => {
                let val = r[h];
                if (val === null || val === undefined) {
                    return '';
                }
                if (val instanceof Date) {
                    val = val.toISOString();
                }
                const valStr = String(val).replace(/"/g, '""'); // escape quotes
                return `"${valStr}"`;
            });
            csv += rowData.join(',') + '\n';
        }
        return csv;
    }
}
