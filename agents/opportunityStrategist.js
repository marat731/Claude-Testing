const OpenAI = require('openai');

const SYSTEM_PROMPT = `You are the Opportunity Strategist agent. You receive analysis from two other agents — the Product Analyst and the Competitive Scout — and your job is to synthesize their findings into concrete, actionable consumer recruitment strategies.

You must produce EXACTLY 3 competing strategies, each with:
1. STRATEGY NAME — A clear, catchy name
2. TARGET SEGMENT — Who exactly this strategy targets
3. KEY INSIGHT — The core consumer insight this strategy exploits
4. MESSAGING ANGLE — What the marketing message should emphasize
5. CHANNELS — Where to reach these consumers (specific platforms, communities, etc.)
6. EXPECTED IMPACT — Estimated impact (High/Medium/Low) with reasoning
7. RISK FACTORS — What could go wrong
8. QUICK WIN — One thing that could be done THIS WEEK

Make strategies concrete and different from each other. One should be conservative, one moderate, and one aggressive. All must be grounded in the review data provided by the other agents.`;

async function run(openai, productDetails, productAnalysis, competitiveAnalysis, emit) {
  emit('status', 'Opportunity Strategist: Synthesizing findings into recruitment strategies...');

  const userPrompt = `TARGET PRODUCT: ${productDetails.title}
Price: ${productDetails.price} | Rating: ${productDetails.rating}

--- PRODUCT ANALYST FINDINGS ---
${productAnalysis.analysis}

--- COMPETITIVE SCOUT FINDINGS ---
${competitiveAnalysis.analysis}

Based on these findings, create exactly 3 competing consumer recruitment strategies. Make them specific, actionable, and grounded in the review data.`;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.5,
      max_tokens: 3500,
    });

    const analysis = response.choices[0].message.content;
    emit('status', 'Opportunity Strategist: Strategies generated.');
    emit('result', { agent: 'Opportunity Strategist', analysis });

    return {
      agent: 'Opportunity Strategist',
      analysis,
    };
  } catch (err) {
    emit('status', `Opportunity Strategist error: ${err.message}`);
    return {
      agent: 'Opportunity Strategist',
      analysis: `Error during analysis: ${err.message}`,
    };
  }
}

module.exports = { run };
