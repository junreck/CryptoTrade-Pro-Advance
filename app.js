// ============================================
// CryptoTrade PRO — App Logic (LIVE DATA)
// ============================================

// === GLOBAL STATE ===
let activePair = 'BTCUSDT';
let activeInterval = '4h';
let livePrice = 0;
let cachedCandles = [];
let chartOffsetX = 0;
let chartZoom = 1.0;
let viewportResetNeeded = true;
let isDraggingChart = false;
let dragStartX = 0;
let AUTO_TRADE_ENABLED = false;
let BOT_CONFIG = {
    investment: 1000,
    perTrade: 1,
    tpPercent: 20,
    slPercent: 5,
    activePairs: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'LINKUSDT'],
    useSimulator: true,
    marketMode: 'spot',
    leverage: 10,
    noStopLoss: false
};
let SESSION_PNL = 0; // Cumulative profit/loss in USDT since bot started/reset
const smcEngine = new SMCEngine();

// === NOTIFICATION CENTER ENGINE ===
let NOTIFICATIONS = [];

function saveNotifications() {
    localStorage.setItem('tradingNotifications', JSON.stringify(NOTIFICATIONS));
}

function loadNotifications() {
    const saved = localStorage.getItem('tradingNotifications');
    if (saved) {
        NOTIFICATIONS = JSON.parse(saved);
    } else {
        // Seed initial premium trading notifications to showcase premium UI
        NOTIFICATIONS = [
            {
                id: 'seed-1',
                title: '🟢 BTC/USDT SMC Breakout',
                description: 'Market structure shift (BOS) detected on 15m chart. Order block validated at $62,450.',
                type: 'success',
                time: Date.now() - 3600000 * 2.5,
                unread: true
            },
            {
                id: 'seed-2',
                title: '⚠️ Volume Surge Alert',
                description: 'ETH/USDT volume exceeded 300% of the 24h moving average during the liquidity sweep.',
                type: 'warning',
                time: Date.now() - 3600000 * 0.8,
                unread: true
            },
            {
                id: 'seed-3',
                title: '🎯 Sim Position Opened',
                description: 'Autopilot long order filled for 0.05 BTC at $61,980. TP1: $63,100, SL: $61,200.',
                type: 'info',
                time: Date.now() - 60000 * 12,
                unread: true
            }
        ];
        saveNotifications();
    }
    updateNotificationsUI();
}

function addNotification(title, description, type = 'info') {
    NOTIFICATIONS.unshift({
        id: 'notif-' + Date.now() + '-' + Math.round(Math.random() * 1000),
        title,
        description,
        type,
        time: Date.now(),
        unread: true
    });
    if (NOTIFICATIONS.length > 30) NOTIFICATIONS.pop(); // Keep top 30
    saveNotifications();
    updateNotificationsUI();
    showToast(title, type === 'danger' ? 'error' : type);
}

function updateNotificationsUI() {
    const badge = document.getElementById('notif-badge');
    const list = document.getElementById('notifications-list');
    
    if (!badge || !list) return;
    
    const unreadCount = NOTIFICATIONS.filter(n => n.unread).length;
    if (unreadCount > 0) {
        badge.textContent = unreadCount;
        badge.style.display = 'flex';
    } else {
        badge.textContent = '0';
        badge.style.display = 'none';
    }
    
    list.innerHTML = '';
    
    if (NOTIFICATIONS.length === 0) {
        list.innerHTML = `
            <div class="notif-empty">
                <span class="notif-empty-icon">🔔</span>
                <span class="notif-empty-text">No notifications yet</span>
            </div>
        `;
        return;
    }
    
    NOTIFICATIONS.forEach(notif => {
        const item = document.createElement('div');
        item.className = `notif-item ${notif.unread ? 'unread' : ''}`;
        
        const relativeTime = getRelativeTime(notif.time);
        
        item.innerHTML = `
            <div class="notif-badge-dot ${notif.type || 'info'}"></div>
            <div class="notif-content">
                <div class="notif-title">${notif.title}</div>
                <div class="notif-desc">${notif.description}</div>
                <span class="notif-time">${relativeTime}</span>
            </div>
        `;
        
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (notif.unread) {
                notif.unread = false;
                saveNotifications();
                updateNotificationsUI();
            }
        });
        
        list.appendChild(item);
    });
}

