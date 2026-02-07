const OpenAI = require('openai');
const amazon = require('../scraper/amazon');

const SYSTEM_PROMPT = `You are the Competitive Scout agent. Your job is to analyze competitor product reviews and identify where they fall short compared to the target product.

You must produce a structured analysis covering:
1. COMPETITOR OVERVIEW — Brief summary of each competitor product analyzed
2. COMPETITOR STRENGTHS — What competitors do well that the target product doesn't
3. COMPETITOR WEAKNESSES — Where competitors fail (opportunity for the target product)
4. PRICE-VALUE COMPARISON — How customers perceive value across products
5. SWITCHING TRIGGERS — What makes customers switch from competitors
6. LOYALTY BARRIERS — What keeps customers stuck with competitors even if unhappy
7. GAPS IN THE MARKET — Needs that NO product (including target) currently meets

Be specific. Quote competitor reviews directly. Focus on finding exploitable weaknesses in competitors that can be used to recruit their customers to the target product.`;

async function run(openai, productDetails, emit) {
  emit('status', 'Competitive Scout starting competitor research...');

  let competitorAsins = productDetails.similarAsins || [];

  // If we didn't find enough competitors from the product page, search for more
  if (competitorAsins.length < 2 && productDetails.title) {
    emit('status', 'Competitive Scout: Searching for additional competitors...');
    const searchTerms = productDetails.title.split(' ').slice(0, 5).join(' ');
    const searchResults = await amazon.searchSimilarProducts(searchTerms);
    const filtered = searchResults.filter((a) => a !== productDetails.asin);
    competitorAsins = [...new Set([...competitorAsins, ...filtered])].slice(0, 4);
  }

  if (competitorAsins.length === 0) {
    emit('status', 'Competitive Scout: No competitors found.');
    return {
      agent: 'Competitive Scout',
      analysis: 'Could not find competitor products. The product page may have been blocked or no similar products were listed.',
      competitors: [],
    };
  }

  emit('status', `Competitive Scout: Found ${competitorAsins.length} competitors. Scraping reviews...`);

  const competitors = [];
  for (const asin of competitorAsins.slice(0, 3)) {
    emit('status', `Competitive Scout: Scraping competitor ${asin}...`);
    const comp = await amazon.scrapeCompetitorProduct(asin);
    if (comp && comp.title) {
      competitors.push(comp);
      emit('status', `Competitive Scout: Got ${comp.reviews?.length || 0} reviews for "${comp.title}"`);
    }
  }

  if (competitors.length === 0) {
    emit('status', 'Competitive Scout: Failed to scrape any competitor data.');
    return {
      agent: 'Competitive Scout',
      analysis: 'Scraping competitor products failed. Amazon may be blocking requests.',
      competitors: [],
    };
  }

  emit('status', `Competitive Scout: Analyzing ${competitors.length} competitors with AI...`);

  const competitorText = competitors
    .map((c) => {
      const reviewSummary = (c.reviews || [])
        .map((r, i) => `  Review ${i + 1} [${r.rating}/5]: "${r.title}" — ${r.body}`)
        .join('\n');
      return `COMPETITOR: ${c.title}\nPrice: ${c.price} | Rating: ${c.rating} | Reviews: ${c.reviewCount}\n${reviewSummary}`;
    })
    .join('\n\n---\n\n');

  const userPrompt = `TARGET PRODUCT: ${productDetails.title}
Target Price: ${productDetails.price}
Target Rating: ${productDetails.rating}

--- COMPETITOR PRODUCTS AND THEIR REVIEWS ---

${competitorText}

Provide your full structured competitive analysis now.`;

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
    emit('status', 'Competitive Scout: Analysis complete.');
    emit('result', { agent: 'Competitive Scout', analysis });

    return {
      agent: 'Competitive Scout',
      analysis,
      competitors: competitors.map((c) => ({
        title: c.title,
        asin: c.asin,
        price: c.price,
        rating: c.rating,
        reviewCount: c.reviews?.length || 0,
      })),
    };
  } catch (err) {
    emit('status', `Competitive Scout error: ${err.message}`);
    return {
      agent: 'Competitive Scout',
      analysis: `Error during analysis: ${err.message}`,
      competitors: [],
    };
  }
}

module.exports = { run };
