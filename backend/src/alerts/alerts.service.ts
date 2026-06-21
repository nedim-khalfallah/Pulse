import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Not } from 'typeorm';
import { Alert, AlertStateTransition } from './entities/alert.entity';

@Injectable()
export class AlertsService {
    constructor(
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
        @InjectRepository(AlertStateTransition)
        private transitionsRepository: Repository<AlertStateTransition>,
    ) { }

    /**
     * Find all alerts for a specific client with pagination, sorting, and filtering
     */
    async findAll(
        clientId: string,
        filters?: {
            severity?: string;
            state?: string;
            sensorId?: number;
            page?: number;
            limit?: number;
            sortBy?: string;
            sortOrder?: 'ASC' | 'DESC';
            search?: string;
            startDate?: string;
            endDate?: string;
        }
    ): Promise<{ alerts: Alert[]; total: number }> {
        const page = filters?.page ? Math.max(1, filters.page) : 1;
        const limit = filters?.limit ? Math.max(1, filters.limit) : 25;
        const skip = (page - 1) * limit;

        const query = this.alertsRepository.createQueryBuilder('alert')
            .where('alert.clientId = :clientId', { clientId });

        if (filters?.severity) {
            query.andWhere('alert.severity = :severity', { severity: filters.severity });
        }
        if (filters?.state) {
            query.andWhere('alert.currentState = :state', { state: filters.state });
        } else {
            query.andWhere('alert.currentState != :state', { state: 'suppressed' });
        }
        if (filters?.sensorId) {
            query.andWhere('alert.sensorId = :sensorId', { sensorId: filters.sensorId });
        }

        if (filters?.startDate) {
            query.andWhere('alert.detectedAt >= :startDate', { startDate: new Date(filters.startDate) });
        }
        if (filters?.endDate) {
            query.andWhere('alert.detectedAt <= :endDate', { endDate: new Date(filters.endDate) });
        }

        if (filters?.search) {
            query.andWhere(
                '(alert.title ILIKE :search OR alert.description ILIKE :search OR CAST(alert.sensorId AS VARCHAR) ILIKE :search OR CAST(alert.context AS VARCHAR) ILIKE :search)',
                { search: `%${filters.search}%` }
            );
        }

        // Sorting
        const validSortFields = ['detectedAt', 'severity', 'currentState', 'title', 'id'];
        const sortBy = filters?.sortBy && validSortFields.includes(filters.sortBy) ? filters.sortBy : 'detectedAt';
        const sortOrder = filters?.sortOrder === 'ASC' ? 'ASC' : 'DESC';

        query.orderBy(`alert.${sortBy}`, sortOrder);
        query.skip(skip).take(limit);

        const [alerts, total] = await query.getManyAndCount();
        return { alerts, total };
    }

    /**
     * Find a specific alert, ensuring it belongs to the client
     */
    async findOne(clientId: string, id: number): Promise<Alert> {
        const alert = await this.alertsRepository.findOne({ where: { id } });
        if (!alert) {
            throw new NotFoundException(`Alert with ID ${id} not found`);
        }
        if (alert.clientId !== clientId) {
            throw new ForbiddenException('Access denied to this alert');
        }
        return alert;
    }

    /**
     * Get alert state transitions
     */
    async getAlertTransitions(clientId: string, alertId: number): Promise<AlertStateTransition[]> {
        // First verify the alert belongs to this client
        await this.findOne(clientId, alertId);
        return this.transitionsRepository.find({
            where: { alertId },
            order: { changedAt: 'DESC' },
        });
    }

    /**
     * Get severity counts for a client's alerts
     */
    async getSeverityCounts(clientId: string) {
        const alerts = await this.alertsRepository.find({ where: { clientId, currentState: Not('suppressed') } });
        return {
            low: alerts.filter(a => a.severity === 'low').length,
            medium: alerts.filter(a => a.severity === 'medium').length,
            high: alerts.filter(a => a.severity === 'high').length,
            critical: alerts.filter(a => a.severity === 'critical').length,
            total: alerts.length,
        };
    }

