import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../server';

export default async function (fastify: FastifyInstance) {
  // GET /api/v1/products
  fastify.get('/', async (request: FastifyRequest<{
    Querystring: { cursor?: string, limit?: string }
  }>, reply: FastifyReply) => {
    try {
      const limit = request.query.limit ? parseInt(request.query.limit) : 20;
      const cursor = request.query.cursor;

      const products = await prisma.products.findMany({
        take: limit,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        where: {
          is_active: true
        },
        include: {
          Media_Assets: {
            orderBy: { sort_order: 'asc' }
          }
        },
        orderBy: {
          id: 'asc' // Required for stable cursor pagination
        }
      });

      const nextCursor = products.length === limit ? products[products.length - 1].id : null;

      // Set Cache-Control header for Edge caching
      reply.header('Cache-Control', 'public, max-age=60');

      return reply.send({
        success: true,
        data: products,
        meta: { nextCursor }
      });
    } catch (error: any) {
      return reply.status(500).send({
        success: false,
        error: { code: 'INTERNAL_SERVER_ERROR', message: error.message }
      });
    }
  });

  // GET /api/v1/products/:slug
  fastify.get('/:slug', async (request: FastifyRequest<{
    Params: { slug: string }
  }>, reply: FastifyReply) => {
    try {
      const { slug } = request.params;
      const product = await prisma.products.findUnique({
        where: { slug },
        include: {
          Media_Assets: { orderBy: { sort_order: 'asc' } },
          Product_Variants: true
        }
      });

      if (!product || !product.is_active) {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Product not found' }
        });
      }

      // Check Exclusivity Level
      if (product.exclusivity_level === 'archive') {
        const authHeader = request.headers.authorization;
        const expectedToken = process.env.ARCHIVE_ACCESS_TOKEN || 'secret-archive-token';
        
        if (!authHeader || authHeader !== `Bearer ${expectedToken}`) {
          return reply.status(403).send({
            success: false,
            error: { code: 'FORBIDDEN', message: 'Archive access requires valid authorization token.' }
          });
        }
      }

      reply.header('Cache-Control', 'public, max-age=60');

      return reply.send({
        success: true,
        data: product
      });
    } catch (error: any) {
      return reply.status(500).send({
        success: false,
        error: { code: 'INTERNAL_SERVER_ERROR', message: error.message }
      });
    }
  });
}
