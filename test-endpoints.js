async function runTests() {
  console.log("=== Running API Tests ===");

  try {
    // 1. Test Products List
    console.log("\n1. Testing GET /api/v1/products...");
    const productsRes = await fetch("http://127.0.0.1:3000/api/v1/products");
    const productsBody = await productsRes.json();
    
    if (productsBody.success) {
      console.log(`✅ Success: Fetched ${productsBody.data.length} products.`);
    } else {
      console.log("❌ Failed:", productsBody);
      return;
    }

    const firstProduct = productsBody.data[0];
    
    // 2. Test Single Product
    console.log(`\n2. Testing GET /api/v1/products/${firstProduct.slug}...`);
    const singleProductRes = await fetch(`http://127.0.0.1:3000/api/v1/products/${firstProduct.slug}`);
    const singleProductBody = await singleProductRes.json();
    
    if (singleProductBody.success) {
      console.log(`✅ Success: Fetched product "${singleProductBody.data.title}".`);
      console.log(`   Found ${singleProductBody.data.Product_Variants.length} variants.`);
    } else {
      console.log("❌ Failed:", singleProductBody);
      return;
    }

    const variantId = singleProductBody.data.Product_Variants[0]?.id;

    if (!variantId) {
      console.log("⚠️ No variants found to test checkout.");
      return;
    }

    // 3. Test Express Checkout
    console.log(`\n3. Testing POST /api/v1/checkout/express for variant ${variantId}...`);
    const checkoutRes = await fetch("http://127.0.0.1:3000/api/v1/checkout/express", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variant_id: variantId, quantity: 1 })
    });
    const checkoutBody = await checkoutRes.json();

    if (checkoutBody.success) {
      console.log(`✅ Success: Checkout complete! Order ID: ${checkoutBody.order_id}, Status: ${checkoutBody.status}`);
    } else {
      console.log("❌ Failed (This might be expected if dummy Stripe keys are used or stock is 0):", checkoutBody);
    }

  } catch (error) {
    console.error("Test execution failed:", error.message);
  }
}

runTests();
