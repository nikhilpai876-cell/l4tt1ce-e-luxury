import 'dotenv/config';
import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import productRoutes from './routes/products';
import checkoutRoutes from './routes/checkout';
import webhookRoutes from './routes/webhooks';

const fastify = Fastify({ logger: true });

// Initialize Prisma 7 with the standard pg adapter
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({ adapter }).$extends({
  query: {
    $allModels: {
      async $allOperations({ operation, model, args, query }) {
        const start = performance.now();
        const result = await query(args);
        const end = performance.now();
        const time = end - start;
        console.log(`[Database Query] ${model}.${operation} took ${time.toFixed(2)}ms`);
        return result;
      },
    },
  },
}) as unknown as PrismaClient;

fastify.register(productRoutes, { prefix: '/api/v1/products' });
fastify.register(checkoutRoutes, { prefix: '/api/v1/checkout' });
fastify.register(webhookRoutes, { prefix: '/api/v1/webhooks' });

fastify.get('/health', async () => {
  return { status: 'ok' };
});

const start = async () => {
  try {
    const port = Number(process.env.PORT) || 3000;
    await fastify.listen({ port, host: '0.0.0.0' });
    console.log(`Server listening on port ${port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
