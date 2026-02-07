require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const OpenAI = require('openai');

const amazon = require('./scraper/amazon');
const productAnalyst = require('./agents/productAnalyst');
const competitiveScout = require('./agents/competitiveScout');
const opportunityStrategist = require('./agents/opportunityStrategist');
const devilsAdvocate = require('./agents/devilsAdvocate');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

// SSE connections store
const clients = new Map();

function sendSSE(clientId, event, data) {
  const client = clients.get(clientId);
  if (client) {
    client.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}

// SSE endpoint — client connects here for live updates
app.get('/api/stream/:clientId', (req, res) => {
  const { clientId } = req.params;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  res.write(`event: connected\ndata: ${JSON.stringify({ message: 'Connected to stream' })}\n\n`);
  clients.set(clientId, res);

  req.on('close', () => {
    clients.delete(clientId);
  });
});

// Main analysis endpoint
app.post('/api/analyze', async (req, res) => {
  const { url, clientId } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'Amazon product URL is required' });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: 'OPENAI_API_KEY is not configured. Add it to your .env file.' });
  }

  const asin = amazon.extractAsin(url);
  if (!asin) {
    return res.status(400).json({ error: 'Could not extract product ASIN from URL. Please provide a valid Amazon product link.' });
  }

  // Acknowledge the request immediately
  res.json({ status: 'started', asin });

  // Create emit function for this client
  const emit = (event, data) => sendSSE(clientId, event, data);

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  try {
    // Phase 1: Scrape the target product
    emit('phase', { phase: 1, title: 'Scraping & Initial Analysis' });
    emit('status', `Scraping product ${asin}...`);

    const productDetails = await amazon.scrapeProductDetails(asin);
    emit('product', productDetails);
    emit('status', `Product found: "${productDetails.title}"`);

    // Scrape reviews
    emit('status', 'Scraping customer reviews (this may take a moment)...');
    const reviews = await amazon.scrapeReviews(asin, 3);
    emit('status', `Scraped ${reviews.length} reviews.`);

    // Phase 2: Run Product Analyst and Competitive Scout in parallel
    emit('phase', { phase: 2, title: 'Agent Analysis (Parallel)' });

    const [productResult, competitiveResult] = await Promise.all([
      productAnalyst.run(openai, productDetails, reviews, emit),
      competitiveScout.run(openai, productDetails, emit),
    ]);

    // Phase 3: Opportunity Strategist synthesizes findings
    emit('phase', { phase: 3, title: 'Strategy Synthesis' });
    const strategyResult = await opportunityStrategist.run(
      openai,
      productDetails,
      productResult,
      competitiveResult,
      emit,
    );

    // Phase 4: Devil's Advocate challenges everything
    emit('phase', { phase: 4, title: "Devil's Advocate Review" });
    const advocateResult = await devilsAdvocate.run(
      openai,
      productDetails,
      productResult,
      competitiveResult,
      strategyResult,
      emit,
    );

    // Done
    emit('complete', {
      product: productDetails,
      agents: {
        productAnalyst: productResult,
        competitiveScout: competitiveResult,
        opportunityStrategist: strategyResult,
        devilsAdvocate: advocateResult,
      },
    });
  } catch (err) {
    console.error('Analysis pipeline error:', err);
    emit('error', { message: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n  Amazon Review Intel Platform`);
  console.log(`  Running at http://localhost:${PORT}`);
  console.log(`  OpenAI API Key: ${process.env.OPENAI_API_KEY ? 'configured' : 'MISSING — add to .env'}\n`);
});
