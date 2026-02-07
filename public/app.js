let eventSource = null;
let agentResults = {};

function generateClientId() {
  return 'client_' + Math.random().toString(36).substring(2, 15);
}

function show(id) {
  document.getElementById(id).classList.remove('hidden');
}

function hide(id) {
  document.getElementById(id).classList.add('hidden');
}

function addLog(message, isError) {
  const log = document.getElementById('statusLog');
  const entry = document.createElement('div');
  entry.className = 'log-entry' + (isError ? ' error' : '');
  entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
  log.appendChild(entry);
  log.scrollTop = log.scrollHeight;
}

function setPhase(phaseNum) {
  // Mark previous phases as done
  for (let i = 1; i < phaseNum; i++) {
    const el = document.getElementById(`phase-${i}`);
    if (el) {
      el.classList.remove('active');
      el.classList.add('done');
    }
    // Mark lines as done
    const lines = document.querySelectorAll('.phase-line');
    if (lines[i - 1]) lines[i - 1].classList.add('done');
  }
  // Set current phase as active
  const current = document.getElementById(`phase-${phaseNum}`);
  if (current) {
    current.classList.add('active');
  }
}

function showProduct(product) {
  const card = document.getElementById('productCard');
  document.getElementById('productTitle').textContent = product.title;
  document.getElementById('productPrice').textContent = product.price;
  document.getElementById('productRating').textContent = product.rating;
  document.getElementById('productReviews').textContent = product.reviewCount;

  const img = document.getElementById('productImage');
  if (product.image) {
    img.src = product.image;
    img.style.display = 'block';
  } else {
    img.style.display = 'none';
  }

  show('productCard');
}

function switchTab(tabEl) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  tabEl.classList.add('active');

  const agent = tabEl.dataset.agent;
  const output = document.getElementById('agentOutput');

  if (agentResults[agent]) {
    output.textContent = agentResults[agent];
  } else {
    output.textContent = 'Agent has not reported yet...';
  }
}

function resetUI() {
  hide('productCard');
  hide('results');
  hide('errorDisplay');
  document.getElementById('statusLog').innerHTML = '';
  document.querySelectorAll('.phase').forEach((p) => {
    p.classList.remove('active', 'done');
  });
  document.querySelectorAll('.phase-line').forEach((l) => {
    l.classList.remove('done');
  });
  agentResults = {};
}

async function startAnalysis() {
  const url = document.getElementById('urlInput').value.trim();
  if (!url) return;

  const btn = document.getElementById('analyzeBtn');
  btn.disabled = true;
  btn.classList.add('loading');

  resetUI();
  show('pipeline');

  const clientId = generateClientId();

  // Close any existing SSE connection
  if (eventSource) {
    eventSource.close();
  }

  // Connect SSE
  eventSource = new EventSource(`/api/stream/${clientId}`);

  eventSource.addEventListener('connected', () => {
    addLog('Connected to server. Starting analysis...');
  });

  eventSource.addEventListener('status', (e) => {
    const data = JSON.parse(e.data);
    addLog(data);
  });

  eventSource.addEventListener('phase', (e) => {
    const data = JSON.parse(e.data);
    setPhase(data.phase);
    addLog(`--- Phase ${data.phase}: ${data.title} ---`);
  });

  eventSource.addEventListener('product', (e) => {
    const data = JSON.parse(e.data);
    showProduct(data);
  });

  eventSource.addEventListener('result', (e) => {
    const data = JSON.parse(e.data);
    const agentKey = agentKeyFromName(data.agent);
    agentResults[agentKey] = data.analysis;

    // Show results panel when first result arrives
    show('results');

    // If the currently active tab matches, update the output
    const activeTab = document.querySelector('.tab.active');
    if (activeTab && activeTab.dataset.agent === agentKey) {
      document.getElementById('agentOutput').textContent = data.analysis;
    }
  });

  eventSource.addEventListener('complete', (e) => {
    const data = JSON.parse(e.data);
    addLog('All agents finished. Analysis complete!');

    // Mark all phases done
    for (let i = 1; i <= 4; i++) {
      const el = document.getElementById(`phase-${i}`);
      if (el) {
        el.classList.remove('active');
        el.classList.add('done');
      }
    }
    document.querySelectorAll('.phase-line').forEach((l) => l.classList.add('done'));

    btn.disabled = false;
    btn.classList.remove('loading');
    eventSource.close();
  });

  eventSource.addEventListener('error', (e) => {
    try {
      const data = JSON.parse(e.data);
      addLog(`Error: ${data.message}`, true);
      document.getElementById('errorDisplay').textContent = data.message;
      show('errorDisplay');
    } catch {
      addLog('Connection error. The analysis may have failed.', true);
    }
    btn.disabled = false;
    btn.classList.remove('loading');
  });

  // Fire the analysis request
  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, clientId }),
    });

    const result = await response.json();

    if (!response.ok) {
      addLog(`Error: ${result.error}`, true);
      document.getElementById('errorDisplay').textContent = result.error;
      show('errorDisplay');
      btn.disabled = false;
      btn.classList.remove('loading');
      eventSource.close();
    } else {
      addLog(`Product ASIN: ${result.asin}`);
    }
  } catch (err) {
    addLog(`Network error: ${err.message}`, true);
    btn.disabled = false;
    btn.classList.remove('loading');
  }
}

function agentKeyFromName(name) {
  const map = {
    'Product Analyst': 'productAnalyst',
    'Competitive Scout': 'competitiveScout',
    'Opportunity Strategist': 'opportunityStrategist',
    "Devil's Advocate": 'devilsAdvocate',
  };
  return map[name] || name;
}

// Allow Enter key to trigger analysis
document.getElementById('urlInput').addEventListener('keypress', (e) => {
  if (e.key === 'Enter') startAnalysis();
});