    /**
     * Get state counts for a client's alerts
     */
    async getStateCounts(clientId: string) {
        const alerts = await this.alertsRepository.find({ where: { clientId } });
        return {
            new: alerts.filter(a => a.currentState === 'new').length,
            needs_review: alerts.filter(a => a.currentState === 'needs_review').length,
            acknowledged: alerts.filter(a => a.currentState === 'acknowledged').length,
            investigating: alerts.filter(a => a.currentState === 'investigating').length,
            resolved: alerts.filter(a => a.currentState === 'resolved').length,
            false_positive: alerts.filter(a => a.currentState === 'false_positive').length,
        };
    }

    /**
     * Update alert status, ensuring client ownership
     */
    async updateStatus(clientId: string, id: number, status: string, userId?: number, reason?: string): Promise<Alert> {
        const alert = await this.findOne(clientId, id);
        const oldState = alert.currentState;

        if (status === 'resolved') {
            alert.resolvedAt = new Date();
            if (userId) alert.resolvedBy = userId;
        }

        alert.currentState = status;
        const savedAlert = await this.alertsRepository.save(alert);

        const transition = new AlertStateTransition();
        transition.alertId = id;
        transition.fromState = oldState;
        transition.toState = status;
        transition.changedBy = userId || null;
        transition.changeReason = reason || null;
        transition.changedAt = new Date();

        await this.transitionsRepository.save(transition);

        return savedAlert;
    }

    /**
     * Assign alert to a user, ensuring client ownership
     */
    async assign(clientId: string, id: number, userId: number): Promise<Alert> {
        const alert = await this.findOne(clientId, id);
        alert.assignedTo = userId;
        alert.assignedAt = new Date();
        if (alert.currentState === 'new' || alert.currentState === 'needs_review') {
            const oldState = alert.currentState;
            alert.currentState = 'acknowledged';
            const transition = this.transitionsRepository.create({
                alertId: id,
                fromState: oldState,
                toState: 'acknowledged',
                changedBy: userId,
                changeReason: 'Auto-transition on assignment',
                changedAt: new Date(),
            });
            await this.transitionsRepository.save(transition);
        }
        return this.alertsRepository.save(alert);
    }

    /**
     * SuperAdmin: Get all alerts across all clients
     */
    async getAllAlerts(filters?: { limit?: number; severity?: string; state?: string; clientId?: string }): Promise<{ items: Alert[]; total: number }> {
        const query = this.alertsRepository.createQueryBuilder('alert')
            .leftJoinAndSelect('alert.client', 'client')
            .leftJoinAndSelect('alert.sensor', 'sensor');

        if (filters?.severity) {
            query.andWhere('alert.severity = :severity', { severity: filters.severity });
        }

        if (filters?.state) {
            query.andWhere('alert.currentState = :state', { state: filters.state });
        } else {
            query.andWhere('alert.currentState != :state', { state: 'suppressed' });
        }

        if (filters?.clientId) {
            query.andWhere('alert.clientId = :clientId', { clientId: filters.clientId });
        }

        query.orderBy('alert.detectedAt', 'DESC');

        if (filters?.limit) {
            query.take(filters.limit);
        }

        const [items, total] = await query.getManyAndCount();

        return { items, total };
    }

    /**
     * SuperAdmin: Get alert statistics
     */
    async getAlertStats(): Promise<{ bySeverity: any[]; byState: any[] }> {
        const bySeverity = await this.alertsRepository
            .createQueryBuilder('alert')
            .select('alert.severity', 'alert_severity')
            .addSelect('COUNT(*)', 'count')
            .groupBy('alert.severity')
            .getRawMany();

        const byState = await this.alertsRepository
            .createQueryBuilder('alert')
            .select('alert.currentState', 'state')
            .addSelect('COUNT(*)', 'count')
            .groupBy('alert.currentState')
            .getRawMany();

        return { bySeverity, byState };
    }

