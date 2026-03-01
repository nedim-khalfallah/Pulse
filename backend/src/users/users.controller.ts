import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    UseGuards,
    Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('users')
@Controller('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsersController {
    constructor(private readonly usersService: UsersService) { }

    @Post()
    @RequirePermissions('users.write')
    @ApiOperation({ summary: 'Create a new user' })
    create(@Request() req, @Body() createUserDto: CreateUserDto) {
        const clientId = req.user.clientId;
        return this.usersService.create(clientId, createUserDto);
    }

    @Get()
    @RequirePermissions('users.read')
    @ApiOperation({ summary: 'Get all users' })
    findAll(@Request() req) {
        const clientId = req.user.clientId;
        return this.usersService.findAll(clientId);
    }

    @Get(':id')
    @RequirePermissions('users.read')
    @ApiOperation({ summary: 'Get user by ID' })
    findOne(@Param('id') id: string) {
        return this.usersService.findOne(+id);
    }

    @Patch(':id')
    @RequirePermissions('users.write')
    @ApiOperation({ summary: 'Update a user' })
    update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
        return this.usersService.update(+id, updateUserDto);
    }

    @Delete(':id')
    @UseGuards(RolesGuard)
    @RequirePermissions('users.delete')
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Delete a user (soft delete)' })
    remove(@Param('id') id: string) {
        return this.usersService.remove(+id);
    }
}
