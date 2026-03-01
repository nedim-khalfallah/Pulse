import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';

// Pricing Configuration (Hardcoded for MVP)
const PLANS = {
    'basic': { price: 1200, currency: 'TND', name: 'Starter' }, // Mapping 'basic' to Starter
    'starter': { price: 1200, currency: 'TND', name: 'Starter' },
    'professional': { price: 6000, currency: 'TND', name: 'Professional' },
    'enterprise': { price: 18000, currency: 'TND', name: 'Enterprise' }
};

const ADDONS = {
    'extra-admin': { price: 50, name: 'Extra Admin Seat' },
    'sms-alerts': { price: 100, name: 'SMS/Email Alerts' },
    'custom-ml': { price: 1000, name: 'Custom ML Model' },
    'compliance': { price: 250, name: 'Compliance Reports' }
};

@Injectable()
export class SuperAdminFinanceService implements OnModuleInit {
    constructor(
        @InjectRepository(Client)
        private clientRepository: Repository<Client>,
        private dataSource: DataSource,
    ) { }

    async onModuleInit() {
        try {
            await this.dataSource.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS "add_ons" JSONB;`);
            console.log('Successfully checked/added "add_ons" column to clients table.');
        } catch (error) {
            console.error('Failed to auto-migrate clients table:', error);
        }
    }

    async getFinanceStats() {
        const clients = await this.clientRepository.find({
            where: { isActive: true },
        });

        let totalRevenue = 0;
        const revenueByPlan = {
            'Starter': 0,
            'Professional': 0,
            'Enterprise': 0,
            'AddOns': 0,
        };
        const countsByPlan = {
            'Starter': 0,
            'Professional': 0,
            'Enterprise': 0,
        };

        for (const client of clients) {
            // Plan Revenue
            const planKey = client.subscriptionPlan?.toLowerCase() || 'starter';
            const plan = PLANS[planKey] || PLANS['starter'];

            // Normalize plan name for reporting
            const planName = plan.name;

            totalRevenue += plan.price;
            if (revenueByPlan[planName] !== undefined) {
                revenueByPlan[planName] += plan.price;
                countsByPlan[planName] += 1;
            }

            // Add-ons Revenue
            if (client.addOns && Array.isArray(client.addOns)) {
                for (const addonId of client.addOns) {
                    const addon = ADDONS[addonId];
                    if (addon) {
                        totalRevenue += addon.price;
                        revenueByPlan['AddOns'] += addon.price;
                    }
                }
            }
        }

        // Calculate Plan Distribution (Percentage)
        const planDistribution = Object.entries(countsByPlan).map(([name, count]) => ({
            name,
            value: count,
            revenue: revenueByPlan[name],
        }));

        return {
            totalRevenue, // ARR (Annual Recurring Revenue)
            currency: 'TND',
            revenueByPlan,
            planDistribution,
            totalClients: clients.length,
            averageRevenuePerUser: clients.length > 0 ? Math.round(totalRevenue / clients.length) : 0,
        };
    }
}
