import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS for Next.js frontend
  // Enable CORS for Next.js frontend
  app.enableCors({
    origin: [
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
      process.env.CORS_ORIGIN
    ].filter(Boolean),
    credentials: true,
  });

  // Enable validation pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger API documentation
  const config = new DocumentBuilder()
    .setTitle('VetraGuard API')
    .setDescription('VetraGuard IDS/IPS Backend API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const port = process.env.PORT || 3001;
  await app.listen(port);

  console.log(`\n=================================================================`);
  console.log(` VetraGuard Backend API`);
  console.log(`=================================================================`);
  console.log(` Application is running on: http://localhost:${port}`);
  console.log(` Swagger UI: http://localhost:${port}/api`);
  console.log(`=================================================================\n`);
}

bootstrap();
// Backend restarted