    /**
     * Bulk update alerts
     */
    async bulkUpdate(
        alertIds: number[],
        updates: Partial<Alert>,
        userId?: number
    ): Promise<{ updated: number }> {
        if (alertIds.length === 0) {
            return { updated: 0 };
        }

        // Get all alerts first to create state transitions
        const alerts = await this.alertsRepository.find({
            where: { id: In(alertIds) }
        });

        // Update the alerts
        const result = await this.alertsRepository.update(
            { id: In(alertIds) },
            updates
        );

        // If status was updated, create state transitions
        if (updates.currentState) {
            const transitions = alerts.map(alert => {
                const transition = new AlertStateTransition();
                transition.alertId = alert.id;
                transition.fromState = alert.currentState;
                transition.toState = updates.currentState!;
                transition.changedBy = userId || null;
                transition.changeReason = 'Bulk update';
                transition.changedAt = new Date();
                return transition;
            });

            await this.transitionsRepository.save(transitions);
        }

        return { updated: result.affected || 0 };
    }

    /**
     * Update a single alert (SuperAdmin)
     */
    async updateAlert(id: number, updates: Partial<Alert>, userId?: number): Promise<Alert> {
        const alert = await this.alertsRepository.findOne({ where: { id } });

        if (!alert) {
            throw new NotFoundException(`Alert with ID ${id} not found`);
        }

        const oldState = alert.currentState;

        // Apply updates
        Object.assign(alert, updates);

        // Handle resolved state
        if (updates.currentState === 'resolved' && !alert.resolvedAt) {
            alert.resolvedAt = new Date();
            if (userId) alert.resolvedBy = userId;
        }

        const savedAlert = await this.alertsRepository.save(alert);

        // Create state transition if status changed
        if (updates.currentState && oldState !== updates.currentState) {
            const transition = new AlertStateTransition();
            transition.alertId = id;
            transition.fromState = oldState;
            transition.toState = updates.currentState;
            transition.changedBy = userId || null;
            transition.changeReason = (updates as any).notes || null;
            transition.changedAt = new Date();

            await this.transitionsRepository.save(transition);
        }

        return savedAlert;
    }

    /**
     * Delete an alert - validates client ownership
     */
    async deleteAlert(clientId: string, id: number): Promise<void> {
        const alert = await this.alertsRepository.findOne({
            where: { id, clientId },
        });
        if (!alert) {
            throw new NotFoundException(`Alert with ID ${id} not found`);
        }
        await this.alertsRepository.remove(alert);
    }

    /**
     * Bulk delete alerts, ensuring client ownership
     */
    async bulkDelete(clientId: string, ids: number[]): Promise<void> {
        if (!ids || ids.length === 0) return;
        const alerts = await this.alertsRepository.find({
            where: { id: In(ids), clientId },
        });
        if (alerts.length > 0) {
            await this.alertsRepository.remove(alerts);
        }
    }

    /**
     * Get ML threat class distribution for a client's alerts.
     * Queries ml_class from the context JSONB column.
     */
    async getMlClassDistribution(clientId: string): Promise<Record<string, number>> {
        const result = await this.alertsRepository
            .createQueryBuilder('alert')
            .select("alert.context->>'ml_class'", 'ml_class')
            .addSelect('COUNT(*)', 'count')
            .where('alert.clientId = :clientId', { clientId })
            .andWhere("alert.context->>'ml_class' IS NOT NULL")
            .groupBy("alert.context->>'ml_class'")
            .getRawMany();

        return result.reduce((acc, row) => {
            if (row.ml_class) acc[row.ml_class] = parseInt(row.count, 10);
            return acc;
        }, {} as Record<string, number>);
    }

    /**
     * Get detection source breakdown (rule / ml / hybrid) for a client.
     */
    async getDetectionSourceStats(clientId: string): Promise<{ rule: number; ml: number; hybrid: number; total: number }> {
        const result = await this.alertsRepository
            .createQueryBuilder('alert')
            .select("COALESCE(alert.context->>'detection_source', 'rule')", 'source')
            .addSelect('COUNT(*)', 'count')
            .where('alert.clientId = :clientId', { clientId })
            .groupBy("COALESCE(alert.context->>'detection_source', 'rule')")
            .getRawMany();

        const stats = { rule: 0, ml: 0, hybrid: 0, total: 0 };
        for (const row of result) {
            const src = row.source as 'rule' | 'ml' | 'hybrid';
            const cnt = parseInt(row.count, 10);
            if (src in stats) (stats as any)[src] = cnt;
            stats.total += cnt;
        }
        return stats;
    }

