import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Request, Query } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';
import { CreateIntegrationDto, UpdateIntegrationDto, TestIntegrationDto } from './dto/integrations.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';

@Controller('superadmin/integrations')
@UseGuards(JwtAuthGuard, SuperAdminGuard, PermissionsGuard)
export class IntegrationsController {
    constructor(private readonly integrationsService: IntegrationsService) { }

    @Post()
    @RequirePermissions('integrations.write')
    create(@Body() createIntegrationDto: CreateIntegrationDto, @Request() req) {
        return this.integrationsService.create(createIntegrationDto, req.user.id);
    }

    @Get()
    @RequirePermissions('integrations.read')
    findAll() {
        return this.integrationsService.findAll();
    }

    @Get(':id')
    @RequirePermissions('integrations.read')
    findOne(@Param('id') id: string) {
        return this.integrationsService.findOne(+id);
    }

    @Patch(':id')
    @RequirePermissions('integrations.write')
    update(@Param('id') id: string, @Body() updateIntegrationDto: UpdateIntegrationDto) {
        return this.integrationsService.update(+id, updateIntegrationDto);
    }

    @Delete(':id')
    @RequirePermissions('integrations.delete')
    remove(@Param('id') id: string) {
        return this.integrationsService.remove(+id);
    }

    @Post(':id/test')
    @RequirePermissions('integrations.write')
    testIntegration(@Param('id') id: string, @Body() testDto: TestIntegrationDto) {
        return this.integrationsService.testIntegration(+id, testDto);
    }

    @Get(':id/deliveries')
    @RequirePermissions('integrations.read')
    getDeliveries(@Param('id') id: string, @Query('limit') limit?: string) {
        return this.integrationsService.getDeliveryHistory(+id, limit ? +limit : 50);
    }
}
