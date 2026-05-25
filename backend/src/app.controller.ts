import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { AppService } from './app.service';
import { AgentsService } from './agents/agents.service';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly agentsService: AgentsService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Post('simulate')
  @UseGuards(JwtAuthGuard)
  async simulate(@Body('sensorId') sensorId: number, @Body('type') type: string) {
    return this.agentsService.triggerSimulation(sensorId, type);
  }

  @Post('agents/control')
  @UseGuards(JwtAuthGuard)
  async controlAgent(
    @Body('sensorId') sensorId: number,
    @Body('command') command: string,
    @Body('payload') payload?: any,
  ) {
    return this.agentsService.controlAgent(sensorId, command, payload);
  }
}
