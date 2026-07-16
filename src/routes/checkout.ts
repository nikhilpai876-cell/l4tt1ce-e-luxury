import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../server';
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_dummy', {
  apiVersion: '2024-06-20' as any,
});

export default async function (fastify: FastifyInstance) {
  // POST /api/v1/checkout/express
  fastify.post('/express', async (request: FastifyRequest<{
    Body: { variant_id: string; quantity: number; user_id?: string }
  }>, reply: FastifyReply) => {
    try {
      const { variant_id, quantity, user_id } = request.body;
      
      // 1. Resolve User (In a real app, this is from the auth token middleware)
      // For this implementation, we allow passing a user_id or pick the first user for testing.
      const userId = user_id || (await prisma.users.findFirst())?.id;
      if (!userId) {
         return reply.status(401).send({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'User resolution failed' }
         });
      }

      const user = await prisma.users.findUnique({ where: { id: userId } });
      if (!user || !user.stripe_customer_id || !user.default_payment_token) {
        return reply.status(400).send({
          success: false,
          error: { code: 'MISSING_PAYMENT_METHOD', message: 'User lacks default payment method.' }
        });
      }

      // 2. Atomic Transaction: Check stock, deduct stock, create intent, record order.
      // We use Prisma's interactive transactions which executes a block within a single database transaction.
      const orderData = await prisma.$transaction(async (tx) => {
        // We use a raw query here for the row-level lock (SELECT ... FOR UPDATE) to avoid race conditions.
        const variantLock: any[] = await tx.$queryRaw`
          SELECT stock_count, product_id FROM "Product_Variants" 
          WHERE id = ${variant_id}::uuid FOR UPDATE
        `;

        if (variantLock.length === 0) {
          throw new Error('Variant not found');
        }
        if (variantLock[0].stock_count < quantity) {
          throw new Error('Insufficient stock');
        }

        const product = await tx.products.findUnique({ where: { id: variantLock[0].product_id } });
        if (!product) throw new Error('Product not found');

        const amountToCharge = product.base_price_cents * quantity;

        // Decrement stock
        await tx.product_Variants.update({
          where: { id: variant_id },
          data: { stock_count: { decrement: quantity } }
        });

        // Instant Stripe Intent with confirm: true
        // If Stripe fails, it throws an error and rolls back the transaction.
        let stripeIntent;
        try {
          stripeIntent = await stripe.paymentIntents.create({
            amount: amountToCharge,
            currency: 'usd',
            customer: user.stripe_customer_id as string,
            payment_method: user.default_payment_token as string,
            off_session: true,
            confirm: true,
            metadata: { variant_id, user_id: user.id }
          });
        } catch (stripeError: any) {
          // Wrap stripe errors so the transaction catches it
          throw new Error(`Stripe Error: ${stripeError.message}`);
        }

        // Record historical transaction
        const order = await tx.orders.create({
          data: {
            user_id: user.id,
            stripe_intent_id: stripeIntent.id,
            total_amount_cents: amountToCharge,
            status: 'processing' // Starts processing, webhooks will handle the rest
          }
        });

        return { orderId: order.id, status: order.status };
      });

      return reply.send({
        success: true,
        order_id: orderData.orderId,
        status: orderData.status
      });

    } catch (error: any) {
      if (error.message.includes('Insufficient stock') || error.message.includes('Variant not found') || error.message.includes('Stripe Error')) {
        return reply.status(400).send({
          success: false,
          error: { code: 'CHECKOUT_FAILED', message: error.message }
        });
      }
      return reply.status(500).send({
        success: false,
        error: { code: 'INTERNAL_SERVER_ERROR', message: error.message }
      });
    }
  });
}
