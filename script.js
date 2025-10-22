const CMC_API_KEY = "b52f224dd810407cbdf8f45d8a28bc04";
const CMC_BASE_URL =
  "https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest";
const CMC_PROXY_ORIGIN = "https://corsproxy.io/?";
const CMC_REQUEST_URL = `${CMC_BASE_URL}?symbol=BTC,ETH,SOL&convert=USD`;
const STORAGE_KEY = "tickerCache";
const NEON_COLORS = ["#ff4dff", "#7c4dff", "#37e9ff"];

const formatter = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatChange(change) {
  return `${change > 0 ? "+" : ""}${change.toFixed(2)}%`;
}

function saveCache(coins) {
  try {
    const payload = {
      coins,
      storedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn("Unable to cache ticker data:", err);
  }
}

function loadCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.coins ? parsed : null;
  } catch (err) {
    console.warn("Unable to read cached ticker data:", err);
    return null;
  }
}

function renderCoins(coins) {
  Object.entries(coins).forEach(([key, { price, change }]) => {
    const priceEl = document.getElementById(`${key}Price`);
    const trendEl = document.getElementById(`${key}Trend`);
    const changeEl = document.getElementById(`${key}Change`);

    if (!priceEl || !trendEl || !changeEl) return;

    priceEl.textContent = formatter.format(price);
    changeEl.textContent = `(${formatChange(change)})`;

    if (change > 0) {
      trendEl.textContent = "↑";
      trendEl.className = "trend-up";
      changeEl.style.color = "#37e9ff";
    } else if (change < 0) {
      trendEl.textContent = "↓";
      trendEl.className = "trend-down";
      changeEl.style.color = "#ff4b8f";
    } else {
      trendEl.textContent = "";
      trendEl.className = "";
      changeEl.style.color = "#f5e9ff";
    }
  });
}

async function fetchPrices() {
  try {
    let normalized = null;

    try {
      const url = `${CMC_PROXY_ORIGIN}${encodeURIComponent(CMC_REQUEST_URL)}`;
      const res = await fetch(url, {
        cache: "no-store",
        headers: {
          "X-CMC_PRO_API_KEY": CMC_API_KEY,
        },
      });
      if (!res.ok) throw new Error(`Price API error: ${res.status}`);
      const text = await res.text();
      const raw = JSON.parse(text);

      if (raw.error) throw new Error(raw.error);

      normalized = normalizeResponse(raw);
      if (normalized) {
        saveCache(normalized);
      }
    } catch (err) {
      console.warn("CoinMarketCap source unavailable:", err);
    }

    if (!normalized) throw new Error("No price source succeeded.");

    renderCoins(normalized);
  } catch (err) {
    console.error("Price fetch failed:", err);
    const cache = loadCache();
    if (cache?.coins) {
      renderCoins(cache.coins);
    } else {
      ["btc", "eth", "sol"].forEach((key) => {
        const priceEl = document.getElementById(`${key}Price`);
        if (priceEl && priceEl.textContent === "...") {
          priceEl.textContent = "$0.00";
        }
      });
    }
  }
}

document.querySelectorAll(".coin").forEach((coin) => {
  coin.addEventListener("click", () => {
    const link = coin.dataset.link;
    if (link) window.open(link, "_blank", "noopener,noreferrer");
  });
});

const cached = loadCache();
if (cached?.coins) {
  renderCoins(cached.coins);
}

setupNeonBackground();
fetchPrices();

function normalizeResponse(data) {
  if (!data) return null;

  if (data.btc && data.eth && data.sol) {
    return data;
  }
  if (data.data && data.data.BTC && data.data.BTC.quote) {
    return {
      btc: {
        price: data.data.BTC.quote.USD.price,
        change: data.data.BTC.quote.USD.percent_change_24h,
      },
      eth: {
        price: data.data.ETH.quote.USD.price,
        change: data.data.ETH.quote.USD.percent_change_24h,
      },
      sol: {
        price: data.data.SOL.quote.USD.price,
        change: data.data.SOL.quote.USD.percent_change_24h,
      },
    };
  }

  const list = data.data?.cryptoCurrencyList || data.data;
  if (Array.isArray(list)) {
    const result = {};
    list.forEach((item) => {
      const symbol = item.symbol?.toLowerCase();
      if (!symbol) return;

      const quote =
        item.quote?.USD ||
        item?.quotes?.[0] ||
        (item.quote
          ? item.quote[Object.keys(item.quote)[0]]
          : undefined);

      if (!quote) return;

      const price =
        quote.close ??
        quote.price ??
        quote.lastPrice ??
        quote.cmcPrice ??
        quote.close ??
        quote.averagePrice;

      let change =
        quote.percentChange24h ??
        quote.percent_change_24h ??
        quote.percent_change ??
        quote.change24h ??
        quote.change;

      if (
        !Number.isFinite(change) &&
        Number.isFinite(quote.open) &&
        Number.isFinite(price) &&
        quote.open !== 0
      ) {
        change = ((price - quote.open) / quote.open) * 100;
      }

      if (typeof price === "number" && typeof change === "number") {
        result[symbol] = { price, change };
      }
    });

    if (Object.keys(result).length) {
      return result;
    }
  }

  if (data.data && typeof data.data === "object") {
    const result = {};

    Object.entries(data.data).forEach(([symbol, entries]) => {
      if (!Array.isArray(entries) || entries.length === 0) return;
      const latest = entries[0];
      const quote = latest.quote?.USD;
      if (!quote) return;

      const close = Number(
        quote.close ??
          quote.price ??
          quote.lastPrice ??
          quote.cmcPrice ??
          quote.averagePrice
      );
      const open = Number(quote.open);
      let change = Number(
        quote.percentChange24h ??
          quote.percent_change_24h ??
          quote.percent_change ??
          quote.change24h ??
          quote.change
      );

      if (
        !Number.isFinite(change) &&
        Number.isFinite(close) &&
        Number.isFinite(open) &&
        open !== 0
      ) {
        change = ((close - open) / open) * 100;
      }

      if (Number.isFinite(close)) {
        result[symbol.toLowerCase()] = {
          price: close,
          change: Number.isFinite(change) ? change : 0,
        };
      }
    });

    if (Object.keys(result).length) {
      return result;
    }
  }

  return null;
}

