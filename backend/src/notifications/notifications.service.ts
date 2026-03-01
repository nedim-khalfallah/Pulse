import { Injectable, Logger } from '@nestjs/common';
import { NotificationsGateway } from './notifications.gateway';

/**
 * Service to send real-time notifications to connected clients.
 * Use this service in other modules to push updates.
 * 
 * @example
 * // In AlertsService
 * constructor(private notificationsService: NotificationsService) {}
 * 
 * async createAlert(alert: Alert) {
 *   await this.alertsRepository.save(alert);
 *   this.notificationsService.sendNewAlert(alert.clientId, alert);
 * }
 */
@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);

    constructor(private notificationsGateway: NotificationsGateway) { }

    /**
     * Send a new alert notification to all connected users of a client
     */
    sendNewAlert(clientId: string, alert: {
        id: number;
        title: string;
        severity: string;
        sensorId?: number;
        sensorHostname?: string;
        timestamp: Date;
    }) {
        try {
            this.notificationsGateway.pushAlert(clientId, alert);
            this.logger.debug(`Alert notification sent for client ${clientId}`);
        } catch (error) {
            this.logger.error(`Failed to send alert notification: ${error.message}`);
        }
    }

    /**
     * Send sensor status change notification
     */
    sendSensorStatusChange(clientId: string, sensor: {
        id: number;
        status: string;
        hostname: string;
        previousStatus?: string;
    }) {
        try {
            this.notificationsGateway.pushSensorStatus(clientId, sensor);
            this.logger.debug(`Sensor status notification sent for client ${clientId}`);
        } catch (error) {
            this.logger.error(`Failed to send sensor status notification: ${error.message}`);
        }
    }

    /**
     * Send a notification to a specific user
     */
    sendToUser(userId: string, notification: {
        type: string;
        title: string;
        message: string;
        severity?: 'info' | 'warning' | 'error' | 'success';
        actionUrl?: string;
    }) {
        try {
            this.notificationsGateway.pushToUser(userId, notification);
            this.logger.debug(`Notification sent to user ${userId}`);
        } catch (error) {
            this.logger.error(`Failed to send user notification: ${error.message}`);
        }
    }

    /**
     * Send system-wide event (visible to all connected clients)
     */
    sendSystemEvent(event: {
        type: 'maintenance' | 'update' | 'warning' | 'info';
        message: string;
        severity: 'low' | 'medium' | 'high' | 'critical';
    }) {
        try {
            this.notificationsGateway.pushSystemEvent(event);
            this.logger.debug(`System event broadcast: ${event.type}`);
        } catch (error) {
            this.logger.error(`Failed to broadcast system event: ${error.message}`);
        }
    }

    /**
     * Get count of connected clients for an organization
     */
    async getConnectedCount(clientId: string): Promise<number> {
        return this.notificationsGateway.getConnectedClientsCount(clientId);
    }
}
