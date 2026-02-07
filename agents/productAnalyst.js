const OpenAI = require('openai');

const SYSTEM_PROMPT = `You are the Product Analyst agent. Your job is to deeply analyze consumer reviews for a specific Amazon product and extract actionable intelligence.

You must produce a structured analysis covering:
1. SENTIMENT OVERVIEW — Overall sentiment breakdown (positive/neutral/negative percentages)
2. TOP PRAISE THEMES — What customers love most (with example quotes)
3. TOP COMPLAINT THEMES — What customers hate or wish was different (with example quotes)
4. UNMET NEEDS — Things customers wish the product did but doesn't
5. PURCHASE TRIGGERS — What convinced people to buy
6. DEAL-BREAKERS — What made people return or regret buying
7. CUSTOMER SEGMENTS — Distinct groups of buyers you can identify from reviews

Be specific. Use data from the reviews. Quote customers directly. This analysis will be used to find opportunities to recruit new consumers.`;

async function run(openai, productDetails, reviews, emit) {
  emit('status', 'Product Analyst starting review analysis...');

  if (!reviews || reviews.length === 0) {
    emit('status', 'Product Analyst: No reviews found to analyze.');
    return {
      agent: 'Product Analyst',
      analysis: 'No reviews were available for analysis. The scraper may have been blocked or the product has no reviews.',
      reviewCount: 0,
    };
  }

  emit('status', `Product Analyst: Analyzing ${reviews.length} reviews for "${productDetails.title}"...`);

  const reviewText = reviews
    .map((r, i) => `Review ${i + 1} [${r.rating}/5 stars${r.verified ? ', Verified' : ''}]: "${r.title}" — ${r.body}`)
    .join('\n\n');

  const userPrompt = `Product: ${productDetails.title}
Price: ${productDetails.price}
Overall Rating: ${productDetails.rating}
Total Reviews: ${productDetails.reviewCount}
Category: ${productDetails.category}
Description: ${productDetails.description}

--- CUSTOMER REVIEWS (${reviews.length} scraped) ---

${reviewText}

Provide your full structured analysis now.`;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.3,
      max_tokens: 3000,
    });

    const analysis = response.choices[0].message.content;
    emit('status', 'Product Analyst: Analysis complete.');
    emit('result', { agent: 'Product Analyst', analysis });

    return {
      agent: 'Product Analyst',
      analysis,
      reviewCount: reviews.length,
      productTitle: productDetails.title,
    };
  } catch (err) {
    emit('status', `Product Analyst error: ${err.message}`);
    return {
      agent: 'Product Analyst',
      analysis: `Error during analysis: ${err.message}`,
      reviewCount: reviews.length,
    };
  }
}

module.exports = { run };
