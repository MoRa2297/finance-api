import type { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import * as request from 'supertest';
import { createE2eApp } from './e2e-app';

describe('Health (e2e)', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    app = await createE2eApp();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /health', () => {
    it('should return 200 with status ok', async () => {
      const response = await request(server).get('/health').expect(200);

      expect(response.body).toHaveProperty('data');
      expect(response.body.data).toHaveProperty('status', 'ok');
      expect(response.body.data).toHaveProperty('timestamp');
      expect(response.body.data).toHaveProperty('uptime');
      expect(typeof response.body.data.uptime).toBe('number');
    });
  });

  describe('GET /health/ready', () => {
    it('should return 200 when DB is reachable', async () => {
      const response = await request(server).get('/health/ready').expect(200);

      expect(response.body.data).toHaveProperty('status', 'ok');
      expect(response.body.data.checks).toHaveProperty('database');
      expect(response.body.data.checks.database.status).toBe('up');
      expect(typeof response.body.data.checks.database.latencyMs).toBe(
        'number',
      );
    });
  });
});
