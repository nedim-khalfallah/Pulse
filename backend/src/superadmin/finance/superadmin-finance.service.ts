import { Injectable, OnModuleInit, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { PricingPlan } from './entities/pricing-plan.entity';
import { Addon } from './entities/addon.entity';
import { CreatePricingPlanDto, UpdatePricingPlanDto } from './dto/pricing-plan.dto';
import { CreateAddonDto, UpdateAddonDto } from './dto/addon.dto';

@Injectable()
export class SuperAdminFinanceService implements OnModuleInit {
    constructor(
        @InjectRepository(Client)
        private clientRepository: Repository<Client>,
        @InjectRepository(PricingPlan)
        private pricingPlanRepository: Repository<PricingPlan>,
        @InjectRepository(Addon)
        private addonRepository: Repository<Addon>,
        private dataSource: DataSource,
    ) { }

    async onModuleInit() {
        try {
            await this.dataSource.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS "add_ons" JSONB;`);
            await this.dataSource.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS "discount_amount" DOUBLE PRECISION DEFAULT 0;`);
            await this.dataSource.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS "discount_type" VARCHAR(50) DEFAULT 'fixed';`);
            await this.dataSource.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS "stripe_customer_id" VARCHAR(255);`);
            await this.dataSource.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS "stripe_subscription_id" VARCHAR(255);`);
            console.log('Successfully checked/added columns to clients table.');
            
            await this.dataSource.query(`
                CREATE TABLE IF NOT EXISTS addons (
                    id SERIAL PRIMARY KEY,
                    key VARCHAR(255) UNIQUE NOT NULL,
                    name VARCHAR(255) NOT NULL,
                    price DOUBLE PRECISION NOT NULL,
                    interval VARCHAR(50) DEFAULT 'mo',
                    created_at TIMESTAMP DEFAULT NOW(),
                    updated_at TIMESTAMP DEFAULT NOW()
                );
            `);
            console.log('Successfully checked/created addons table.');
            
            // Seed base addons if none exist in DB
            const count = await this.addonRepository.count();
            if (count === 0) {
                await this.addonRepository.save([
                    { key: 'cold-storage', name: 'Log Cold Storage', price: 5, interval: 'mo' },
                    { key: 'extra-device', name: 'Additional Protected Device (1 Device)', price: 15, interval: 'mo' }
                ]);
                console.log('Successfully seeded base addons.');
            }
        } catch (error) {
            console.error('Failed to auto-migrate clients/addons table:', error);
        }
    }

    // --- Pricing Plans CRUD ---

    async getAllPlans(): Promise<PricingPlan[]> {
        return this.pricingPlanRepository.find({
            order: { price: 'ASC' }
        });
    }

    async getPlanById(id: number): Promise<PricingPlan> {
        const plan = await this.pricingPlanRepository.findOne({ where: { id } });
        if (!plan) {
            throw new NotFoundException(`Pricing plan with ID ${id} not found`);
        }
        return plan;
    }

    async createPlan(dto: CreatePricingPlanDto): Promise<PricingPlan> {
        const plan = this.pricingPlanRepository.create(dto);
        return this.pricingPlanRepository.save(plan);
    }

    async updatePlan(id: number, dto: UpdatePricingPlanDto): Promise<PricingPlan> {
        const plan = await this.getPlanById(id);
        Object.assign(plan, dto);
        return this.pricingPlanRepository.save(plan);
    }

    async deletePlan(id: number): Promise<void> {
        const plan = await this.getPlanById(id);
        await this.pricingPlanRepository.remove(plan);
    }

    // --- Addons CRUD ---

    async getAllAddons(): Promise<Addon[]> {
        return this.addonRepository.find({
            order: { name: 'ASC' }
        });
    }

    async getAddonById(id: number): Promise<Addon> {
        const addon = await this.addonRepository.findOne({ where: { id } });
        if (!addon) {
            throw new NotFoundException(`Addon with ID ${id} not found`);
        }
        return addon;
    }

    async createAddon(dto: CreateAddonDto): Promise<Addon> {
        const addon = this.addonRepository.create(dto);
        return this.addonRepository.save(addon);
    }

    async updateAddon(id: number, dto: UpdateAddonDto): Promise<Addon> {
        const addon = await this.getAddonById(id);
        Object.assign(addon, dto);
        return this.addonRepository.save(addon);
    }

    async deleteAddon(id: number): Promise<void> {
        const addon = await this.getAddonById(id);
        await this.addonRepository.remove(addon);
    }

    // --- Financial Statistics ---

    async getFinanceStats() {
        const [clients, dbPlans, dbAddons] = await Promise.all([
            this.clientRepository.find({
                where: { isActive: true },
                relations: ['pricingPlan']
            }),
            this.getAllPlans(),
            this.getAllAddons()
        ]);

        let totalRevenue = 0;
        const revenueByPlan: Record<string, number> = {
            'AddOns': 0,
        };
        const countsByPlan: Record<string, number> = {};

        // Initialize plans dynamically from database
        for (const plan of dbPlans) {
            revenueByPlan[plan.name] = 0;
            countsByPlan[plan.name] = 0;
        }

        for (const client of clients) {
            // Find matched pricing plan
            const planKey = client.subscriptionPlan?.toLowerCase() || 'starter';
            
            const matchedPlan = client.pricingPlan || 
                dbPlans.find(p => p.id.toString() === client.pricingPlanId) || 
                dbPlans.find(p => p.name.toLowerCase() === planKey) || 
                dbPlans[0];

            let basePrice = 0;
            let interval = 'mo';

            if (matchedPlan) {
                basePrice = matchedPlan.price;
                interval = matchedPlan.interval;
            }

            // Apply client-level discount
            const clientDiscount = (client as any).discountAmount || 0;
            const clientDiscountType = (client as any).discountType || 'fixed';

            if (clientDiscountType === 'percentage') {
                basePrice = basePrice * (1 - clientDiscount / 100);
            } else {
                basePrice = Math.max(0, basePrice - clientDiscount);
            }

            const baseARR = matchedPlan && interval === 'yr' 
                ? basePrice 
                : basePrice * 12;

            totalRevenue += baseARR;

            if (matchedPlan) {
                if (revenueByPlan[matchedPlan.name] !== undefined) {
                    revenueByPlan[matchedPlan.name] += baseARR;
                }
                if (countsByPlan[matchedPlan.name] !== undefined) {
                    countsByPlan[matchedPlan.name] += 1;
                }
            }

            // Calculate Dynamic Add-ons Revenue
            let monthlyAddonsPrice = 0;
            if (client.addOns && Array.isArray(client.addOns)) {
                for (const clientAddon of (client.addOns as any[])) {
                    const addonKey = typeof clientAddon === 'string' ? clientAddon : clientAddon.key;
                    const addonQty = typeof clientAddon === 'string' ? 1 : (clientAddon.quantity || 1);
                    
                    const dbAddon = dbAddons.find(a => a.key === addonKey);
                    if (dbAddon) {
                        const overridePrice = typeof clientAddon === 'string' ? undefined : clientAddon.priceOverride;
                        const baseAddonPrice = overridePrice !== undefined ? overridePrice : dbAddon.price;
                        let addonCost = baseAddonPrice * addonQty;
                        
                        const addonDiscount = typeof clientAddon === 'string' ? 0 : (clientAddon.discountAmount || 0);
                        const addonDiscountType = typeof clientAddon === 'string' ? 'fixed' : (clientAddon.discountType || 'fixed');
                        
                        if (addonDiscountType === 'percentage') {
                            addonCost = addonCost * (1 - addonDiscount / 100);
                        } else {
                            addonCost = Math.max(0, addonCost - addonDiscount);
                        }
                        
                        monthlyAddonsPrice += addonCost;
                    }
                }
            }

            const addonsARR = monthlyAddonsPrice * 12;
            totalRevenue += addonsARR;
            revenueByPlan['AddOns'] += addonsARR;
        }

        // Calculate Plan Distribution (Percentage/Counts)
        const planDistribution = Object.entries(countsByPlan).map(([name, count]) => ({
            name,
            value: count,
            revenue: revenueByPlan[name] || 0,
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

    async getInvoices() {
        const [clients, dbPlans, dbAddons] = await Promise.all([
            this.clientRepository.find({
                relations: ['pricingPlan']
            }),
            this.getAllPlans(),
            this.getAllAddons()
        ]);

        const invoices: any[] = [];
        
        // Generate invoices for the last 6 months based on client subscription active records
        for (const client of clients) {
            const planKey = client.subscriptionPlan?.toLowerCase() || 'starter';
            const matchedPlan = client.pricingPlan || 
                dbPlans.find(p => p.id.toString() === client.pricingPlanId) || 
                dbPlans.find(p => p.name.toLowerCase() === planKey) || 
                dbPlans[0];
                
            let basePrice = matchedPlan ? matchedPlan.price : 99;
            const clientDiscount = (client as any).discountAmount || 0;
            const clientDiscountType = (client as any).discountType || 'fixed';

            if (clientDiscountType === 'percentage') {
                basePrice = basePrice * (1 - clientDiscount / 100);
            } else {
                basePrice = Math.max(0, basePrice - clientDiscount);
            }

            // Calculate Add-ons Price
            let monthlyAddonsPrice = 0;
            if (client.addOns && Array.isArray(client.addOns)) {
                for (const clientAddon of (client.addOns as any[])) {
                    const addonKey = typeof clientAddon === 'string' ? clientAddon : clientAddon.key;
                    const addonQty = typeof clientAddon === 'string' ? 1 : (clientAddon.quantity || 1);
                    
                    const dbAddon = dbAddons.find(a => a.key === addonKey);
                    if (dbAddon) {
                        const overridePrice = typeof clientAddon === 'string' ? undefined : clientAddon.priceOverride;
                        const baseAddonPrice = overridePrice !== undefined ? overridePrice : dbAddon.price;
                        let addonCost = baseAddonPrice * addonQty;
                        
                        const addonDiscount = typeof clientAddon === 'string' ? 0 : (clientAddon.discountAmount || 0);
                        const addonDiscountType = typeof clientAddon === 'string' ? 'fixed' : (clientAddon.discountType || 'fixed');
                        
                        if (addonDiscountType === 'percentage') {
                            addonCost = addonCost * (1 - addonDiscount / 100);
                        } else {
                            addonCost = Math.max(0, addonCost - addonDiscount);
                        }
                        
                        monthlyAddonsPrice += addonCost;
                    }
                }
            }

            const totalInvoiceAmount = basePrice + monthlyAddonsPrice;
            const clientCreatedAt = new Date(client.createdAt || '2026-01-01');

            // Generate monthly invoices starting from client's creation date up to today (max 6 invoices per client)
            const today = new Date();
            let currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
            let monthsGenerated = 0;

            while (currentMonth >= clientCreatedAt && monthsGenerated < 6) {
                // Generate Invoice Date: say, the 5th of each month, or client created day
                const invoiceDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), Math.min(clientCreatedAt.getDate(), 28));
                
                if (invoiceDate <= today) {
                    const formattedDate = invoiceDate.toISOString().split('T')[0];
                    const monthStr = (invoiceDate.getMonth() + 1).toString().padStart(2, '0');
                    const invoiceId = `INV-${invoiceDate.getFullYear()}-${monthStr}-${client.id.toString().padStart(3, '0')}`;
                    
                    // Determine Status:
                    // If client is deactivated, invoices are 'failed' or 'pending'
                    // If client is active and it's current month, it could be 'paid' or 'pending'. Let's say all previous months are 'paid', current month is 'paid' for active or 'pending'.
                    let status = 'paid';
                    if (!client.isActive) {
                        status = monthsGenerated === 0 ? 'failed' : 'paid';
                    } else if (monthsGenerated === 0 && invoiceDate.getDate() > today.getDate() - 3) {
                        // Very recent invoice in current month
                        status = 'pending';
                    }

                    invoices.push({
                        id: invoiceId,
                        client: client.name,
                        clientSubdomain: (client as any).subdomain,
                        amount: totalInvoiceAmount,
                        status,
                        date: formattedDate,
                        planName: matchedPlan ? matchedPlan.name : 'Starter',
                    });
                    
                    monthsGenerated++;
                }

                // Go to previous month
                currentMonth.setMonth(currentMonth.getMonth() - 1);
            }
        }

        // Sort invoices by date descending
        return invoices.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }
}