    /**
     * Get top N ML threat classes by alert count for a client.
     */
    async getTopMlClasses(clientId: string, limit = 10): Promise<{ mlClass: string; count: number }[]> {
        const result = await this.alertsRepository
            .createQueryBuilder('alert')
            .select("alert.context->>'ml_class'", 'ml_class')
            .addSelect('COUNT(*)', 'count')
            .where('alert.clientId = :clientId', { clientId })
            .andWhere("alert.context->>'ml_class' IS NOT NULL")
            .groupBy("alert.context->>'ml_class'")
            .orderBy('count', 'DESC')
            .limit(limit)
            .getRawMany();

        return result.map(row => ({ mlClass: row.ml_class, count: parseInt(row.count, 10) }));
    }

    /**
     * SuperAdmin: Get global ML class distribution across all clients.
     */
    async getGlobalMlClassDistribution(): Promise<Record<string, number>> {
        const result = await this.alertsRepository
            .createQueryBuilder('alert')
            .select("alert.context->>'ml_class'", 'ml_class')
            .addSelect('COUNT(*)', 'count')
            .andWhere("alert.context->>'ml_class' IS NOT NULL")
            .groupBy("alert.context->>'ml_class'")
            .orderBy('count', 'DESC')
            .getRawMany();

        return result.reduce((acc, row) => {
            if (row.ml_class) acc[row.ml_class] = parseInt(row.count, 10);
            return acc;
        }, {} as Record<string, number>);
    }

    /**
     * SuperAdmin: Get global detection source stats across all clients.
     */
    async getGlobalDetectionSourceStats(): Promise<{ rule: number; ml: number; hybrid: number; total: number }> {
        const result = await this.alertsRepository
            .createQueryBuilder('alert')
            .select("COALESCE(alert.context->>'detection_source', 'rule')", 'source')
            .addSelect('COUNT(*)', 'count')
            .groupBy("COALESCE(alert.context->>'detection_source', 'rule')")
            .getRawMany();

        const stats = { rule: 0, ml: 0, hybrid: 0, total: 0 };
        for (const row of result) {
            const src = row.source as 'rule' | 'ml' | 'hybrid';
            const cnt = parseInt(row.count, 10);
            if (src in stats) (stats as any)[src] = cnt;
            stats.total += cnt;
        }
        return stats;
    }

    /**
     * Submit analyst ML feedback for active learning
     */
    async submitFeedback(
        clientId: string,
        alertId: number,
        label: string,
        notes: string | undefined,
        userId: number,
    ): Promise<void> {
        const alert = await this.findOne(clientId, alertId);
        const ctx = (alert.context as any) || {};

        await this.alertsRepository.manager.query(`
            INSERT INTO ml_feedback
                (alert_id, client_id, sensor_id, analyst_label, analyst_id,
                 analyst_notes, ml_pipeline, ml_class, ml_confidence,
                 ml_probabilities, endpoint_profile, feature_vector)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        `, [
            alertId,
            clientId ? +clientId : null,
            alert.sensorId,
            label,
            userId,
            notes ?? null,
            ctx.sensor_type === 'host' ? 'host' : 'network',
            ctx.ml_class ?? 'Unknown',
            ctx.ml_confidence ?? 0,
            JSON.stringify(ctx.ml_probabilities ?? {}),
            ctx.endpoint_profile ?? 'standard',
            ctx.feature_vector ? JSON.stringify(ctx.feature_vector) : null,
        ]);

        // Auto-transition alert state
        const transitions: Record<string, string> = {
            true_positive: 'new',
            false_positive: 'false_positive',
            uncertain: 'investigating',
        };
        if (transitions[label]) {
            await this.updateStatus(clientId, alertId, transitions[label], userId,
                `${label} verdict via ML feedback`);
        }
    }
}
