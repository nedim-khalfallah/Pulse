import {
    Controller, Get, Post, Patch, Delete, Put,
    Param, Body, Query, UseGuards, ParseIntPipe, HttpCode, HttpStatus,
    Req, ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';

/**
 * Super-admin scoped clients controller.
 * Full CRUD + lifecycle management for client organisations.
 */
@ApiTags('superadmin/clients')
@Controller('superadmin/clients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class ClientsController {
    constructor(private readonly clientsService: ClientsService) { }

    @Get()
    @ApiOperation({ summary: 'List all clients' })
    findAll(
        @Query('isActive') isActive?: string,
        @Query('plan') plan?: string,
        @Query('search') search?: string,
    ) {
        return this.clientsService.findAllAdmin({ isActive, plan, search });
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get client by ID' })
    findOne(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new client' })
    create(@Body() dto: CreateClientDto) {
        return this.clientsService.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update client details' })
    update(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<CreateClientDto>) {
        return this.clientsService.update(id, dto);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'Soft-delete a client' })
    async remove(@Param('id', ParseIntPipe) id: number) {
        await this.clientsService.softDelete(id);
    }

    @Put(':id/activate')
    @ApiOperation({ summary: 'Activate a client' })
    activate(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.activate(id);
    }

    @Put(':id/deactivate')
    @ApiOperation({ summary: 'Deactivate a client' })
    deactivate(
        @Param('id', ParseIntPipe) id: number,
        @Body() body?: { reason?: 'cancelled' | 'payment_failed' | 'manual' }
    ) {
        return this.clientsService.deactivate(id, body?.reason);
    }

    @Post(':id/generate-api-key')
    @ApiOperation({ summary: 'Generate API key for client' })
    generateApiKey(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.generateApiKey(id);
    }

    @Post(':id/regenerate-api-key')
    @ApiOperation({ summary: 'Regenerate API key for client' })
    regenerateApiKey(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.regenerateApiKey(id);
    }

    @Post(':id/send-credentials')
    @ApiOperation({ summary: 'Send sensor installation credentials via email' })
    async sendCredentials(
        @Param('id', ParseIntPipe) id: number,
        @Body('recipientEmail') recipientEmail: string,
    ) {
        return this.clientsService.sendCredentials(id, recipientEmail);
    }

    @Get(':id/resolved-features')
    @ApiOperation({ summary: 'Get client features resolved by overrides and plans' })
    getResolvedFeatures(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.getResolvedFeatures(id);
    }
}


/**
 * Read-only public controller used by admin dashboards for dropdown lists.
 * Requires JWT but NOT super-admin role.
 */
@ApiTags('clients')
@Controller('clients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class PublicClientsController {
    constructor(private readonly clientsService: ClientsService) { }

    @Get()
    @ApiOperation({ summary: 'List active clients (for dropdowns)' })
    findAll() {
        return this.clientsService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get client by ID' })
    findOne(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.findOne(id);
    }

    @Get(':id/resolved-features')
    @ApiOperation({ summary: 'Get client features resolved by overrides and plans' })
    getResolvedFeatures(@Param('id', ParseIntPipe) id: number) {
        return this.clientsService.getResolvedFeatures(id);
    }

    @Patch(':id/settings')
    @ApiOperation({ summary: 'Update client settings (expected countries)' })
    updateSettings(
        @Param('id', ParseIntPipe) id: number,
        @Body() body: { expectedCountries?: string[] },
        @Req() req: any
    ) {
        if (+req.user.clientId !== id) {
            throw new ForbiddenException('You can only update your own organization settings.');
        }
        return this.clientsService.updateSettings(id, body);
    }
}
