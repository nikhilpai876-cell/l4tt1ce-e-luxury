import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { faker } from '@faker-js/faker';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Seeding database...');

  // Clean existing data
  await prisma.orders.deleteMany({});
  await prisma.media_Assets.deleteMany({});
  await prisma.product_Variants.deleteMany({});
  await prisma.products.deleteMany({});
  await prisma.users.deleteMany({});

  // 1. Create Users (for 5000 orders, we'll create say 100 users)
  const usersToCreate = [];
  for (let i = 0; i < 100; i++) {
    usersToCreate.push({
      email: faker.internet.email(),
      stripe_customer_id: `cus_${faker.string.alphanumeric(14)}`,
      default_payment_token: `pm_${faker.string.alphanumeric(14)}`,
      shipping_metadata: {
        address: faker.location.streetAddress(),
        city: faker.location.city(),
        zip: faker.location.zipCode(),
        country: faker.location.countryCode()
      }
    });
  }
  await prisma.users.createMany({ data: usersToCreate });
  const users = await prisma.users.findMany();

  // 2. Create 50 Products with Variants and Media
  const productsList = [];
  for (let i = 0; i < 50; i++) {
    const title = faker.commerce.productName();
    const slug = faker.helpers.slugify(title).toLowerCase() + '-' + faker.string.alphanumeric(4);
    
    // Create Product
    const product = await prisma.products.create({
      data: {
        title,
        slug,
        base_price_cents: faker.number.int({ min: 10000, max: 500000 }), // $100 to $5000
        exclusivity_level: faker.helpers.arrayElement(['public', 'public', 'archive']),
        is_active: true,
      }
    });

    // Create 4 Media Assets per product
    for (let m = 0; m < 4; m++) {
      await prisma.media_Assets.create({
        data: {
          product_id: product.id,
          cdn_uri: `https://cdn.l4tt1ce.example.com/assets/${product.id}/asset_${m}.mp4`,
          resolution_profile: m === 0 ? '4K_ProRes' : '1080p_WebM',
          sort_order: m
        }
      });
    }

    // Create 1-3 variants per product
    const variantCount = faker.number.int({ min: 1, max: 3 });
    for (let v = 0; v < variantCount; v++) {
      await prisma.product_Variants.create({
        data: {
          product_id: product.id,
          sku: `SKU-${faker.string.alphanumeric(8).toUpperCase()}`,
          stock_count: faker.number.int({ min: 0, max: 100 }),
          attributes: {
            size: faker.helpers.arrayElement(['S', 'M', 'L', 'XL']),
            color: faker.color.human()
          }
        }
      });
    }
  }

  // 3. Create 5000 Orders
  const orderBatchSize = 1000;
  const totalOrders = 5000;

  for (let i = 0; i < totalOrders; i += orderBatchSize) {
    const ordersToCreate = [];
    for (let j = 0; j < orderBatchSize; j++) {
      const user = faker.helpers.arrayElement(users);
      ordersToCreate.push({
        user_id: user.id,
        stripe_intent_id: `pi_${faker.string.alphanumeric(24)}`,
        total_amount_cents: faker.number.int({ min: 10000, max: 500000 }),
        status: faker.helpers.arrayElement(['pending', 'processing', 'failed'])
      });
    }
    await prisma.orders.createMany({ data: ordersToCreate });
    console.log(`Created ${i + orderBatchSize} orders...`);
  }

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
