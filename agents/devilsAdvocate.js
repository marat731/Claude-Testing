const OpenAI = require('openai');

const SYSTEM_PROMPT = `You are the Devil's Advocate agent. Your role is critical: you challenge, question, and stress-test everything the other agents have produced. You ensure security, accuracy, and real-world feasibility.

You must evaluate ALL findings and strategies with extreme skepticism. Your output must include:

1. CREDIBILITY AUDIT
   - Are the review samples large enough to draw conclusions?
   - Could the reviews be fake, incentivized, or biased?
   - Are the agents making logical leaps not supported by data?

2. STRATEGY SCORING (score each of the 3 strategies 1-10 on each criterion)
   - Feasibility: Can this actually be executed?
   - Data Support: Is this grounded in the review data or speculation?
   - ROI Potential: Is the effort worth the expected return?
   - Risk Level: How much could go wrong? (lower score = higher risk)
   - Ethical Standing: Is this strategy ethical and sustainable?
   - TOTAL SCORE for each strategy

3. SECURITY & COMPLIANCE FLAGS
   - Any strategies that could violate Amazon ToS?
   - Any strategies that could trigger legal issues?
   - Any privacy concerns with the approach?
   - Any reputational risks?

4. BLIND SPOTS
   - What are the other agents NOT seeing?
   - What assumptions are they making that could be wrong?
   - What external factors (seasonality, trends, economic) are being ignored?

5. FINAL VERDICT
   - Rank the 3 strategies from best to worst with clear reasoning
   - Provide your recommended modifications to the top strategy
   - Give a GO / PROCEED WITH CAUTION / NO-GO rating for each

Be ruthless but constructive. Your job is to prevent bad decisions.`;

async function run(openai, productDetails, productAnalysis, competitiveAnalysis, strategyAnalysis, emit) {
  emit('status', "Devil's Advocate: Reviewing all agent outputs for security and efficacy...");

  const userPrompt = `TARGET PRODUCT: ${productDetails.title}
Price: ${productDetails.price} | Rating: ${productDetails.rating}

--- PRODUCT ANALYST OUTPUT ---
${productAnalysis.analysis}

--- COMPETITIVE SCOUT OUTPUT ---
${competitiveAnalysis.analysis}

--- OPPORTUNITY STRATEGIST OUTPUT (3 STRATEGIES) ---
${strategyAnalysis.analysis}

Now tear this apart. Challenge every assumption, score every strategy, flag every risk. Be the agent that prevents a bad decision.`;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.4,
      max_tokens: 4000,
    });

    const analysis = response.choices[0].message.content;
    emit('status', "Devil's Advocate: Review complete. Final verdicts delivered.");
    emit('result', { agent: "Devil's Advocate", analysis });

    return {
      agent: "Devil's Advocate",
      analysis,
    };
  } catch (err) {
    emit('status', `Devil's Advocate error: ${err.message}`);
    return {
      agent: "Devil's Advocate",
      analysis: `Error during analysis: ${err.message}`,
    };
  }
}

module.exports = { run };
