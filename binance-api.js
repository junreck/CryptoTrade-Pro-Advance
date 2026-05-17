// === BINANCE REST API — Real kline/candlestick data (No API key) ===
const BinanceAPI = {
    base: 'https://api.binance.com/api/v3',

    async getKlines(symbol = 'BTCUSDT', interval = '4h', limit = 60) {
        try {
            const res = await fetch(`${this.base}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
            const data = await res.json();
            return data.map(k => ({
                time: k[0], open: parseFloat(k[1]), high: parseFloat(k[2]),
                low: parseFloat(k[3]), close: parseFloat(k[4]), volume: parseFloat(k[5]),
                closeTime: k[6]
            }));
        } catch (e) { console.error('Klines fetch error:', e); return []; }
    },

    async getTicker(symbol = 'BTCUSDT') {
        try {
            const res = await fetch(`${this.base}/ticker/24hr?symbol=${symbol}`);
            return await res.json();
        } catch (e) { console.error('Ticker fetch error:', e); return null; }
    },

    async getPrice(symbol = 'BTCUSDT') {
        try {
            const res = await fetch(`${this.base}/ticker/price?symbol=${symbol}`);
            const data = await res.json();
            return parseFloat(data.price);
        } catch (e) { return 0; }
    },

    async getMultiplePrices() {
        try {
            const symbols = ['BTCUSDT','ETHUSDT','SOLUSDT','LINKUSDT'];
            const res = await fetch(`${this.base}/ticker/price`);
            const all = await res.json();
            const result = {};
            all.forEach(t => { if (symbols.includes(t.symbol)) result[t.symbol] = parseFloat(t.price); });
            return result;
        } catch (e) { return {}; }
    },

    intervalMap: { '1m':'1m', '5m':'5m', '15m':'15m', '1h':'1h', '4h':'4h', '1d':'1d', '1w':'1w' }
};
