import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Request, Put } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminUsersService } from './superadmin-users.service';
import { CreateUserDto } from '../../users/dto/create-user.dto';
import { UpdateUserDto } from '../../users/dto/update-user.dto';

@ApiTags('superadmin-users')
@Controller('superadmin/users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminUsersController {
    constructor(private readonly superAdminUsersService: SuperAdminUsersService) { }

    @Get()
    @ApiOperation({ summary: 'Get all users across all clients' })
    @ApiQuery({ name: 'clientId', required: false })
    @ApiQuery({ name: 'role', required: false })
    @ApiQuery({ name: 'isActive', required: false })
    async findAll(
        @Query('clientId') clientId?: string,
        @Query('role') role?: string,
        @Query('isActive') isActive?: string,
    ) {
        return this.superAdminUsersService.findAll({
            clientId,
            role,
            isActive: isActive === 'true' ? true : isActive === 'false' ? false : undefined,
        });
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get user by ID with full details' })
    async findOne(@Param('id') id: string) {
        return this.superAdminUsersService.findOneWithDetails(+id);
    }

    @Post()
    @ApiOperation({ summary: 'Create user for any client' })
    async create(@Body() createUserDto: CreateUserDto & { clientId: string }) {
        return this.superAdminUsersService.create(createUserDto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update any user' })
    async update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
        return this.superAdminUsersService.update(+id, updateUserDto);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete any user (soft delete)' })
    async remove(@Param('id') id: string) {
        return this.superAdminUsersService.remove(+id);
    }

    @Post(':id/reset-password')
    @ApiOperation({ summary: 'Reset user password' })
    async resetPassword(
        @Param('id') id: string,
        @Body('newPassword') newPassword: string,
        @Body('mustChangePassword') mustChangePassword?: boolean,
    ) {
        return this.superAdminUsersService.resetPassword(+id, newPassword, mustChangePassword);
    }

    @Put(':id/activate')
    @ApiOperation({ summary: 'Activate user' })
    async activate(@Param('id') id: string) {
        return this.superAdminUsersService.setActiveStatus(+id, true);
    }

    @Put(':id/deactivate')
    @ApiOperation({ summary: 'Deactivate user' })
    async deactivate(@Param('id') id: string) {
        return this.superAdminUsersService.setActiveStatus(+id, false);
    }
}