function setupNeonBackground() {
  const canvas = document.getElementById("bgChart");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;

  let width = 0;
  let height = 0;
  let lines = [];
  let gridOffset = 0;
  let lastTime = performance.now();
  let pointCount = 0;
  let step = 0;

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    configureLines();
  }

  function configureLines() {
    pointCount = Math.max(Math.floor(width / 16), 120);
    step = width / (pointCount - 1);

    if (!lines.length) {
      lines = NEON_COLORS.map((color, index) =>
        createLine(color, 0.32 + index * 0.22)
      );
    }

    lines.forEach((line) => {
      line.baseY = height * line.baseFactor;
      line.amplitude = height * line.amplitudeFactor;
    });
  }

  function createLine(color, baseFactor) {
    return {
      color,
      baseFactor,
      baseY: height * baseFactor,
      amplitudeFactor: 0.045 + Math.random() * 0.025,
      amplitude: height * (0.045 + Math.random() * 0.025),
      phase: Math.random() * Math.PI * 2,
      basePhase: Math.random() * Math.PI * 2,
      speed: 0.0007 + Math.random() * 0.0005,
      baseSpeed: 0.00012 + Math.random() * 0.00005,
      freq1: 0.4 + Math.random() * 0.4,
      freq2: 1.0 + Math.random() * 0.6,
      weight2: 0.4 + Math.random() * 0.25,
    };
  }

  function noise(line, progress) {
    const angle = line.phase + progress * line.freq1 * Math.PI * 2;
    const angle2 = line.phase * 0.6 + progress * line.freq2 * Math.PI * 2;
    const angle3 = line.phase * 0.3 - progress * (line.freq2 + 0.4) * Math.PI * 2;

    return (
      Math.sin(angle) * 0.65 +
      Math.sin(angle2) * line.weight2 +
      Math.sin(angle3) * 0.22
    );
  }

  function updateLines(delta) {
    lines.forEach((line) => {
      line.phase += line.speed * delta;
      line.basePhase += line.baseSpeed * delta;

      const targetBase =
        height * line.baseFactor +
        Math.sin(line.basePhase) * height * 0.02;
      line.baseY += (targetBase - line.baseY) * 0.08;
    });
  }

  function drawGrid(delta) {
    const spacing = Math.max(width / 16, 80);
    gridOffset = (gridOffset + delta * 0.03) % spacing;

    ctx.save();
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "rgba(255, 77, 255, 0.05)");
    gradient.addColorStop(1, "rgba(55, 233, 255, 0.05)");

    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1;

    for (let x = -gridOffset; x < width; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    for (let y = 0; y < height; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawLines() {
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    lines.forEach((line) => {
      const startX = 0;

      ctx.save();
      ctx.lineWidth = 1.6;
      ctx.shadowBlur = 12;
      ctx.shadowColor = line.color;
      ctx.strokeStyle = line.color;
      ctx.beginPath();

      for (let i = 0; i < pointCount; i++) {
        const progress = i / (pointCount - 1);
        const x = startX + i * step;
        const y = line.baseY + line.amplitude * noise(line, progress);
        ctx[i === 0 ? "moveTo" : "lineTo"](x, y);
      }

      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, `${line.color}2a`);
      gradient.addColorStop(1, `${line.color}00`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(startX, height);
      for (let i = 0; i < pointCount; i++) {
        const progress = i / (pointCount - 1);
        const x = startX + i * step;
        const y = line.baseY + line.amplitude * noise(line, progress);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(startX + (pointCount - 1) * step, height);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  }

  function tick() {
    requestAnimationFrame(tick);

    const now = performance.now();
    const delta = Math.min(now - lastTime, 60);
    lastTime = now;

    ctx.fillStyle = "rgba(11, 15, 14, 0.22)";
    ctx.fillRect(0, 0, width, height);

    updateLines(delta);
    drawGrid(delta);
    drawLines();
  }

  resize();
  window.addEventListener("resize", resize);
  tick();
}
