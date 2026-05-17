// === BINANCE WEBSOCKET — REAL LIVE DATA (No API key needed) ===
const BinanceWS = {
    ws: null,
    activePairWS: 'btcusdt',   // currently active pair for trade/depth
    lastPrice: 0,
    prevPrice: 0,
    tickerData: { btc: {}, eth: {}, sol: {}, link: {} },
    recentTrades: [],
    depthAsks: [],
    depthBids: [],
    _reconnecting: false,
    onPriceUpdate: null,
    onTradeUpdate: null,
    onDepthUpdate: null,
    onTickerUpdate: null,

    connect(pairSymbol) {
        if (pairSymbol) this.activePairWS = pairSymbol.toLowerCase();
        const p = this.activePairWS;

        // All nav tickers + active pair's trade & depth
        const streams = [
            'btcusdt@ticker', 'ethusdt@ticker', 'solusdt@ticker', 'linkusdt@ticker',
            `${p}@trade`, `${p}@depth5`
        ].join('/');
        const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;

        this.ws = new WebSocket(url);

        this.ws.onopen = () => {
            console.log(`✅ Binance WS connected — active pair: ${p.toUpperCase()}`);
            if (typeof showToast === 'function') showToast(`🟢 Live feed: ${p.toUpperCase()}`, 'success');
            const el = document.getElementById('ws-status');
            if (el) { el.textContent = '🟢 LIVE'; el.className = 'ws-status live'; }
        };

        this.ws.onmessage = (event) => {
            const msg = JSON.parse(event.data);
            const stream = msg.stream;
            const data = msg.data;

            // Ticker streams (always running for nav bar)
            if (stream.endsWith('@ticker')) {
                const sym = stream.replace('@ticker', '');
                this._handleTicker(sym, data);
            }
            // Trade stream (active pair only)
            else if (stream === `${p}@trade`) {
                this._handleTrade(data);
            }
            // Depth stream (active pair only)
            else if (stream === `${p}@depth5`) {
                this._handleDepth(data);
            }
        };

        this.ws.onclose = () => {
            const el = document.getElementById('ws-status');
            if (el) { el.textContent = '🔴 OFFLINE'; el.className = 'ws-status offline'; }
            if (!this._reconnecting) {
                console.log('❌ WebSocket closed, reconnecting in 2s...');
                setTimeout(() => this.connect(), 2000);
            }
        };

        this.ws.onerror = (err) => {
            console.error('WebSocket error:', err);
        };
    },

    // Switch active pair — reconnects WebSocket with new trade/depth streams
    switchPair(pairSymbol) {
        const newPair = pairSymbol.toLowerCase();
        if (newPair === this.activePairWS) return;
        console.log(`🔄 Switching WS from ${this.activePairWS} to ${newPair}`);
        this._reconnecting = true;
        this.recentTrades = []; // clear old trades
        if (this.ws) {
            this.ws.onclose = null; // prevent auto-reconnect loop
            this.ws.close();
        }
        this._reconnecting = false;
        this.connect(newPair);
    },

    _handleTicker(sym, d) {
        const tickerInfo = {
            price: parseFloat(d.c),
            change: parseFloat(d.P),
            changeAbs: parseFloat(d.p),
            high: parseFloat(d.h),
            low: parseFloat(d.l),
            volume: parseFloat(d.q),
        };

        // Map symbol to key
        const keyMap = { btcusdt: 'btc', ethusdt: 'eth', solusdt: 'sol', linkusdt: 'link' };
        const key = keyMap[sym];
        if (key) {
            this.tickerData[key] = tickerInfo;
            if (this.onTickerUpdate) this.onTickerUpdate(key, tickerInfo);
        }

        // If this ticker matches the active pair, also fire onPriceUpdate
        if (sym === this.activePairWS) {
            this.prevPrice = this.lastPrice || tickerInfo.price;
            this.lastPrice = tickerInfo.price;
            if (this.onPriceUpdate) this.onPriceUpdate(tickerInfo);
        }
    },

    _handleTrade(d) {
        const trade = {
            price: parseFloat(d.p),
            amount: parseFloat(d.q),
            time: new Date(d.T),
            isBuy: !d.m
        };
        this.recentTrades.unshift(trade);
        if (this.recentTrades.length > 25) this.recentTrades.pop();
        if (this.onTradeUpdate) this.onTradeUpdate(this.recentTrades);
    },

    _handleDepth(d) {
        this.depthAsks = d.asks.map(a => ({ price: parseFloat(a[0]), amount: parseFloat(a[1]) }));
        this.depthBids = d.bids.map(b => ({ price: parseFloat(b[0]), amount: parseFloat(b[1]) }));
        if (this.onDepthUpdate) this.onDepthUpdate(this.depthAsks, this.depthBids);
    },

    disconnect() {
        this._reconnecting = true;
        if (this.ws) this.ws.close();
    }
};
