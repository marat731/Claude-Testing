const axios = require('axios');
const cheerio = require('cheerio');

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
];

function randomUA() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractAsin(url) {
  const patterns = [
    /\/dp\/([A-Z0-9]{10})/i,
    /\/gp\/product\/([A-Z0-9]{10})/i,
    /\/product-reviews\/([A-Z0-9]{10})/i,
    /\/ASIN\/([A-Z0-9]{10})/i,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function buildHeaders() {
  return {
    'User-Agent': randomUA(),
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Connection': 'keep-alive',
    'Upgrade-Insecure-Requests': '1',
    'Cache-Control': 'max-age=0',
  };
}

async function fetchPage(url, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await axios.get(url, {
        headers: buildHeaders(),
        timeout: 15000,
        maxRedirects: 5,
      });
      return response.data;
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(2000 * attempt);
    }
  }
}

async function scrapeProductDetails(asin) {
  const url = `https://www.amazon.com/dp/${asin}`;
  const html = await fetchPage(url);
  const $ = cheerio.load(html);

  const title = $('#productTitle').text().trim() || $('h1 span').first().text().trim();
  const priceWhole = $('span.a-price-whole').first().text().trim();
  const priceFraction = $('span.a-price-fraction').first().text().trim();
  const price = priceWhole ? `$${priceWhole}${priceFraction}` : 'N/A';
  const rating = $('span[data-hook="rating-out-of-text"]').text().trim()
    || $('i.a-icon-star-small span.a-icon-alt').first().text().trim()
    || $('span.a-icon-alt').first().text().trim();
  const reviewCount = $('span[data-hook="total-review-count"]').text().trim()
    || $('#acrCustomerReviewText').text().trim();
  const image = $('#landingImage').attr('src') || $('#imgBlkFront').attr('src') || '';
  const category = $('#wayfinding-breadcrumbs_feature_div a').last().text().trim()
    || $('a.a-link-normal.a-color-tertiary').first().text().trim();
  const description = $('#feature-bullets ul').text().trim()
    || $('#productDescription p').text().trim();

  // Extract similar/competitor ASINs from carousels
  const similarAsins = new Set();
  $('div[data-asin]').each((_, el) => {
    const dataAsin = $(el).attr('data-asin');
    if (dataAsin && dataAsin !== asin && /^[A-Z0-9]{10}$/i.test(dataAsin)) {
      similarAsins.add(dataAsin);
    }
  });

  return {
    asin,
    title: title || 'Unknown Product',
    price,
    rating: rating || 'N/A',
    reviewCount: reviewCount || 'N/A',
    image,
    category: category || 'N/A',
    description: description.substring(0, 500),
    similarAsins: [...similarAsins].slice(0, 5),
    url,
  };
}

async function scrapeReviews(asin, maxPages = 3) {
  const reviews = [];

  for (let page = 1; page <= maxPages; page++) {
    try {
      const url = `https://www.amazon.com/product-reviews/${asin}/?pageNumber=${page}&sortBy=recent`;
      const html = await fetchPage(url);
      const $ = cheerio.load(html);

      const reviewElements = $('div[data-hook="review"]');

      if (reviewElements.length === 0) break;

      reviewElements.each((_, el) => {
        const $el = $(el);
        const starText = $el.find('i[data-hook="review-star-rating"] span.a-icon-alt').text();
        const starMatch = starText.match(/([\d.]+)/);
        reviews.push({
          title: $el.find('a[data-hook="review-title"] span').last().text().trim()
            || $el.find('[data-hook="review-title"]').text().trim(),
          rating: starMatch ? parseFloat(starMatch[1]) : null,
          date: $el.find('span[data-hook="review-date"]').text().trim(),
          body: $el.find('span[data-hook="review-body"] span').text().trim(),
          verified: $el.find('span[data-hook="avp-badge"]').length > 0,
          helpful: $el.find('span[data-hook="helpful-vote-statement"]').text().trim(),
        });
      });

      if (page < maxPages) await sleep(1500 + Math.random() * 1500);
    } catch (err) {
      console.error(`Failed to scrape reviews page ${page} for ${asin}:`, err.message);
      break;
    }
  }

  return reviews;
}

async function scrapeCompetitorProduct(asin) {
  try {
    const details = await scrapeProductDetails(asin);
    await sleep(1000 + Math.random() * 1000);
    const reviews = await scrapeReviews(asin, 2);
    return { ...details, reviews };
  } catch (err) {
    console.error(`Failed to scrape competitor ${asin}:`, err.message);
    return null;
  }
}

async function searchSimilarProducts(query, maxResults = 5) {
  try {
    const searchQuery = encodeURIComponent(query);
    const url = `https://www.amazon.com/s?k=${searchQuery}`;
    const html = await fetchPage(url);
    const $ = cheerio.load(html);

    const asins = [];
    $('div[data-asin]').each((_, el) => {
      const dataAsin = $(el).attr('data-asin');
      if (dataAsin && /^[A-Z0-9]{10}$/i.test(dataAsin)) {
        asins.push(dataAsin);
      }
    });

    return [...new Set(asins)].slice(0, maxResults);
  } catch (err) {
    console.error('Failed to search similar products:', err.message);
    return [];
  }
}

module.exports = {
  extractAsin,
  scrapeProductDetails,
  scrapeReviews,
  scrapeCompetitorProduct,
  searchSimilarProducts,
};