function getRelativeTime(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const mins = Math.round(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    
    const days = Math.round(hours / 24);
    return `${days}d ago`;
}

function syncBotConfig(save = false) {
    if (save) {
        BOT_CONFIG.investment = parseFloat(document.getElementById('bot-setting-investment').value) || 1000;
        BOT_CONFIG.perTrade = parseFloat(document.getElementById('bot-setting-per-trade').value) || 1;
        BOT_CONFIG.tpPercent = parseFloat(document.getElementById('bot-setting-tp').value) || 20;
        BOT_CONFIG.slPercent = parseFloat(document.getElementById('bot-setting-sl').value) || 5;
        
        // Collect checked pairs
        const checkedPairs = [];
        document.querySelectorAll('.bot-pair-cb:checked').forEach(cb => {
            checkedPairs.push(cb.value);
        });
        BOT_CONFIG.activePairs = checkedPairs;
        BOT_CONFIG.useSimulator = document.getElementById('bot-setting-simulator').checked;
        BOT_CONFIG.marketMode = document.getElementById('market-mode-select').value;
        BOT_CONFIG.leverage = parseInt(document.getElementById('bot-setting-leverage').value) || 10;
        BOT_CONFIG.noStopLoss = document.getElementById('bot-setting-no-sl').checked;
        
        localStorage.setItem('botConfig', JSON.stringify(BOT_CONFIG));
    } else {
        const saved = localStorage.getItem('botConfig');
        if (saved) {
            const parsed = JSON.parse(saved);
            BOT_CONFIG = { ...BOT_CONFIG, ...parsed }; // Merge to avoid missing keys
        }
    }
}

// === MOCK DATA ===
const TRADE_SETUPS = [
    {
        pair: "BTC/USDT", icon: "₿", iconBg: "linear-gradient(135deg,#f7931a,#ff6b00)",
        signal: "long", winRate: 87,
        entry: 67842.50, target1: 72500, target2: 78000, target3: 85000, stopLoss: 64200,
        riskReward: "1:3.2", timeframe: "4H", pattern: "Bull Flag", confluence: "RSI Divergence + EMA Cross",
        targets: [
            { label: "TP1", price: 72500, gain: 6.9 },
            { label: "TP2", price: 78000, gain: 15.0 },
            { label: "TP3", price: 85000, gain: 25.3 },
        ]
    },
    {
        pair: "ETH/USDT", icon: "Ξ", iconBg: "linear-gradient(135deg,#627eea,#3b5998)",
        signal: "long", winRate: 82,
        entry: 3456.78, target1: 4200, target2: 4800, target3: 5500, stopLoss: 3100,
        riskReward: "1:4.1", timeframe: "1D", pattern: "Ascending Triangle", confluence: "Volume Breakout + MACD Cross",
        targets: [
            { label: "TP1", price: 4200, gain: 21.5 },
            { label: "TP2", price: 4800, gain: 38.8 },
            { label: "TP3", price: 5500, gain: 59.1 },
        ]
    },
    {
        pair: "SOL/USDT", icon: "◎", iconBg: "linear-gradient(135deg,#9945ff,#14f195)",
        signal: "long", winRate: 78,
        entry: 178.42, target1: 220, target2: 280, target3: 340, stopLoss: 155,
        riskReward: "1:3.8", timeframe: "4H", pattern: "Cup & Handle", confluence: "Bollinger Squeeze + OBV Rising",
        targets: [
            { label: "TP1", price: 220, gain: 23.3 },
            { label: "TP2", price: 280, gain: 56.9 },
            { label: "TP3", price: 340, gain: 90.6 },
        ]
    },
    {
        pair: "LINK/USDT", icon: "⬡", iconBg: "linear-gradient(135deg,#2a5ada,#1a3a8a)",
        signal: "long", winRate: 75,
        entry: 18.45, target1: 24, target2: 30, target3: 38, stopLoss: 15.50,
        riskReward: "1:3.5", timeframe: "1D", pattern: "Double Bottom", confluence: "Stoch RSI Oversold + Support Hold",
        targets: [
            { label: "TP1", price: 24, gain: 30.1 },
            { label: "TP2", price: 30, gain: 62.6 },
            { label: "TP3", price: 38, gain: 105.9 },
        ]
    }
];

let HOLDINGS = [
    { name: "Bitcoin", symbol: "BTC", icon: "₿", iconBg: "#f7931a", amount: "0.4520", value: 0, pnl: 0 },
    { name: "Ethereum", symbol: "ETH", icon: "Ξ", iconBg: "#627eea", amount: "12.5000", value: 0, pnl: 0 },
    { name: "Solana", symbol: "SOL", icon: "◎", iconBg: "#9945ff", amount: "145.20", value: 0, pnl: 0 },
    { name: "USDT", symbol: "USDT", icon: "$", iconBg: "#26a17b", amount: "12450.00", value: 0, pnl: 0 },
];

async function loadHoldings() {
    if (BOT_CONFIG.useSimulator) {
        const saved = localStorage.getItem('cryptoHoldings');
        if (saved) {
            const parsed = JSON.parse(saved);
            HOLDINGS[0].amount = parsed.btc || "0.0000";
            HOLDINGS[1].amount = parsed.eth || "0.0000";
            HOLDINGS[2].amount = parsed.sol || "0.00";
            HOLDINGS[3].amount = parsed.usdt || "0.00";
        }
        return;
    }
    try {
        const endpoint = BOT_CONFIG.marketMode === 'futures' ? '/api/futures/balance' : '/api/balance';
        const response = await fetch(`http://localhost:3000${endpoint}`);
        if (!response.ok) throw new Error('Backend not available');
        const data = await response.json();
        
        if (BOT_CONFIG.marketMode === 'futures') {
            const usdt = data.assets.find(a => a.asset === 'USDT');
            HOLDINGS[3].amount = usdt ? usdt.balance.toFixed(2) : "0.00";
            // In futures, BTC/ETH/SOL are often just tracked as unrealized PnL or margin, 
            // but for simplicity we'll just update USDT balance here.
        } else if (data.balances) {
            const btc = data.balances.find(b => b.asset === 'BTC');
            const eth = data.balances.find(b => b.asset === 'ETH');
            const sol = data.balances.find(b => b.asset === 'SOL');
            const usdt = data.balances.find(b => b.asset === 'USDT');
            
            HOLDINGS[0].amount = btc ? btc.free.toFixed(4) : "0.0000";
            HOLDINGS[1].amount = eth ? eth.free.toFixed(4) : "0.0000";
            HOLDINGS[2].amount = sol ? sol.free.toFixed(2) : "0.00";
            HOLDINGS[3].amount = usdt ? usdt.free.toFixed(2) : "0.00";
        }
    } catch (err) {
        console.warn('Could not fetch live balance from backend, falling back to local storage:', err.message);
        const saved = localStorage.getItem('cryptoHoldings');
        if (saved) {
            const parsed = JSON.parse(saved);
            HOLDINGS[0].amount = parsed.btc || "0.0000";
            HOLDINGS[1].amount = parsed.eth || "0.0000";
            HOLDINGS[2].amount = parsed.sol || "0.00";
            HOLDINGS[3].amount = parsed.usdt || "0.00";
        }
    }
}

function saveHoldings(btc, eth, sol, usdt) {
    localStorage.setItem('cryptoHoldings', JSON.stringify({ btc, eth, sol, usdt }));
    loadHoldings();
    updatePortfolioLive(); // Recalculate values based on new amounts
}

// === UTILITY FUNCTIONS ===
function fmt(n, d = 2) { return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function rand(min, max) { return Math.random() * (max - min) + min; }

function showToast(msg, type = 'info') {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3000);
}

// === RENDER TRADE SETUPS ===
function renderTradeSetups() {
    const container = document.getElementById('trade-setups');
    container.innerHTML = TRADE_SETUPS.map((s, i) => `
        <div class="setup-card" id="setup-${i}">
            <div class="setup-top">
                <div class="setup-pair">
                    <div class="setup-pair-icon" style="background:${s.iconBg}">${s.icon}</div>
                    <span class="setup-pair-name">${s.pair}</span>
                </div>
                <span class="setup-signal ${s.signal}">${s.signal === 'long' ? '🟢 LONG' : '🔴 SHORT'}</span>
            </div>
            <div class="setup-winrate">
                <div class="winrate-bar"><div class="winrate-fill" style="width:${s.winRate}%"></div></div>
                <span class="winrate-label">${s.winRate}%</span>
            </div>
            <div class="setup-levels">
                <div class="setup-level"><div class="level-label">Entry</div><div class="level-value entry">$${fmt(s.entry)}</div></div>
                <div class="setup-level"><div class="level-label">Target</div><div class="level-value target">$${fmt(s.target3)}</div></div>
                <div class="setup-level"><div class="level-label">Stop Loss</div><div class="level-value stop">$${fmt(s.stopLoss)}</div></div>
            </div>
            <div class="setup-targets">
                ${s.targets.map(t => `
                    <div class="target-row">
                        <span class="target-label">${t.label}</span>
                        <span class="target-value">$${fmt(t.price)}</span>
                        <span class="target-gain positive">+${typeof t.gain === 'number' ? t.gain.toFixed(2) : parseFloat(t.gain).toFixed(2)}%</span>
                    </div>
                `).join('')}
            </div>
            <div class="setup-meta">
                <span class="meta-tag">📊 ${s.pattern}</span>
                <span class="meta-tag tf-badge-live">⏱ ${activeInterval.toUpperCase()}</span>
                <span class="meta-tag">⚖ R:R ${s.riskReward}</span>
            </div>
        </div>
    `).join('');
}

// === RENDER ORDER BOOK (LIVE from Binance depth) ===
function renderOrderBook(asks, bids) {
    const asksEl = document.getElementById('ob-asks');
    const bidsEl = document.getElementById('ob-bids');
    if (!asks || !bids) return;
    const allTotals = [...asks, ...bids].map(o => o.price * o.amount);
    const maxTotal = Math.max(...allTotals, 1);
    asksEl.innerHTML = asks.slice().reverse().map(a => {
        const total = a.price * a.amount;
        return `<div class="ob-row ask"><span class="ob-price">${fmt(a.price)}</span><span>${a.amount.toFixed(4)}</span><span>${fmt(total, 0)}</span><div class="depth-bar" style="width:${(total/maxTotal)*100}%"></div></div>`;
    }).join('');
    bidsEl.innerHTML = bids.map(b => {
        const total = b.price * b.amount;
        return `<div class="ob-row bid"><span class="ob-price">${fmt(b.price)}</span><span>${b.amount.toFixed(4)}</span><span>${fmt(total, 0)}</span><div class="depth-bar" style="width:${(total/maxTotal)*100}%"></div></div>`;
    }).join('');
    // Update spread
    if (asks.length && bids.length) {
        const bestAsk = asks[0].price, bestBid = bids[0].price;
        const mid = (bestAsk + bestBid) / 2;
        const spread = bestAsk - bestBid;
        document.getElementById('ob-spread').innerHTML = `<span class="spread-price">${fmt(mid)}</span><span class="spread-label">Spread: $${fmt(spread)} (${(spread/mid*100).toFixed(4)}%)</span>`;
    }
}

let TRADE_HISTORY = [];

function loadHistory() {
    const saved = localStorage.getItem('cryptoTradeHistory');
    if (saved) TRADE_HISTORY = JSON.parse(saved);
}

function saveHistory() {
    localStorage.setItem('cryptoTradeHistory', JSON.stringify(TRADE_HISTORY));
    renderTradeHistory();
}

function renderTradeHistory() {
    const body = document.getElementById('trade-history-body');
    if (!body) return;

    // Calculate Stats
    const executed = TRADE_HISTORY.filter(t => t.outcome.includes('EXECUTED')).length;
    const wins = TRADE_HISTORY.filter(t => t.outcome === 'WIN').length;
    const losses = TRADE_HISTORY.filter(t => t.outcome === 'LOSS').length;
    
    // Calculate PnL and Win Rate
    const totalPnlUSD = TRADE_HISTORY.reduce((acc, t) => {
        if (t.outcome === 'WIN' || t.outcome === 'LOSS') {
            const inv = t.investment || BOT_CONFIG.perTrade || 0;
            const pnlUSD = inv * (t.pnlPercent / 100);
            return acc + pnlUSD;
        }
        return acc;
    }, 0);
    
    const winRate = (wins + losses) > 0 ? (wins / (wins + losses) * 100) : 0;

    // Update Stat UI
    const execEl = document.getElementById('stat-total-executed');
    const winEl = document.getElementById('stat-total-wins');
    const lossEl = document.getElementById('stat-total-losses');
    const pnlEl = document.getElementById('stat-total-pnl');
    const rateEl = document.getElementById('stat-win-rate');

    if (execEl) execEl.textContent = executed;
    if (winEl) winEl.textContent = wins;
    if (lossEl) lossEl.textContent = losses;
    if (pnlEl) {
        pnlEl.textContent = `$${totalPnlUSD.toFixed(2)}`;
        pnlEl.style.color = totalPnlUSD >= 0 ? 'var(--green)' : 'var(--red)';
    }
    if (rateEl) rateEl.textContent = `${winRate.toFixed(1)}%`;

    if (TRADE_HISTORY.length === 0) {
        body.innerHTML = `<div class="trade-row" style="justify-content:center; color:#6b7280; font-size:12px;">No historical trades yet.</div>`;
        return;
    }
    body.innerHTML = TRADE_HISTORY.slice().reverse().map(t => {
        const isExecuted = t.outcome.includes('EXECUTED') || t.outcome === 'WIN';
        const isLive = t.outcome.includes('(LIVE)');
        const outcomeClass = t.outcome === 'WIN' ? 'positive' : (t.outcome === 'LOSS' ? 'negative' : (isLive ? 'positive' : ''));
        const sign = t.outcome === 'WIN' ? '+' : (t.outcome === 'LOSS' ? '-' : '');
        const pnlStr = t.outcome.includes('EXECUTED') ? 'NEW' : `${sign}${t.pnlPercent.toFixed(2)}%`;
        const timeStr = new Date(t.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const investmentStr = t.investment ? `$${t.investment.toFixed(2)}` : 'N/A';

        return `
        <div class="trade-row">
            <span style="font-weight:600; font-size:12px;">
                ${t.pair} <span style="color:#6b7280;font-size:10px;">${t.signal}</span>
                <br/><span style="color:#6b7280; font-size:9px; font-weight:400;">${timeStr}</span>
            </span>
            <span class="${outcomeClass}" style="font-weight:700;">${t.outcome}</span>
            <span style="font-size:11px; text-align:right;">
                ${pnlStr}<br/>
                <span style="color:#6b7280;">$${fmt(t.closePrice)}</span>
                <br/><span style="color:var(--text-muted); font-size:9px;">Inv: ${investmentStr}</span>
            </span>
        </div>`;
    }).join('');
}

// === RENDER PORTFOLIO ===
function renderPortfolio() {
    const el = document.getElementById('portfolio-holdings');
    el.innerHTML = HOLDINGS.map(h => `
        <div class="holding-row">
            <div class="holding-left">
                <div class="holding-icon" style="background:${h.iconBg}">${h.icon}</div>
                <div><div class="holding-name">${h.symbol}</div><div class="holding-amount">${h.amount} ${h.symbol}</div></div>
            </div>
            <div class="holding-right">
                <div class="holding-value">$${fmt(h.value)}</div>
                <div class="holding-pnl ${h.pnl >= 0 ? 'positive' : 'negative'}">${h.pnl >= 0 ? '+' : ''}${h.pnl}%</div>
            </div>
        </div>
    `).join('');
}

// === AI ANALYSIS RENDERER ===
function setAnalysisLoading() {
    const panel = document.getElementById('ai-analysis-panel');
    panel.classList.add('loading');
    document.getElementById('ai-signal').textContent = 'ANALYZING...';
    document.getElementById('ai-signal').className = 'ai-signal analyzing';
}

function renderAnalysis(candles) {
    const panel = document.getElementById('ai-analysis-panel');
    const pairDisplay = activePair.replace('USDT', '/USDT');
    
    // 1. Run Advanced SMC Analysis
    const smc = smcEngine.analyze(candles);
    
    // 2. Run TechAnalysis for indicator badges
    const tech = TechAnalysis.analyze(candles, pairDisplay, activeInterval.toUpperCase());
    
    // 3. Merge results for comprehensive dashboard
    const firstSignal = smc.signals[0];
    
    let signal = 'NEUTRAL';
    let confidence = 50;
    let verdict = `SMC Analysis: Market is currently ${smc.trend.toUpperCase()} on ${activeInterval.toUpperCase()}. No high probability entry pattern formed.`;
    let action = 'Wait for a liquidity sweep and market structure shift before entering.';
    
    if (firstSignal) {
        const isBuy = firstSignal.direction === 'buy';
        signal = isBuy 
            ? (firstSignal.confidence === 'High' ? 'STRONG BUY' : 'BUY') 
            : (firstSignal.confidence === 'High' ? 'STRONG SELL' : 'SELL');
        confidence = firstSignal.confidence === 'High' ? 89 : 68;
        verdict = firstSignal.reason;
        action = isBuy
            ? `Enter Long at $${fmt(firstSignal.entry)} (via ${firstSignal.entryType}). Target TP1: $${fmt(firstSignal.tp1)} | TP2: $${fmt(firstSignal.tp2)}. Stop Loss: $${fmt(firstSignal.sl)}.`
            : `Enter Short at $${fmt(firstSignal.entry)} (via ${firstSignal.entryType}). Target TP1: $${fmt(firstSignal.tp1)} | TP2: $${fmt(firstSignal.tp2)}. Stop Loss: $${fmt(firstSignal.sl)}.`;
    }
    
    // Build list of detailed confluences (SMC + Indicators)
    const listItems = [];
    
    // Trend condition
    const trendCls = smc.trend === 'bullish' ? 'bull' : (smc.trend === 'bearish' ? 'bear' : 'neutral');
    const trendEmoji = smc.trend === 'bullish' ? '📈' : (smc.trend === 'bearish' ? '📉' : '↔');
    listItems.push({
        type: trendCls,
        text: `${trendEmoji} HTF Trend is ${smc.trend.toUpperCase()}`
    });
    
    // Liquidity swept
    const recentSweeps = smc.sweeps.slice(-3);
    if (recentSweeps.length > 0) {
        recentSweeps.forEach(s => {
            const sweepCls = s.type === 'bullish_sweep' ? 'bull' : 'bear';
            listItems.push({
                type: sweepCls,
                text: `⚡ Liquidity swept: ${s.type.replace('_', ' ').toUpperCase()} at $${fmt(s.price)}`
            });
        });
    } else {
        listItems.push({
            type: 'neutral',
            text: '🔍 Liquidity: No active sweep detected (waiting for sweep of swing levels)'
        });
    }
    
    // Structure shifts
    const recentEvents = smc.structureEvents.slice(-2);
    if (recentEvents.length > 0) {
        recentEvents.forEach(e => {
            const eventCls = e.direction === 'bullish' ? 'bull' : 'bear';
            listItems.push({
                type: eventCls,
                text: `🔥 Structure Shift: ${e.type} (${e.direction.toUpperCase()}) confirmed at $${fmt(e.price)}`
            });
        });
    }
    
    // Order Blocks
    const activeOBs = smc.orderBlocks.filter(ob => !ob.mitigation);
    if (activeOBs.length > 0) {
        const lastOB = activeOBs[activeOBs.length - 1];
        const obCls = lastOB.type === 'bullish' ? 'bull' : 'bear';
        listItems.push({
            type: obCls,
            text: `🎯 Active OB: Unmitigated ${lastOB.type.toUpperCase()} Order Block at $${fmt(lastOB.bottom)} - $${fmt(lastOB.top)}`
        });
    }
    
    // Fair Value Gaps
    const activeFVGs = smc.fvgs.filter(f => !f.filled);
    if (activeFVGs.length > 0) {
        const lastFVG = activeFVGs[activeFVGs.length - 1];
        const fvgCls = lastFVG.type === 'bullish' ? 'bull' : 'bear';
        listItems.push({
            type: fvgCls,
            text: `⚠️ Fair Value Gap: Unfilled ${lastFVG.type.toUpperCase()} FVG at $${fmt(lastFVG.bottom)} - $${fmt(lastFVG.top)}`
        });
    }
    
    // Add technical indicators confirmation
    if (tech.rsi < 30) {
        listItems.push({ type: 'bull', text: `🟢 Oversold RSI indicator at ${tech.rsi.toFixed(1)}` });
    } else if (tech.rsi > 70) {
        listItems.push({ type: 'bear', text: `🔴 Overbought RSI indicator at ${tech.rsi.toFixed(1)}` });
    }
    
    const finalResult = {
        signal,
        confidence,
        verdict,
        action,
        signals: listItems,
        rsi: tech.rsi,
        macd: tech.macd,
        volRatio: tech.volRatio,
        priceChange: tech.priceChange,
        atr: tech.atr,
        last: tech.last,
        smc // Attach full SMC data object so chart and bot can access it
    };
    
    // Remove loading state
    panel.classList.remove('loading');

    // Signal badge
    const sigEl = document.getElementById('ai-signal');
    const sigClass = signal.toLowerCase().replace(' ', '-');
    sigEl.textContent = signal;
    sigEl.className = 'ai-signal ' + sigClass;

    // Timeframe + pair badges with pop animation
    const tfBadge = document.getElementById('ai-tf-badge');
    tfBadge.textContent = activeInterval.toUpperCase();
    tfBadge.classList.remove('updated');
    void tfBadge.offsetWidth; // force reflow
    tfBadge.classList.add('updated');

    const pairBadge = document.getElementById('ai-pair-badge');
    if (pairBadge) pairBadge.textContent = pairDisplay;

    // Confidence bar (animated)
    const confFill = document.getElementById('ai-conf-fill');
    const confLabel = document.getElementById('ai-conf-label');
    confFill.style.width = confidence + '%';
    confFill.className = 'ai-conf-fill ' + (confidence >= 70 ? 'high' : confidence >= 50 ? 'mid' : 'low');
    confLabel.textContent = confidence + '% confidence';

    // Body with fade-in animation
    const body = document.getElementById('ai-body');
    body.classList.remove('fade-in');
    void body.offsetWidth;
    body.classList.add('fade-in');

    // Verdict & action
    document.getElementById('ai-verdict').textContent = verdict;
    document.getElementById('ai-action').textContent = action || '';

    // Signal items (staggered animation via CSS)
    const listEl = document.getElementById('ai-signals-list');
    listEl.innerHTML = listItems.map(s =>
        `<div class="ai-signal-item"><div class="ai-signal-dot ${s.type}"></div><span>${s.text}</span></div>`
    ).join('');

    // Indicators row
    const indEl = document.getElementById('ai-indicators-row');
    const rsiClass = tech.rsi > 70 ? 'negative' : tech.rsi < 30 ? 'positive' : 'neutral';
    const macdClass = tech.macd.histogram > 0 ? 'positive' : 'negative';
    const volClass = tech.volRatio > 1.2 ? 'positive' : tech.volRatio < 0.8 ? 'negative' : 'neutral';
    const trendClass = tech.priceChange > 0 ? 'positive' : 'negative';
    indEl.innerHTML = `
        <span class="ai-ind-badge"><span class="ind-label">RSI</span><span class="ind-val ${rsiClass}">${tech.rsi.toFixed(1)}</span></span>
        <span class="ai-ind-badge"><span class="ind-label">MACD</span><span class="ind-val ${macdClass}">${tech.macd.histogram > 0 ? '+' : ''}${tech.macd.histogram.toFixed(2)}</span></span>
        <span class="ai-ind-badge"><span class="ind-label">VOL</span><span class="ind-val ${volClass}">${tech.volRatio.toFixed(1)}x</span></span>
        <span class="ai-ind-badge"><span class="ind-label">TREND</span><span class="ind-val ${trendClass}">${tech.priceChange > 0 ? '+' : ''}${tech.priceChange.toFixed(1)}%</span></span>
        <span class="ai-ind-badge"><span class="ind-label">ATR</span><span class="ind-val neutral">$${fmt(tech.atr, 0)}</span></span>
    `;

    // --- SYNCHRONIZE TRADE SETUPS CARD WITH AI ANALYSIS ---
    const setupIndex = TRADE_SETUPS.findIndex(s => s.pair === pairDisplay);
    if (setupIndex !== -1) {
        processSetupAnalysis(TRADE_SETUPS[setupIndex], finalResult);
        renderTradeSetups(); // Re-render the cards to show new synced values
    }
}

function processSetupAnalysis(setup, result) {
    setup.winRate = result.confidence;
    
    let resetSetup = false;
    
    if (!setup.isLive) resetSetup = true;
    if (setup.activeInterval !== activeInterval) resetSetup = true;
    
    if (setup.isLive && setup.entry) {
        const tpPrice = setup.target3;
        const slPrice = setup.stopLoss;
        let hitOutcome = null;

        // Check for Win (Take Profit)
        if ((setup.signal === 'long' && result.last >= tpPrice) || (setup.signal === 'short' && result.last <= tpPrice)) {
            hitOutcome = 'WIN';
        } 
        // Check for Loss (Stop Loss) - ONLY if noStopLoss is disabled
        else if (!BOT_CONFIG.noStopLoss) {
            if ((setup.signal === 'long' && result.last <= slPrice) || (setup.signal === 'short' && result.last >= slPrice)) {
                hitOutcome = 'LOSS';
            }
        }

        if (hitOutcome) {
            const pnl = setup.signal === 'long' 
                ? ((result.last - setup.entry) / setup.entry * 100)
                : ((setup.entry - result.last) / setup.entry * 100);
            
            TRADE_HISTORY.push({
                pair: setup.pair,
                signal: setup.signal,
                entry: setup.entry,
                closePrice: result.last,
                outcome: hitOutcome,
                pnlPercent: pnl,
                investment: setup.investment || 0,
                time: new Date().getTime()
            });
            if (TRADE_HISTORY.length > 50) TRADE_HISTORY.shift();
            saveHistory();
            resetSetup = true;
            setup.hasOpenAutoTrade = false; // Reset bot state
            
            // Update Session PnL
            const pnlUSD = (setup.investment || BOT_CONFIG.perTrade) * (pnl / 100);
            SESSION_PNL += pnlUSD;
            localStorage.setItem('botSessionPnL', SESSION_PNL); // Persist PnL
            updateBotSessionUI();
            
            showToast(`Trade Closed: ${setup.pair} ${hitOutcome} (${pnl > 0 ? '+' : ''}${pnl.toFixed(2)}%)`, hitOutcome === 'WIN' ? 'success' : 'error');
            addNotification(
                `🏁 SIM BOT: Trade Closed ${setup.pair}`,
                `Autopilot trade closed at $${fmt(result.last, 2)} with a ${hitOutcome} of ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}% PnL (${pnlUSD >= 0 ? '+' : ''}$${pnlUSD.toFixed(2)} USDT).`,
                hitOutcome === 'WIN' ? 'success' : 'danger'
            );
        } else if (BOT_CONFIG.noStopLoss && setup.hasOpenAutoTrade) {
             // Mean Reversion Sell: If RSI is very high (> 75) and we are long, sell early
             if (setup.signal === 'long' && result.rsi > 75) {
                 hitOutcome = 'WIN (EARLY)';
                 // trigger closure
             }
        }
    }

    if (resetSetup) {
        setup.isLive = true;
        setup.activeInterval = activeInterval;
        setup.entry = result.last;

        const smcSig = result.smc && result.smc.signals && result.smc.signals[0];
        if (smcSig) {
            // High winrate SMC setup values
            setup.signal = smcSig.direction === 'buy' ? 'long' : 'short';
            setup.entry = smcSig.entry;
            setup.stopLoss = smcSig.sl;
            setup.targets[0].price = smcSig.tp1;
            setup.targets[1].price = parseFloat(((smcSig.tp1 + smcSig.tp2) / 2).toFixed(2));
            setup.targets[2].price = smcSig.tp2;
            setup.target3 = smcSig.tp2;
            setup.riskReward = `1:${smcSig.rr2}`;
        } else {
            // Fallback to classic support/resistance indicators
            if (result.signal.includes('BUY') || result.signal === 'NEUTRAL') {
                setup.signal = 'long';
                setup.stopLoss = result.support;
                setup.target3 = result.resistance;
                const risk = Math.max(result.last - result.support, 0.0001);
                const reward = Math.max(result.resistance - result.last, 0.0001);
                setup.riskReward = `1:${(reward / risk).toFixed(1)}`;
                
                setup.targets[0].price = result.last + (reward * 0.33);
                setup.targets[1].price = result.last + (reward * 0.66);
                setup.targets[2].price = result.resistance;
            } else if (result.signal.includes('SELL')) {
                setup.signal = 'short';
                setup.stopLoss = result.resistance;
                setup.target3 = result.support;
                const risk = Math.max(result.resistance - result.last, 0.0001);
                const reward = Math.max(result.last - result.support, 0.0001);
                setup.riskReward = `1:${(reward / risk).toFixed(1)}`;
                
                setup.targets[0].price = result.last - (reward * 0.33);
                setup.targets[1].price = result.last - (reward * 0.66);
            }
        }
    }

    // CONTINUOUS AUTO-TRADE CHECK
    if (AUTO_TRADE_ENABLED && result.confidence >= 80) {
        // Check Session Thresholds
        const profitTarget = BOT_CONFIG.investment * (BOT_CONFIG.tpPercent / 100);
        const lossTarget = - (BOT_CONFIG.investment * (BOT_CONFIG.slPercent / 100));

        if (SESSION_PNL >= profitTarget) {
            AUTO_TRADE_ENABLED = false;
            document.getElementById('btn-auto-trade').checked = false;
            localStorage.setItem('autoTradeEnabled', false);
            showToast('🎯 BOT TARGET REACHED! Bot stopped with Profit.', 'success');
            addNotification(
                '🎯 Bot Target Reached',
                `Autopilot trading session halted. Cumulative profit goal reached (+${BOT_CONFIG.tpPercent}%). Total Profit: $${SESSION_PNL.toFixed(2)} USDT.`,
                'success'
            );
        } else if (SESSION_PNL <= lossTarget) {
            AUTO_TRADE_ENABLED = false;
            document.getElementById('btn-auto-trade').checked = false;
            localStorage.setItem('autoTradeEnabled', false);
            showToast('🛑 BOT STOP-LOSS HIT! Bot stopped to protect capital.', 'error');
            addNotification(
                '🛑 Bot Session Stop-Loss Hit',
                `Autopilot trading session halted. Cumulative loss threshold breached (-${BOT_CONFIG.slPercent}%). Total Session PnL: $${SESSION_PNL.toFixed(2)} USDT.`,
                'danger'
            );
        } else if (result.signal.includes('STRONG')) {
            // Cooldown: prevent trading same pair within 30 seconds
            const now = Date.now();
            const lastTradeTime = setup._lastAutoTradeTime || 0;
            if (now - lastTradeTime > 30000) {
                console.log(`[BOT] Trading ${setup.pair} | Signal: ${result.signal} | Confidence: ${result.confidence}% | Amount: $${BOT_CONFIG.perTrade}`);
                executeAutoTrade(setup, result.last);
                setup._lastAutoTradeTime = now;
            } else {
                console.log(`[BOT] Cooldown active for ${setup.pair} (${Math.round((30000 - (now - lastTradeTime)) / 1000)}s remaining)`);
            }
        } else {
            console.log(`[BOT] Signal not strong enough: ${result.signal} (${result.confidence}%)`);
        }
    }
    
    // Recalculate gains based on the static entry price
    if (setup.signal === 'long') {
        setup.targets.forEach(t => t.gain = ((t.price - setup.entry) / setup.entry * 100));
    } else {
        setup.targets.forEach(t => t.gain = ((setup.entry - t.price) / setup.entry * 100));
    }
}

// === BACKGROUND BOT ENGINE ===
async function runBotEngine() {
    if (!AUTO_TRADE_ENABLED) return;
    
    const pairs = BOT_CONFIG.activePairs || ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'LINKUSDT'];
    let UI_needs_update = false;

    for (const pair of pairs) {
        try {
            const candles = await BinanceAPI.getKlines(pair, activeInterval, 60);
            if (!candles || candles.length === 0) continue;
            
            const pairDisplay = pair.replace('USDT', '/USDT');
            
            // 1. Run Advanced SMC Analysis
            const smc = smcEngine.analyze(candles);
            
            // 2. Run TechAnalysis for indicator badges
            const tech = TechAnalysis.analyze(candles, pairDisplay, activeInterval.toUpperCase());
            
            // 3. Merge results
            const firstSignal = smc.signals[0];
            
            let signal = 'NEUTRAL';
            let confidence = 50;
            let verdict = `SMC Analysis: Market is currently ${smc.trend.toUpperCase()} on ${activeInterval.toUpperCase()}. No high probability entry pattern formed.`;
            let action = 'Wait for a liquidity sweep and market structure shift.';
            
            if (firstSignal) {
                const isBuy = firstSignal.direction === 'buy';
                signal = isBuy 
                    ? (firstSignal.confidence === 'High' ? 'STRONG BUY' : 'BUY') 
                    : (firstSignal.confidence === 'High' ? 'STRONG SELL' : 'SELL');
                confidence = firstSignal.confidence === 'High' ? 89 : 68;
                verdict = firstSignal.reason;
                action = isBuy
                    ? `Enter Long at $${fmt(firstSignal.entry)} (via ${firstSignal.entryType}). Target TP1: $${fmt(firstSignal.tp1)} | TP2: $${fmt(firstSignal.tp2)}. Stop Loss: $${fmt(firstSignal.sl)}.`
                    : `Enter Short at $${fmt(firstSignal.entry)} (via ${firstSignal.entryType}). Target TP1: $${fmt(firstSignal.tp1)} | TP2: $${fmt(firstSignal.tp2)}. Stop Loss: $${fmt(firstSignal.sl)}.`;
            }
            
            const finalResult = {
                signal,
                confidence,
                verdict,
                action,
                rsi: tech.rsi,
                macd: tech.macd,
                volRatio: tech.volRatio,
                priceChange: tech.priceChange,
                atr: tech.atr,
                last: tech.last,
                smc
            };
            
            const setupIndex = TRADE_SETUPS.findIndex(s => s.pair === pairDisplay);
            if (setupIndex !== -1) {
                processSetupAnalysis(TRADE_SETUPS[setupIndex], finalResult);
                UI_needs_update = true;
            }
        } catch (e) {
            console.error(`[BOT] Error analyzing ${pair}:`, e);
        }
    }
    
    if (UI_needs_update) renderTradeSetups();
}

async function drawChart(skipFetch = false) {
    const canvas = document.getElementById('main-chart');
    const ctx = canvas.getContext('2d');
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height - 130;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (!skipFetch) {
        // Fetch 200 klines to support rich historical panning backward
        const candles = await BinanceAPI.getKlines(activePair, activeInterval, 200);
        if (!candles.length) return;
        cachedCandles = candles;

        // Reset viewport default alignment on pair/timeframe switch
        if (viewportResetNeeded) {
            chartZoom = 1.0;
            const defaultCandlesToShow = 80;
            const marginR = 75;
            const pad = 30;
            const viewportW = W - marginR - pad;
            const defaultCandleW = viewportW / defaultCandlesToShow;
            
            // Right-align: position chart so the latest candle sits at the right of the viewport with a small padding
            chartOffsetX = viewportW - (candles.length * defaultCandleW) + 20;
            viewportResetNeeded = false;
        }

        // Run AI analysis on the fetched candles
        renderAnalysis(candles);
    }
    const candles = cachedCandles;
    if (!candles || !candles.length) return;

    // Viewport Calculations
    const marginR = 75;
    const pad = 30;
    const viewportW = W - marginR - pad;
    
    // Width of a candle at scale 1.0 would display 80 candles inside the viewport
    const defaultCandleW = viewportW / 80;
    const candleW = defaultCandleW * chartZoom;

    // Filter visible candles inside viewport boundaries
    const visibleCandles = [];
    candles.forEach((c, i) => {
        const x = pad + i * candleW + chartOffsetX;
        if (x >= pad - candleW && x <= W - marginR + candleW) {
            visibleCandles.push(c);
        }
    });

    // Dynamic Vertical Auto-Scaling: Compute local min/max price from visible candles only!
    const minP = visibleCandles.length ? Math.min(...visibleCandles.map(c => c.low)) * 0.999 : Math.min(...candles.map(c => c.low)) * 0.999;
    const maxP = visibleCandles.length ? Math.max(...visibleCandles.map(c => c.high)) * 1.001 : Math.max(...candles.map(c => c.high)) * 1.001;
    const rangeP = maxP - minP;
    const numCandles = candles.length;
    
    const yForPrice = p => pad + (1 - (p - minP) / rangeP) * (H - pad * 2);

    // Get Active UI Overlay States
    const showMA = document.getElementById('ind-ma')?.classList.contains('active');
    const showBoll = document.getElementById('ind-boll')?.classList.contains('active');
    const showSMCStructure = document.getElementById('ind-smc-structure')?.classList.contains('active');
    const showSMCOB = document.getElementById('ind-smc-ob')?.classList.contains('active');
    const showSMCFVG = document.getElementById('ind-smc-fvg')?.classList.contains('active');
    const showSMCLiq = document.getElementById('ind-smc-liq')?.classList.contains('active');
    const showSMCPD = document.getElementById('ind-smc-pd')?.classList.contains('active');

    // Run SMC analytical pipeline on current candles
    const smc = smcEngine.analyze(candles);

    // Grid + labels
    ctx.strokeStyle = 'rgba(43,49,57,0.5)'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 5; i++) {
        const y = pad + i * ((H - pad * 2) / 5);
        ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - marginR + 2, y); ctx.stroke();
        const pLabel = maxP - i * (rangeP / 5);
        ctx.fillStyle = '#5e6673'; ctx.font = '10px JetBrains Mono';
        ctx.fillText('$' + fmt(pLabel, 0), W - marginR + 4, y + 3);
    }

    // 1. DRAW PREMIUM / DISCOUNT ZONES (Background)
    if (showSMCPD && smc.pdLevels) {
        const yHigh = yForPrice(smc.pdLevels.high);
        const yMid = yForPrice(smc.pdLevels.mid);
        const yLow = yForPrice(smc.pdLevels.low);

        // Premium fill (light red tint)
        ctx.fillStyle = 'rgba(246, 70, 93, 0.025)';
        ctx.fillRect(pad, yHigh, W - marginR - pad, yMid - yHigh);

        // Discount fill (light green tint)
        ctx.fillStyle = 'rgba(14, 203, 129, 0.025)';
        ctx.fillRect(pad, yMid, W - marginR - pad, yLow - yMid);

        // Draw EQ equilibrium line
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(pad, yMid); ctx.lineTo(W - marginR, yMid); ctx.stroke();
        ctx.setLineDash([]);

        // Label badges
        ctx.fillStyle = 'rgba(246, 70, 93, 0.6)';
        ctx.font = 'bold 8px JetBrains Mono';
        ctx.fillText('PREMIUM ZONE', pad + 10, yHigh + 15);
        
        ctx.fillStyle = 'rgba(14, 203, 129, 0.6)';
        ctx.fillText('DISCOUNT ZONE', pad + 10, yLow - 10);

        ctx.fillStyle = '#8a919e';
        ctx.fillText('EQ 50%', W - marginR + 4, yMid + 3);
    }

    // 2. DRAW ORDER BLOCKS (Background)
    if (showSMCOB && smc.orderBlocks) {
        smc.orderBlocks.forEach(ob => {
            const xStart = pad + ob.index * candleW + chartOffsetX;
            const xEnd = ob.mitigation 
                ? Math.min(pad + ob.mitigation * candleW + chartOffsetX, W - marginR) 
                : (W - marginR);

            if (xStart < W - marginR && xEnd > pad) {
                const yTop = yForPrice(ob.top);
                const yBot = yForPrice(ob.bottom);
                const height = yBot - yTop;

                ctx.fillStyle = ob.type === 'bullish' ? 'rgba(14, 203, 129, 0.05)' : 'rgba(246, 70, 93, 0.05)';
                ctx.strokeStyle = ob.type === 'bullish' ? 'rgba(14, 203, 129, 0.2)' : 'rgba(246, 70, 93, 0.2)';
                ctx.lineWidth = 1;
                ctx.fillRect(xStart, yTop, xEnd - xStart, height);
                ctx.strokeRect(xStart, yTop, xEnd - xStart, height);

                ctx.fillStyle = ob.type === 'bullish' ? '#0ecb81' : '#f6465d';
                ctx.font = 'bold 7px JetBrains Mono';
                ctx.fillText(`+OB (${ob.type.substring(0, 4).toUpperCase()})`, xStart + 4, yTop + 8);
            }
        });
    }

    // 3. DRAW FAIR VALUE GAPS (Background)
    if (showSMCFVG && smc.fvgs) {
        smc.fvgs.forEach(fvg => {
            const xStart = pad + fvg.index * candleW + chartOffsetX;
            const xEnd = fvg.filled 
                ? Math.min(pad + fvg.fillIndex * candleW + chartOffsetX, W - marginR) 
                : (W - marginR);

            if (xStart < W - marginR && xEnd > pad) {
                const yTop = yForPrice(fvg.top);
                const yBot = yForPrice(fvg.bottom);
                const height = yBot - yTop;

                ctx.fillStyle = 'rgba(240, 185, 11, 0.035)';
                ctx.strokeStyle = 'rgba(240, 185, 11, 0.15)';
                ctx.lineWidth = 0.5;
                ctx.fillRect(xStart, yTop, xEnd - xStart, height);
                ctx.strokeRect(xStart, yTop, xEnd - xStart, height);

                ctx.fillStyle = 'rgba(240, 185, 11, 0.6)';
                ctx.font = '6px JetBrains Mono';
                ctx.fillText('FVG', xStart + 2, yTop + 7);
            }
        });
    }

    // 4. DRAW LIQUIDITY ZONES (BSL/SSL Lines)
    if (showSMCLiq && smc.liquidityZones) {
        smc.liquidityZones.forEach(zone => {
            const y = yForPrice(zone.price);
            if (y > pad && y < H - pad) {
                ctx.strokeStyle = zone.type === 'BSL' ? 'rgba(246, 70, 93, 0.35)' : 'rgba(14, 203, 129, 0.35)';
                ctx.lineWidth = 0.75;
                ctx.setLineDash([3, 3]);
                ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - marginR, y); ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = zone.type === 'BSL' ? '#f6465d' : '#0ecb81';
                ctx.font = 'bold 7px JetBrains Mono';
                ctx.fillText(`${zone.type}${zone.swept ? ' (SWEPT ⚡)' : ' (LIQUIDITY)'}`, pad + 10, y - 3);
            }
        });
    }

    // 5. DRAW CLASSIC INDICATORS
    // MA7 line (Segmented path drawing within visible bounds)
    if (showMA) {
        ctx.beginPath(); ctx.strokeStyle = 'rgba(240,185,11,0.6)'; ctx.lineWidth = 1.5;
        let firstPoint = true;
        for (let i = 7; i < numCandles; i++) {
            let s = 0; for (let j = i - 7; j < i; j++) s += candles[j].close;
            const x = pad + i * candleW + candleW / 2 + chartOffsetX;
            if (x >= pad && x <= W - marginR) {
                const y = yForPrice(s / 7);
                if (firstPoint) {
                    ctx.moveTo(x, y);
                    firstPoint = false;
                } else {
                    ctx.lineTo(x, y);
                }
            }
        }
        ctx.stroke();
    }

    // Bollinger Bands (Segmented path drawing within visible bounds)
    if (showBoll) {
        ctx.strokeStyle = 'rgba(168,85,247,0.3)'; ctx.lineWidth = 1;
        let ub = [], lb = [];
        for (let i = 20; i < numCandles; i++) {
            let s = 0; for (let j = i - 20; j < i; j++) s += candles[j].close;
            const ma = s / 20; let sq = 0;
            for (let j = i - 20; j < i; j++) sq += (candles[j].close - ma) ** 2;
            const std = Math.sqrt(sq / 20);
            const x = pad + i * candleW + candleW / 2 + chartOffsetX;
            if (x >= pad && x <= W - marginR) {
                ub.push({ x, y: yForPrice(ma + 2 * std) });
                lb.push({ x, y: yForPrice(ma - 2 * std) });
            }
        }
        if (ub.length > 1) {
            ctx.beginPath(); ub.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            for (let i = lb.length - 1; i >= 0; i--) ctx.lineTo(lb[i].x, lb[i].y);
            ctx.closePath(); ctx.fillStyle = 'rgba(168,85,247,0.015)'; ctx.fill();
            
            ctx.beginPath(); ub.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.stroke();
            ctx.beginPath(); lb.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.stroke();
        }
    }

    // 6. DRAW CANDLESTICKS
    candles.forEach((c, i) => {
        const x = pad + i * candleW + chartOffsetX;
        if (x >= pad - candleW && x <= W - marginR + candleW) {
            const bull = c.close >= c.open;
            const color = bull ? '#0ecb81' : '#f6465d';
            const bTop = yForPrice(Math.max(c.open, c.close));
            const bBot = yForPrice(Math.min(c.open, c.close));
            
            ctx.strokeStyle = color; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x + candleW/2, yForPrice(c.high)); ctx.lineTo(x + candleW/2, yForPrice(c.low)); ctx.stroke();
            
            ctx.fillStyle = color;
            ctx.fillRect(x + 1.5, bTop, candleW - 3, Math.max(bBot - bTop, 1));
        }
    });

    // 7. DRAW MARKET STRUCTURE LABELS (Foreground)
    if (showSMCStructure) {
        // Swing Highs
        if (smc.swingHighs) {
            smc.swingHighs.forEach(sh => {
                const x = pad + sh.index * candleW + candleW / 2 + chartOffsetX;
                if (x > pad && x < W - marginR) {
                    const y = yForPrice(sh.price);
                    ctx.fillStyle = '#f6465d'; 
                    ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI*2); ctx.fill();
                    ctx.fillStyle = '#9ca3af';
                    ctx.font = 'bold 7px Inter';
                    ctx.fillText('SH', x - 4, y - 5);
                }
            });
        }
        // Swing Lows
        if (smc.swingLows) {
            smc.swingLows.forEach(sl => {
                const x = pad + sl.index * candleW + candleW / 2 + chartOffsetX;
                if (x > pad && x < W - marginR) {
                    const y = yForPrice(sl.price);
                    ctx.fillStyle = '#0ecb81'; 
                    ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI*2); ctx.fill();
                    ctx.fillStyle = '#9ca3af';
                    ctx.font = 'bold 7px Inter';
                    ctx.fillText('SL', x - 4, y + 9);
                }
            });
        }
        // BOS / CHOCH events
        if (smc.structureEvents) {
            smc.structureEvents.forEach(e => {
                const x = pad + e.index * candleW + candleW / 2 + chartOffsetX;
                if (x > pad && x < W - marginR) {
                    const y = yForPrice(e.price);
                    ctx.strokeStyle = e.direction === 'bullish' ? '#0ecb81' : '#f6465d';
                    ctx.lineWidth = 1;
                    ctx.setLineDash([2, 2]);
                    ctx.beginPath(); ctx.moveTo(x - candleW * 1.5, y); ctx.lineTo(x + candleW * 1.5, y); ctx.stroke();
                    ctx.setLineDash([]);
                    
                    ctx.fillStyle = e.direction === 'bullish' ? '#0ecb81' : '#f6465d';
                    ctx.font = 'bold 8px JetBrains Mono';
                    ctx.fillText(e.type, x - 12, y - 5);
                }
            });
        }
    }

    // Current price line
    const lastPrice = candles[candles.length - 1].close;
    const cpY = yForPrice(lastPrice);
    ctx.setLineDash([2, 2]); ctx.strokeStyle = '#f0b90b'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, cpY); ctx.lineTo(W - marginR, cpY); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f0b90b'; ctx.fillRect(W - marginR + 2, cpY - 8, marginR - 6, 16);
    ctx.fillStyle = '#000'; ctx.font = 'bold 9px JetBrains Mono';
    ctx.fillText(fmt(lastPrice, 0), W - marginR + 5, cpY + 3);

    // Annotate Active Setup (Entry, TP, SL)
    const pairDisplay = activePair.replace('USDT', '/USDT');
    const setup = TRADE_SETUPS.find(s => s.pair === pairDisplay);
    if (setup && setup.entry && setup.target3 && setup.stopLoss) {
        const drawLine = (val, color, label) => {
            const y = yForPrice(val);
            if (y > 0 && y < H) {
                ctx.setLineDash([4, 4]); ctx.strokeStyle = color; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - marginR, y); ctx.stroke(); ctx.setLineDash([]);
                ctx.fillStyle = color; ctx.font = '10px Inter';
                ctx.fillText(`${label} $${fmt(val, 0)}`, pad + 10, y - 4);
            }
        };
        drawLine(setup.entry, 'rgba(240,185,11,0.8)', 'ENTRY');
        drawLine(setup.target3, 'rgba(14,203,129,0.8)', 'TP');
        drawLine(setup.stopLoss, 'rgba(246,70,93,0.8)', 'SL');
    }

    // Countdown Timer (top left)
    const msMap = { '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
    const ms = msMap[activeInterval.toLowerCase()] || 60000;
    const now = Date.now();
    const nextClose = Math.ceil(now / ms) * ms;
    const diff = Math.max(0, Math.floor((nextClose - now) / 1000));
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    const timeStr = (h > 0 ? h + 'h ' : '') + m + 'm ' + s + 's';
    
    ctx.fillStyle = 'rgba(43,49,57,0.7)'; ctx.fillRect(pad + 10, pad - 20, 100, 24);
    ctx.fillStyle = '#eaecef'; ctx.font = '12px Inter';
    ctx.fillText(`⏱ Closes in ${timeStr}`, pad + 18, pad - 4);

    // Volume Chart - Synced viewport panning & zooming
    const vCanvas = document.getElementById('volume-chart');
    const vCtx = vCanvas.getContext('2d');
    vCanvas.width = W; vCanvas.height = 60;
    vCtx.clearRect(0, 0, W, 60);

    const visibleVols = visibleCandles.map(c => c.volume);
    const maxVol = visibleVols.length ? Math.max(...visibleVols) : 1;

    candles.forEach((c, i) => {
        const x = pad + i * candleW + chartOffsetX;
        if (x >= pad - candleW && x <= W - marginR + candleW) {
            const h = (c.volume / maxVol) * 45; // Max height 45px
            vCtx.fillStyle = c.close >= c.open ? 'rgba(14,203,129,0.3)' : 'rgba(246,70,93,0.3)';
            vCtx.fillRect(x + 1.5, 55 - h, candleW - 3, h);
        }
    });
}

