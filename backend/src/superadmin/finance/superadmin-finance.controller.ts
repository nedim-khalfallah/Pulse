import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminFinanceService } from './superadmin-finance.service';
import { CreatePricingPlanDto, UpdatePricingPlanDto } from './dto/pricing-plan.dto';
import { CreateAddonDto, UpdateAddonDto } from './dto/addon.dto';

@ApiTags('superadmin-finance')
@Controller('superadmin/finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminFinanceController {
    constructor(private readonly financeService: SuperAdminFinanceService) { }

    @Get('stats')
    @ApiOperation({ summary: 'Get financial statistics (Revenue, Plans)' })
    async getStats() {
        return this.financeService.getFinanceStats();
    }

    @Get('invoices')
    @ApiOperation({ summary: 'Get all dynamic invoices' })
    async getInvoices() {
        return this.financeService.getInvoices();
    }

    // --- Pricing Plans CRUD ---

    @Get('plans')
    @ApiOperation({ summary: 'Get all pricing plans' })
    async getAllPlans() {
        return this.financeService.getAllPlans();
    }

    @Get('plans/:id')
    @ApiOperation({ summary: 'Get a pricing plan by ID' })
    async getPlanById(@Param('id') id: string) {
        return this.financeService.getPlanById(+id);
    }

    @Post('plans')
    @ApiOperation({ summary: 'Create a new pricing plan' })
    async createPlan(@Body() dto: CreatePricingPlanDto) {
        return this.financeService.createPlan(dto);
    }

    @Patch('plans/:id')
    @ApiOperation({ summary: 'Update an existing pricing plan' })
    async updatePlan(@Param('id') id: string, @Body() dto: UpdatePricingPlanDto) {
        return this.financeService.updatePlan(+id, dto);
    }

    @Delete('plans/:id')
    @ApiOperation({ summary: 'Delete a pricing plan' })
    async deletePlan(@Param('id') id: string) {
        return this.financeService.deletePlan(+id);
    }

    // --- Addons CRUD ---

    @Get('addons')
    @ApiOperation({ summary: 'Get all dynamic addons' })
    async getAllAddons() {
        return this.financeService.getAllAddons();
    }

    @Get('addons/:id')
    @ApiOperation({ summary: 'Get an addon by ID' })
    async getAddonById(@Param('id') id: string) {
        return this.financeService.getAddonById(+id);
    }

    @Post('addons')
    @ApiOperation({ summary: 'Create a new addon' })
    async createAddon(@Body() dto: CreateAddonDto) {
        return this.financeService.createAddon(dto);
    }

    @Patch('addons/:id')
    @ApiOperation({ summary: 'Update an existing addon' })
    async updateAddon(@Param('id') id: string, @Body() dto: UpdateAddonDto) {
        return this.financeService.updateAddon(+id, dto);
    }

    @Delete('addons/:id')
    @ApiOperation({ summary: 'Delete an addon' })
    async deleteAddon(@Param('id') id: string) {
        return this.financeService.deleteAddon(+id);
    }
}
