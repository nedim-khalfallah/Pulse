import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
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
     * Find all alerts for a specific client
     */
    async findAll(clientId: string, filters?: { severity?: string; state?: string; sensorId?: number }): Promise<Alert[]> {
        const where: any = { clientId };

        if (filters?.severity) {
            where.severity = filters.severity;
        }
        if (filters?.state) {
            where.currentState = filters.state;
        }
        if (filters?.sensorId) {
            where.sensorId = filters.sensorId;
        }

        return this.alertsRepository.find({
            where,
            order: { detectedAt: 'DESC' },
            take: 100,
        });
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
        const alerts = await this.alertsRepository.find({ where: { clientId } });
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
        if (alert.currentState === 'new') {
            alert.currentState = 'acknowledged';
            const transition = this.transitionsRepository.create({
                alertId: id,
                fromState: 'new',
                toState: 'acknowledged',
                changedBy: userId,
                changeReason: 'Auto-transition on assignment',
                changedAt: new Date(),
            });
            await this.transitionsRepository.save(transition);
        }
        return this.alertsRepository.save(alert);
    }
}