// === PORTFOLIO MINI CHART ===
function drawPortfolioChart() {
    const canvas = document.getElementById('portfolio-mini-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    let points = [];
    let val = 42000;
    for (let i = 0; i < 30; i++) {
        val += rand(-800, 1200);
        points.push(val);
    }
    const minV = Math.min(...points) - 500;
    const maxV = Math.max(...points) + 500;
    const rangeV = maxV - minV;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(240,185,11,0.3)');
    grad.addColorStop(1, 'rgba(240,185,11,0)');
    ctx.beginPath();
    points.forEach((p, i) => {
        const x = (i / (points.length - 1)) * W;
        const y = H - ((p - minV) / rangeV) * H;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f0b90b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
}



// === TRADE FORM LOGIC ===
function updateTradeTotal() {
    const price = parseFloat(document.getElementById('input-price').value.replace(/,/g, '')) || 0;
    const amount = parseFloat(document.getElementById('input-amount').value) || 0;
    const total = price * amount;
    document.getElementById('input-total').value = fmt(total);
    document.getElementById('trade-fee').textContent = fmt(total * 0.001) + ' USDT';
}

function updateAvailableBalance() {
    const side = document.querySelector('.trade-tab.active')?.dataset.side || 'buy';
    const activeCoin = activePair.replace('USDT', '');
    const availEl = document.getElementById('available-balance');
    if (!availEl) return;
    
    if (side === 'buy') {
        const usdtAmt = parseFloat(HOLDINGS[3].amount) || 0;
        availEl.textContent = `${fmt(usdtAmt)} USDT`;
    } else {
        const coinHolding = HOLDINGS.find(h => h.symbol === activeCoin);
        const coinAmt = coinHolding ? parseFloat(coinHolding.amount) : 0;
        availEl.textContent = `${coinAmt.toFixed(4)} ${activeCoin}`;
    }
}

async function executeAutoTrade(setup, price) {
    const activeCoin = setup.pair.split('/')[0];
    const side = setup.signal === 'long' ? 'BUY' : 'SELL';
    
    if (BOT_CONFIG.useSimulator) {
        const coinIdx = HOLDINGS.findIndex(h => h.symbol === activeCoin);
        const usdtIdx = 3;
        const leverage = BOT_CONFIG.marketMode === 'futures' ? BOT_CONFIG.leverage : 1;
        const total = BOT_CONFIG.perTrade * leverage; // Buying power
        let amount = total / price;

        if (side === 'BUY') {
            const usdtAvail = parseFloat(HOLDINGS[usdtIdx].amount);
            if (usdtAvail < total) return;
            HOLDINGS[usdtIdx].amount = (usdtAvail - total).toFixed(2);
            HOLDINGS[coinIdx].amount = (parseFloat(HOLDINGS[coinIdx].amount) + amount).toFixed(4);
        } else {
            const coinAvail = parseFloat(HOLDINGS[coinIdx].amount);
            if (coinAvail < amount) return;
            HOLDINGS[coinIdx].amount = (coinAvail - amount).toFixed(4);
            HOLDINGS[usdtIdx].amount = (parseFloat(HOLDINGS[usdtIdx].amount) + total).toFixed(2);
        }

        saveHoldings(HOLDINGS[0].amount, HOLDINGS[1].amount, HOLDINGS[2].amount, HOLDINGS[3].amount);
        
        // Store entry and investment on setup for later PnL calculation
        setup.entry = price;
        setup.investment = total;
        setup.hasOpenAutoTrade = true;
        
        TRADE_HISTORY.push({
            pair: setup.pair,
            signal: side === 'BUY' ? 'AUTO BUY' : 'AUTO SELL',
            entry: price, closePrice: price,
            outcome: 'EXECUTED (SIM)',
            pnlPercent: 0,
            investment: total,
            time: Date.now()
        });
        saveHistory();
        showToast(`✅ SIM BOT (${BOT_CONFIG.marketMode.toUpperCase()}): Executed ${side} ${amount.toFixed(4)} ${activeCoin} ${leverage > 1 ? `(${leverage}x)` : ''}`, 'success');
        addNotification(
            `🤖 SIM BOT: Executed ${side} on ${setup.pair}`,
            `Position of ${amount.toFixed(4)} ${activeCoin} filled at $${fmt(price, 2)} with ${leverage > 1 ? `${leverage}x leverage` : 'no leverage'}.`,
            'success'
        );
        updatePortfolioLive();
        updateAvailableBalance();
        return;
    }

    const endpoint = BOT_CONFIG.marketMode === 'futures' ? '/api/futures/trade' : '/api/trade';
    
    // Calculate quantity based on configured USD amount per trade
    // Note: binance spot requires specific precision, using 5 decimal places
    let quantity = (BOT_CONFIG.perTrade / price).toFixed(5);

    try {
        showToast(`🤖 BOT: Attempting ${side} on ${activeCoin}...`, 'info');
        
        const response = await fetch(`http://localhost:3000${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                symbol: setup.pair.replace('/', ''), 
                side: side, 
                type: 'MARKET', 
                quantity: quantity,
                leverage: BOT_CONFIG.marketMode === 'futures' ? BOT_CONFIG.leverage : undefined
            })
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || 'Trade failed');
        }
        
        // Log to history
        TRADE_HISTORY.push({
            pair: setup.pair,
            signal: side === 'BUY' ? 'AUTO BUY' : 'AUTO SELL',
            entry: price,
            closePrice: price,
            outcome: 'EXECUTED (LIVE)',
            pnlPercent: 0,
            investment: BOT_CONFIG.perTrade,
            time: Date.now()
        });
        if (TRADE_HISTORY.length > 50) TRADE_HISTORY.shift();
        saveHistory();

        showToast(`✅ LIVE BOT: Executed ${side} ${quantity} ${activeCoin}`, 'success');
        addNotification(
            `🔥 LIVE BOT: Executed ${side} on ${setup.pair}`,
            `Live market order of ${quantity} ${activeCoin} filled at $${fmt(price, 2)} on your Binance account.`,
            'success'
        );
        
        // Refresh balances
        await loadHoldings();
        updatePortfolioLive();
        updateAvailableBalance();
        
    } catch (err) {
        showToast(`🤖 BOT ERROR: ${err.message}`, 'error');
        console.error('[BOT] Live execution failed:', err);
    }
}

function updateBotSessionUI() {
    const pnlEl = document.getElementById('bot-session-pnl');
    if (!pnlEl) return;
    
    const pnlPercent = (SESSION_PNL / BOT_CONFIG.investment * 100).toFixed(2);
    pnlEl.textContent = `$${SESSION_PNL.toFixed(2)} (${pnlPercent}%)`;
    pnlEl.className = SESSION_PNL >= 0 ? 'positive' : 'negative';
}

// === EVENT LISTENERS ===
function setupEvents() {
    // Chart Panning, Zooming, and Reset Events
    const canvas = document.getElementById('main-chart');
    if (canvas) {
        canvas.addEventListener('mousedown', e => { 
            isDraggingChart = true; 
            dragStartX = e.clientX; 
        });

        canvas.addEventListener('mousemove', e => {
            if (!isDraggingChart) return;
            const dx = e.clientX - dragStartX;
            dragStartX = e.clientX;
            
            // Apply pan
            chartOffsetX += dx;
            
            // Clamping panning boundaries relative to candle widths so user can't drag it fully away
            const marginR = 75;
            const pad = 30;
            const viewportW = canvas.width - marginR - pad;
            const defaultCandleW = viewportW / 80;
            const candleW = defaultCandleW * chartZoom;
            const totalWidth = (cachedCandles ? cachedCandles.length : 200) * candleW;

            const minOffset = -(totalWidth - 100);
            const maxOffset = viewportW - 50;
            chartOffsetX = Math.max(minOffset, Math.min(maxOffset, chartOffsetX));
            
            drawChart(true); // Redraw instantly skips API fetching
        });

        canvas.addEventListener('mouseup', () => isDraggingChart = false);
        canvas.addEventListener('mouseleave', () => isDraggingChart = false);

        // Professional Wheel Zoom Event (centered on mouse pointer!)
        canvas.addEventListener('wheel', e => {
            e.preventDefault();
            const rect = canvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const pad = 30;

            const oldZoom = chartZoom;
            const zoomIntensity = 0.12;

            if (e.deltaY < 0) {
                // Zoom In
                chartZoom = Math.min(chartZoom * (1 + zoomIntensity), 8.0);
            } else {
                // Zoom Out
                chartZoom = Math.max(chartZoom * (1 - zoomIntensity), 0.22);
            }

            // Zoom Centered on Mouse Cursor coordinates
            const focusX = mouseX - pad;
            chartOffsetX = focusX - (focusX - chartOffsetX) * (chartZoom / oldZoom);

            drawChart(true);
        }, { passive: false });

        // Double Click to Reset Viewport
        canvas.addEventListener('dblclick', () => {
            viewportResetNeeded = true;
            drawChart(true);
        });
    }

    document.getElementById('dismiss-disclaimer')?.addEventListener('click', () => {
        document.getElementById('disclaimer-banner').classList.add('hidden');
    });

    // Trade side tabs
    document.querySelectorAll('.trade-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.trade-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const btn = document.getElementById('btn-execute-trade');
            if (tab.dataset.side === 'sell') {
                btn.textContent = `Sell ${activePair.replace('USDT', '')}`; 
                btn.className = 'btn-trade sell';
            } else {
                btn.textContent = `Buy ${activePair.replace('USDT', '')}`; 
                btn.className = 'btn-trade buy';
            }
            updateAvailableBalance();
        });
    });

    // Portfolio Modal Logic
    const editModal = document.getElementById('edit-portfolio-modal');
    document.getElementById('btn-edit-portfolio')?.addEventListener('click', () => {
        document.getElementById('input-hold-btc').value = HOLDINGS[0].amount;
        document.getElementById('input-hold-eth').value = HOLDINGS[1].amount;
        document.getElementById('input-hold-sol').value = HOLDINGS[2].amount;
        document.getElementById('input-hold-usdt').value = HOLDINGS[3].amount;
        editModal.classList.remove('hidden');
    });
    
    document.getElementById('btn-close-portfolio')?.addEventListener('click', () => {
        editModal.classList.add('hidden');
    });

    document.getElementById('btn-save-portfolio')?.addEventListener('click', () => {
        const btc = document.getElementById('input-hold-btc').value || "0.0000";
        const eth = document.getElementById('input-hold-eth').value || "0.0000";
        const sol = document.getElementById('input-hold-sol').value || "0.00";
        const usdt = document.getElementById('input-hold-usdt').value || "0.00";
        saveHoldings(btc, eth, sol, usdt);
        editModal.classList.add('hidden');
        showToast('✅ Portfolio updated!', 'success');
        updateAvailableBalance(); // Refresh trade form available balance
    });

    // Order type tabs
    document.querySelectorAll('.type-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.type-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const priceInput = document.getElementById('input-price');
            if (tab.dataset.type === 'market') {
                priceInput.value = 'Market'; priceInput.disabled = true;
            } else {
                priceInput.disabled = false;
                if (livePrice) priceInput.value = fmt(livePrice);
            }
        });
    });

    // Auto-Trade Toggle
    const autoTradeBtn = document.getElementById('btn-auto-trade');
    if (autoTradeBtn) {
        // Load state
        const savedBot = localStorage.getItem('autoTradeEnabled') === 'true';
        autoTradeBtn.checked = savedBot;
        AUTO_TRADE_ENABLED = savedBot;

        autoTradeBtn.addEventListener('change', () => {
            AUTO_TRADE_ENABLED = autoTradeBtn.checked;
            localStorage.setItem('autoTradeEnabled', AUTO_TRADE_ENABLED);
            if (AUTO_TRADE_ENABLED) {
                showToast('🤖 Auto-Trading Bot: ON', 'success');
            } else {
                showToast('🤖 Auto-Trading Bot: OFF', 'info');
            }
        });
    }

    // Backtest Modal
    const btnOpenBacktest = document.getElementById('btn-open-backtest');
    const btnCloseBacktest = document.getElementById('btn-close-backtest');
    const modalBacktest = document.getElementById('backtest-modal');
    const btnRunSim = document.getElementById('btn-run-simulation');

    btnOpenBacktest?.addEventListener('click', () => modalBacktest.classList.remove('hidden'));
    btnCloseBacktest?.addEventListener('click', () => modalBacktest.classList.add('hidden'));
    modalBacktest?.addEventListener('click', (e) => { if (e.target === modalBacktest) modalBacktest.classList.add('hidden'); });

    btnRunSim?.addEventListener('click', startBacktest);

    // Bot Settings Modal
    const btnOpenSettings = document.getElementById('btn-open-bot-settings');
    const btnCloseSettings = document.getElementById('btn-close-bot-settings');
    const modalSettings = document.getElementById('bot-settings-modal');
    const btnSaveSettings = document.getElementById('btn-save-bot-settings');

    btnOpenSettings?.addEventListener('click', () => {
        // Load values into inputs
        document.getElementById('bot-setting-investment').value = BOT_CONFIG.investment;
        document.getElementById('bot-setting-per-trade').value = BOT_CONFIG.perTrade;
        document.getElementById('bot-setting-tp').value = BOT_CONFIG.tpPercent;
        document.getElementById('bot-setting-sl').value = BOT_CONFIG.slPercent;
        updateBotSessionUI();
        modalSettings.classList.remove('hidden');
    });
    btnCloseSettings?.addEventListener('click', () => modalSettings.classList.add('hidden'));
    
    btnSaveSettings?.addEventListener('click', () => {
        syncBotConfig(true);
        showToast('🤖 Bot settings saved!', 'success');
        modalSettings.classList.add('hidden');
    });

    // Market Mode Select
    const marketSelect = document.getElementById('market-mode-select');
    if (marketSelect) {
        marketSelect.value = BOT_CONFIG.marketMode;
        marketSelect.addEventListener('change', () => {
            BOT_CONFIG.marketMode = marketSelect.value;
            syncBotConfig(true);
            loadHoldings();
            showToast(`Market Mode: ${BOT_CONFIG.marketMode.toUpperCase()}`, 'info');
            
            // Show/Hide leverage setting
            const levWrap = document.getElementById('bot-setting-leverage-wrap');
            if (levWrap) levWrap.style.display = BOT_CONFIG.marketMode === 'futures' ? 'block' : 'none';
        });
        // Initial visibility check
        const levWrap = document.getElementById('bot-setting-leverage-wrap');
        if (levWrap) levWrap.style.display = BOT_CONFIG.marketMode === 'futures' ? 'block' : 'none';
    }

    // Leverage Slider
    const levSlider = document.getElementById('bot-setting-leverage');
    const levVal = document.getElementById('leverage-val');
    if (levSlider && levVal) {
        levSlider.value = BOT_CONFIG.leverage;
        levVal.textContent = levSlider.value + 'x';
        levSlider.addEventListener('input', () => {
            levVal.textContent = levSlider.value + 'x';
        });
    }

    // Also save on Enter key in inputs
    modalSettings?.querySelectorAll('input').forEach(input => {
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                syncBotConfig(true);
                showToast('🤖 Settings Saved', 'success');
                modalSettings.classList.add('hidden');
            }
        });
    });

    document.getElementById('btn-reset-bot-session')?.addEventListener('click', () => {
        if (confirm('Reset current bot session PnL? This cannot be undone.')) {
            SESSION_PNL = 0;
            localStorage.setItem('botSessionPnL', 0);
            updateBotSessionUI();
            showToast('🤖 Bot session reset.', 'info');
        }
    });

    // Trade History Clear
    document.getElementById('btn-clear-history')?.addEventListener('click', () => {
        TRADE_HISTORY = [];
        saveHistory();
        showToast('Trade history cleared', 'info');
    });

    // Timeframe buttons — fetch real data
    document.querySelectorAll('.tf-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            document.querySelectorAll('.tf-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeInterval = btn.dataset.tf;
            viewportResetNeeded = true;
            renderTradeSetups(); // Update the timeframe badges on Trade Setups
            setAnalysisLoading();
            showToast(`Loading ${btn.dataset.tf} chart...`, 'info');
            await drawChart();
            showToast(`${btn.dataset.tf} chart loaded`, 'success');
        });
    });

    // Indicator toggles
    document.querySelectorAll('.ind-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            btn.classList.toggle('active');
            drawChart(true); // Redraw chart immediately
        });
    });

    // Execute trade
    document.getElementById('btn-execute-trade')?.addEventListener('click', () => {
        const side = document.querySelector('.trade-tab.active')?.dataset.side || 'buy';
        const price = parseFloat(document.getElementById('input-price').value.replace(/,/g, '')) || livePrice;
        const amount = parseFloat(document.getElementById('input-amount').value) || 0;
        const total = price * amount;
        
        if (amount <= 0 || isNaN(amount)) {
            showToast('Please enter a valid amount', 'error');
            return;
        }

        const activeCoin = activePair.replace('USDT', '');
        const coinIdx = HOLDINGS.findIndex(h => h.symbol === activeCoin);
        const usdtIdx = 3;

        if (side === 'buy') {
            const usdtAvail = parseFloat(HOLDINGS[usdtIdx].amount);
            if (total > usdtAvail) {
                showToast('Insufficient USDT balance', 'error');
                return;
            }
            HOLDINGS[usdtIdx].amount = (usdtAvail - total).toFixed(2);
            if (coinIdx !== -1) {
                HOLDINGS[coinIdx].amount = (parseFloat(HOLDINGS[coinIdx].amount) + amount).toFixed(4);
            } else {
                showToast(`Asset ${activeCoin} not in portfolio tracking`, 'error');
                return;
            }
        } else {
            const coinAvail = (coinIdx !== -1) ? parseFloat(HOLDINGS[coinIdx].amount) : 0;
            if (amount > coinAvail) {
                showToast(`Insufficient ${activeCoin} balance`, 'error');
                return;
            }
            HOLDINGS[coinIdx].amount = (coinAvail - amount).toFixed(4);
            HOLDINGS[usdtIdx].amount = (parseFloat(HOLDINGS[usdtIdx].amount) + total).toFixed(2);
        }

        // Update UI state
        saveHoldings(HOLDINGS[0].amount, HOLDINGS[1].amount, HOLDINGS[2].amount, HOLDINGS[3].amount);
        updatePortfolioLive();
        updateAvailableBalance();
        
        // Log to history
        TRADE_HISTORY.push({
            pair: activeCoin + '/USDT',
            signal: side === 'buy' ? 'BUY' : 'SELL',
            entry: price,
            closePrice: price,
            outcome: 'EXECUTED',
            pnlPercent: 0,
            investment: total,
            time: Date.now()
        });
        if (TRADE_HISTORY.length > 50) TRADE_HISTORY.shift();
        saveHistory();
        
        showToast(`✅ ${side.toUpperCase()} ${amount} ${activeCoin} successful!`, 'success');
        
        // Reset form
        document.getElementById('input-amount').value = '0.0000';
        document.querySelector('.slider-fill').style.width = '0%';
        document.querySelector('.slider-thumb').style.left = '0%';
        updateTradeTotal();
    });

    // Price +/- buttons
    document.getElementById('price-plus')?.addEventListener('click', () => {
        const input = document.getElementById('input-price');
        const val = parseFloat(input.value.replace(/,/g, '')) + 10;
        input.value = fmt(val); updateTradeTotal();
    });
    document.getElementById('price-minus')?.addEventListener('click', () => {
        const input = document.getElementById('input-price');
        const val = parseFloat(input.value.replace(/,/g, '')) - 10;
        input.value = fmt(val); updateTradeTotal();
    });

    // Amount +/- buttons
    document.getElementById('amount-plus')?.addEventListener('click', () => {
        const input = document.getElementById('input-amount');
        const val = parseFloat(input.value) + 0.001;
        input.value = val.toFixed(4); updateTradeTotal();
    });
    document.getElementById('amount-minus')?.addEventListener('click', () => {
        const input = document.getElementById('input-amount');
        const val = Math.max(0, parseFloat(input.value) - 0.001);
        input.value = val.toFixed(4); updateTradeTotal();
    });

    // Live input changes
    document.getElementById('input-price')?.addEventListener('input', updateTradeTotal);
    document.getElementById('input-amount')?.addEventListener('input', updateTradeTotal);

    // Amount slider (functional)
    const sliderTrack = document.querySelector('.slider-track');
    const updateSliderFromPct = (pct) => {
        const side = document.querySelector('.trade-tab.active')?.dataset.side || 'buy';
        const price = parseFloat(document.getElementById('input-price').value.replace(/,/g, '')) || livePrice || 1;
        
        let maxAmt = 0;
        if (side === 'buy') {
            const usdtAmt = parseFloat(HOLDINGS[3].amount) || 0;
            maxAmt = usdtAmt / price;
        } else {
            const activeCoin = activePair.replace('USDT', '');
            const coinHolding = HOLDINGS.find(h => h.symbol === activeCoin);
            maxAmt = coinHolding ? parseFloat(coinHolding.amount) : 0;
        }
        
        const amount = maxAmt * pct;
        document.getElementById('input-amount').value = amount.toFixed(4);
        document.querySelector('.slider-fill').style.width = (pct * 100) + '%';
        document.querySelector('.slider-thumb').style.left = (pct * 100) + '%';
        updateTradeTotal();
    };

    if (sliderTrack) {
        sliderTrack.addEventListener('click', (e) => {
            const rect = sliderTrack.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            updateSliderFromPct(pct);
        });
    }

    // Make slider percentage labels clickable
    document.querySelectorAll('.slider-labels span').forEach(label => {
        label.style.cursor = 'pointer';
        label.addEventListener('click', () => {
            const pctText = label.textContent.replace('%', '');
            const pct = parseInt(pctText) / 100;
            updateSliderFromPct(pct);
        });
    });

    // Setup card click — switch active pair + WebSocket
    document.addEventListener('click', (e) => {
        const card = e.target.closest('.setup-card');
        if (!card) return;
        const idx = parseInt(card.id.replace('setup-', ''));
        const setup = TRADE_SETUPS[idx];
        if (!setup) return;
        const pairMap = { 'BTC/USDT': 'BTCUSDT', 'ETH/USDT': 'ETHUSDT', 'SOL/USDT': 'SOLUSDT', 'LINK/USDT': 'LINKUSDT' };
        const fullNameMap = { 'BTC/USDT': 'Bitcoin / TetherUS', 'ETH/USDT': 'Ethereum / TetherUS', 'SOL/USDT': 'Solana / TetherUS', 'LINK/USDT': 'Chainlink / TetherUS' };
        const coinMap = { 'BTC/USDT': 'BTC', 'ETH/USDT': 'ETH', 'SOL/USDT': 'SOL', 'LINK/USDT': 'LINK' };
        const newPair = pairMap[setup.pair] || 'BTCUSDT';

        // Update global state
        activePair = newPair;
        viewportResetNeeded = true;

        // Update header UI
        document.getElementById('pair-name').textContent = setup.pair.replace('/', ' / ');
        document.getElementById('pair-icon').textContent = setup.icon;
        document.getElementById('pair-icon').style.background = setup.iconBg;
        const fullnameEl = document.querySelector('.pair-fullname');
        if (fullnameEl) fullnameEl.textContent = fullNameMap[setup.pair] || '';

        // Update trade button
        const coin = coinMap[setup.pair] || 'BTC';
        const btn = document.getElementById('btn-execute-trade');
        const side = document.querySelector('.trade-tab.active')?.dataset.side || 'buy';
        if (btn) btn.textContent = `${side === 'sell' ? 'Sell' : 'Buy'} ${coin}`;
        
        updateAvailableBalance();

        // Reset price display until new data arrives
        document.getElementById('current-price').textContent = 'Loading...';
        document.getElementById('price-change').textContent = '';

        // Switch WebSocket to new pair (reconnects trade + depth streams)
        BinanceWS.switchPair(newPair);

        // Reload chart with new pair data
        setAnalysisLoading();
        drawChart();

        showToast(`🔄 Switched to ${setup.pair} — live data`, 'info');

        // Highlight active card
        document.querySelectorAll('.setup-card').forEach(c => c.style.borderColor = '');
        card.style.borderColor = '#f0b90b';
    });

    window.addEventListener('resize', () => { viewportResetNeeded = true; drawChart(true); drawPortfolioChart(); });

    // Notification dropdown click handling
    const btnNotifications = document.getElementById('btn-notifications');
    const dropdownNotifications = document.getElementById('notifications-dropdown');
    const btnClearNotifications = document.getElementById('btn-clear-notifications');

    btnNotifications?.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdownNotifications?.classList.toggle('hidden');
    });

    btnClearNotifications?.addEventListener('click', (e) => {
        e.stopPropagation();
        NOTIFICATIONS.forEach(n => n.unread = false);
        saveNotifications();
        updateNotificationsUI();
        showToast('All notifications marked as read', 'info');
    });

    document.addEventListener('click', (e) => {
        if (dropdownNotifications && !dropdownNotifications.classList.contains('hidden')) {
            if (!dropdownNotifications.contains(e.target) && e.target !== btnNotifications) {
                dropdownNotifications.classList.add('hidden');
            }
        }
    });
}

// === LIVE PORTFOLIO UPDATES ===
function updatePortfolioLive() {
    const prices = BinanceWS.tickerData;
    if (prices.btc?.price) {
        HOLDINGS[0].value = parseFloat(HOLDINGS[0].amount) * prices.btc.price;
        HOLDINGS[0].pnl = prices.btc.change || 0;
    }
    if (prices.eth?.price) {
        HOLDINGS[1].value = parseFloat(HOLDINGS[1].amount) * prices.eth.price;
        HOLDINGS[1].pnl = prices.eth.change || 0;
    }
    if (prices.sol?.price) {
        HOLDINGS[2].value = parseFloat(HOLDINGS[2].amount) * prices.sol.price;
        HOLDINGS[2].pnl = prices.sol.change || 0;
    }
    HOLDINGS[3].value = parseFloat(HOLDINGS[3].amount); // USDT is always 1:1

    const total = HOLDINGS.reduce((s, h) => s + h.value, 0);
    document.getElementById('port-total-value').textContent = '$' + fmt(total);
    renderPortfolio();
}

// === BINANCE LIVE FEED ===
function startLiveFeed() {
    BinanceWS.onPriceUpdate = (data) => {
        livePrice = data.price;
        const el = document.getElementById('current-price');
        if (el) {
            el.textContent = '$' + fmt(data.price);
            el.className = 'current-price ' + (data.change >= 0 ? 'positive' : 'negative');
        }
        // Update header stats
        const chEl = document.getElementById('price-change');
        if (chEl) {
            const sign = data.change >= 0 ? '+' : '';
            chEl.textContent = `${sign}$${fmt(data.changeAbs)} (${sign}${data.change.toFixed(2)}%)`;
            chEl.className = 'price-change ' + (data.change >= 0 ? 'positive' : 'negative');
        }
        if (document.getElementById('stat-high')) document.getElementById('stat-high').textContent = '$' + fmt(data.high);
        if (document.getElementById('stat-low')) document.getElementById('stat-low').textContent = '$' + fmt(data.low);
        const vEl = document.getElementById('stat-volume');
        if (vEl) {
            const vol = data.volume;
            vEl.textContent = vol >= 1e9 ? '$' + (vol/1e9).toFixed(2) + 'B' : '$' + (vol/1e6).toFixed(2) + 'M';
        }
    };

    BinanceWS.onTickerUpdate = (symbol, data) => {
        const map = { btc: 'btc-ticker', eth: 'eth-ticker', sol: 'sol-ticker' };
        const el = document.getElementById(map[symbol]);
        if (el) {
            el.textContent = '$' + fmt(data.price);
            el.className = 'ticker-price ' + (data.change >= 0 ? 'positive' : 'negative');
        }
        const parent = el?.closest('.ticker-item');
        const chEl = parent?.querySelector('.ticker-change');
        if (chEl) {
            const sign = data.change >= 0 ? '+' : '';
            chEl.textContent = sign + data.change.toFixed(2) + '%';
            chEl.className = 'ticker-change ' + (data.change >= 0 ? 'positive' : 'negative');
        }
        updatePortfolioLive();
    };

    BinanceWS.onDepthUpdate = (asks, bids) => renderOrderBook(asks, bids);
    BinanceWS.connect();
}

// === BACKTEST ENGINE ===
async function startBacktest() {
    const loader = document.getElementById('backtest-loader');
    const results = document.getElementById('backtest-results');
    const progress = document.getElementById('backtest-progress');
    const tableBody = document.getElementById('backtest-table-body');
    
    loader.classList.remove('hidden');
    results.classList.add('hidden');
    progress.style.width = '0%';
    tableBody.innerHTML = '';

    try {
        // 1. Fetch 500 candles
        const candles = await BinanceAPI.getKlines(activePair, activeInterval, 500);
        if (candles.length < 100) throw new Error('Insufficient history');

        const simulatedTrades = [];
        let virtualBalance = 10000;
        const windowSize = 60; // Use 60 candles for analysis

        // 2. Loop through history (sliding window)
        for (let i = windowSize; i < candles.length - 5; i++) {
            // Update progress
            if (i % 20 === 0) {
                progress.style.width = `${(i / candles.length) * 100}%`;
                await new Promise(r => setTimeout(r, 10)); // Yield to UI
            }

            const window = candles.slice(i - windowSize, i);
            const smc = smcEngine.analyze(window);
            const firstSignal = smc.signals[0];
            
            // 3. Signal Detection (Strong SMC confluences with sweep and shift)
            if (firstSignal && firstSignal.confidence === 'High') {
                const side = firstSignal.direction === 'buy' ? 'BUY' : 'SELL';
                const entryPrice = firstSignal.entry;
                const tp = firstSignal.tp2;
                const sl = firstSignal.sl;
                
                // 4. Simulate trade outcome by looking forward
                let outcome = null;
                let closePrice = entryPrice;
                let duration = 0;

                for (let j = i + 1; j < candles.length; j++) {
                    const c = candles[j];
                    duration++;
                    if (side === 'BUY') {
                        if (c.high >= tp) { outcome = 'WIN'; closePrice = tp; break; }
                        if (c.low <= sl) { outcome = 'LOSS'; closePrice = sl; break; }
                    } else {
                        if (c.low <= tp) { outcome = 'WIN'; closePrice = tp; break; }
                        if (c.high >= sl) { outcome = 'LOSS'; closePrice = sl; break; }
                    }
                    if (j === candles.length - 1) { outcome = 'OPEN'; closePrice = c.close; }
                }

                if (outcome) {
                    const pnlPercent = side === 'BUY' ? ((closePrice - entryPrice) / entryPrice * 100) : ((entryPrice - closePrice) / entryPrice * 100);
                    const pnlUSD = virtualBalance * (pnlPercent / 100);
                    virtualBalance += pnlUSD;

                    simulatedTrades.push({
                        time: new Date(candles[i].time).toLocaleString(),
                        signal: side,
                        entry: entryPrice,
                        exit: closePrice,
                        outcome: outcome,
                        pnl: pnlPercent
                    });
                    
                    // Skip ahead to where trade closed
                    i += duration;
                }
            }
        }

        // 5. Render Results
        loader.classList.add('hidden');
        results.classList.remove('hidden');

        const wins = simulatedTrades.filter(t => t.outcome === 'WIN').length;
        const winRate = simulatedTrades.length ? (wins / simulatedTrades.length * 100).toFixed(1) : 0;
        const totalPnl = virtualBalance - 10000;

        document.getElementById('res-winrate').textContent = `${winRate}%`;
        document.getElementById('res-winrate').className = `res-val ${winRate >= 50 ? 'res-win' : 'res-loss'}`;
        document.getElementById('res-profit').textContent = `${totalPnl >= 0 ? '+' : ''}$${totalPnl.toFixed(2)}`;
        document.getElementById('res-profit').className = `res-val ${totalPnl >= 0 ? 'res-win' : 'res-loss'}`;
        document.getElementById('res-trades').textContent = simulatedTrades.length;

        simulatedTrades.reverse().forEach(t => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${t.time}</td>
                <td style="color: ${t.signal === 'BUY' ? 'var(--green)' : 'var(--red)'}">${t.signal}</td>
                <td>$${fmt(t.entry)}</td>
                <td>$${fmt(t.exit)}</td>
                <td class="${t.outcome === 'WIN' ? 'res-win' : 'res-loss'}">${t.outcome}</td>
                <td class="${t.pnl >= 0 ? 'res-win' : 'res-loss'}">${t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}%</td>
            `;
            tableBody.appendChild(row);
        });

    } catch (err) {
        showToast('Backtest failed: ' + err.message, 'error');
        loader.classList.add('hidden');
    }
}

// === INIT ===
document.addEventListener('DOMContentLoaded', () => {
    loadHoldings();
    loadHistory();
    
    // Load Bot Config & Session
    syncBotConfig(); // Load from storage
    
    const savedPnL = localStorage.getItem('botSessionPnL');
    if (savedPnL) {
        SESSION_PNL = parseFloat(savedPnL);
    }
    
    renderTradeSetups();
    renderPortfolio();
    renderTradeHistory();
    setupEvents();
    loadNotifications();
    updateAvailableBalance(); // Init form balance
    
    // Sync bot settings form inputs with saved config
    document.getElementById('bot-setting-investment').value = BOT_CONFIG.investment;
    document.getElementById('bot-setting-per-trade').value = BOT_CONFIG.perTrade;
    document.getElementById('bot-setting-tp').value = BOT_CONFIG.tpPercent;
    document.getElementById('bot-setting-sl').value = BOT_CONFIG.slPercent;
    
    // Sync checkboxes with saved config
    document.querySelectorAll('.bot-pair-cb').forEach(cb => {
        cb.checked = BOT_CONFIG.activePairs.includes(cb.value);
    });
    document.getElementById('bot-setting-simulator').checked = BOT_CONFIG.useSimulator;
    document.getElementById('bot-setting-no-sl').checked = BOT_CONFIG.noStopLoss;
    
    console.log('[BOT] Config loaded:', JSON.stringify(BOT_CONFIG), 'Session PnL:', SESSION_PNL);
    setTimeout(() => { drawChart(); drawPortfolioChart(); }, 200);
    startLiveFeed();
    
    // Background bot engine runs every 15 seconds
    setInterval(runBotEngine, 15000);
    
    // Auto-refresh chart data every 30s
    setInterval(() => drawChart(), 30000);
    
    // Redraw chart frame every 1s for the countdown timer (skips data fetch)
    setInterval(() => { if (cachedCandles.length) drawChart(true); }, 1000);
    
    showToast('🚀 Connecting to Binance live feed...', 'info');
});
