// === TECHNICAL ANALYSIS ENGINE ===
const TechAnalysis = {

    analyze(candles, pair, timeframe) {
        if (!candles || candles.length < 20) return { signal: 'NEUTRAL', confidence: 50, text: 'Insufficient data' };

        const closes = candles.map(c => c.close);
        const highs = candles.map(c => c.high);
        const lows = candles.map(c => c.low);
        const volumes = candles.map(c => c.volume);
        const last = closes[closes.length - 1];

        // --- Indicators ---
        const rsi = this._rsi(closes, 14);
        const macd = this._macd(closes);
        const ma7 = this._sma(closes, 7);
        const ma25 = this._sma(closes, 25);
        const ma50 = closes.length >= 50 ? this._sma(closes, 50) : null;
        const ema12 = this._ema(closes, 12);
        const ema26 = this._ema(closes, 26);
        const boll = this._bollinger(closes, 20);
        const atr = this._atr(highs, lows, closes, 14);
        const volAvg = this._sma(volumes, 20);
        const volNow = volumes[volumes.length - 1];
        const volRatio = volAvg > 0 ? volNow / volAvg : 1;
        const support = Math.min(...lows.slice(-20));
        const resistance = Math.max(...highs.slice(-20));
        const priceChange = ((last - closes[0]) / closes[0]) * 100;

        // --- Scoring ---
        let bullScore = 0, bearScore = 0;
        const signals = [];

        // RSI
        if (rsi < 30) { bullScore += 20; signals.push({ type: 'bull', text: `RSI oversold at ${rsi.toFixed(1)} — potential bounce zone` }); }
        else if (rsi < 40) { bullScore += 10; signals.push({ type: 'bull', text: `RSI at ${rsi.toFixed(1)} — approaching oversold` }); }
        else if (rsi > 70) { bearScore += 20; signals.push({ type: 'bear', text: `RSI overbought at ${rsi.toFixed(1)} — potential pullback` }); }
        else if (rsi > 60) { bearScore += 5; signals.push({ type: 'bull', text: `RSI strong at ${rsi.toFixed(1)} — bullish momentum` }); }
        else { signals.push({ type: 'neutral', text: `RSI neutral at ${rsi.toFixed(1)}` }); }

        // MACD
        if (macd.histogram > 0 && macd.histogram > macd.prevHistogram) {
            bullScore += 15; signals.push({ type: 'bull', text: `MACD histogram rising (${macd.histogram.toFixed(2)}) — bullish momentum increasing` });
        } else if (macd.histogram < 0 && macd.histogram < macd.prevHistogram) {
            bearScore += 15; signals.push({ type: 'bear', text: `MACD histogram falling (${macd.histogram.toFixed(2)}) — bearish momentum increasing` });
        } else if (macd.crossUp) {
            bullScore += 20; signals.push({ type: 'bull', text: `🔥 MACD bullish crossover detected — strong buy signal` });
        } else if (macd.crossDown) {
            bearScore += 20; signals.push({ type: 'bear', text: `⚠️ MACD bearish crossover detected — sell signal` });
        }

        // Moving Average alignment
        if (ma7 > ma25) {
            bullScore += 15; signals.push({ type: 'bull', text: `MA7 ($${fmt(ma7,0)}) above MA25 ($${fmt(ma25,0)}) — short-term uptrend` });
        } else {
            bearScore += 15; signals.push({ type: 'bear', text: `MA7 ($${fmt(ma7,0)}) below MA25 ($${fmt(ma25,0)}) — short-term downtrend` });
        }

        // Price vs MA
        if (last > ma25) { bullScore += 10; } else { bearScore += 10; }

        // Bollinger Bands
        if (boll) {
            const bandWidth = ((boll.upper - boll.lower) / boll.mid * 100).toFixed(2);
            if (last <= boll.lower) {
                bullScore += 15; signals.push({ type: 'bull', text: `Price touching lower Bollinger Band ($${fmt(boll.lower,0)}) — potential reversal` });
            } else if (last >= boll.upper) {
                bearScore += 10; signals.push({ type: 'bear', text: `Price at upper Bollinger Band ($${fmt(boll.upper,0)}) — potential resistance` });
            } else {
                signals.push({ type: 'neutral', text: `Bollinger bandwidth: ${bandWidth}% — ${bandWidth < 3 ? 'squeeze forming, breakout imminent' : 'normal volatility'}` });
            }
        }

        // Volume
        if (volRatio > 1.5) {
            const dir = priceChange > 0 ? 'bull' : 'bear';
            signals.push({ type: dir, text: `Volume ${volRatio.toFixed(1)}x above average — ${priceChange > 0 ? 'strong buying pressure' : 'heavy selling pressure'}` });
            if (priceChange > 0) bullScore += 10; else bearScore += 10;
        } else if (volRatio < 0.5) {
            signals.push({ type: 'neutral', text: `Low volume (${(volRatio*100).toFixed(0)}% of avg) — weak conviction, wait for confirmation` });
        }

        // Support / Resistance
        const distToSupport = ((last - support) / last * 100).toFixed(2);
        const distToResist = ((resistance - last) / last * 100).toFixed(2);
        signals.push({ type: 'neutral', text: `Support: $${fmt(support,0)} (${distToSupport}% below) | Resistance: $${fmt(resistance,0)} (${distToResist}% above)` });

        // ATR volatility
        const atrPct = (atr / last * 100).toFixed(2);
        signals.push({ type: 'neutral', text: `ATR(14): $${fmt(atr,2)} (${atrPct}%) — ${atrPct > 3 ? 'high' : atrPct > 1.5 ? 'moderate' : 'low'} volatility` });

        // --- Final Verdict ---
        const totalScore = bullScore - bearScore;
        let signal, confidence, verdict, action;

        if (totalScore > 30) {
            signal = 'STRONG BUY'; confidence = Math.min(92, 70 + totalScore / 2);
            verdict = `Strong bullish setup on ${timeframe}. Multiple indicators aligned for upside.`;
            action = `Consider entering long with stop-loss at $${fmt(support,0)} and target at $${fmt(resistance,0)}.`;
        } else if (totalScore > 10) {
            signal = 'BUY'; confidence = Math.min(82, 60 + totalScore / 2);
            verdict = `Moderately bullish on ${timeframe}. Trend favors longs but watch for confirmation.`;
            action = `Scale in with partial position. Set stop-loss below $${fmt(support,0)}.`;
        } else if (totalScore > -10) {
            signal = 'NEUTRAL'; confidence = 50;
            verdict = `Mixed signals on ${timeframe}. Market is consolidating — no clear edge.`;
            action = `Wait for breakout above $${fmt(resistance,0)} or breakdown below $${fmt(support,0)} before entering.`;
        } else if (totalScore > -30) {
            signal = 'SELL'; confidence = Math.min(78, 60 + Math.abs(totalScore) / 2);
            verdict = `Moderately bearish on ${timeframe}. Indicators suggest downside pressure.`;
            action = `Consider reducing exposure or hedging. Watch support at $${fmt(support,0)}.`;
        } else {
            signal = 'STRONG SELL'; confidence = Math.min(90, 70 + Math.abs(totalScore) / 2);
            verdict = `Strong bearish setup on ${timeframe}. Multiple sell signals detected.`;
            action = `Exit longs and consider short positions with stop above $${fmt(resistance,0)}.`;
        }

        return { signal, confidence: Math.round(confidence), verdict, action, signals, rsi, macd, ma7, ma25, support, resistance, atr, volRatio, priceChange, last };
    },

    // --- Indicator Calculations ---
    _sma(data, period) {
        if (data.length < period) return data[data.length - 1];
        const slice = data.slice(-period);
        return slice.reduce((a, b) => a + b, 0) / period;
    },

    _ema(data, period) {
        const k = 2 / (period + 1);
        let ema = data[0];
        for (let i = 1; i < data.length; i++) ema = data[i] * k + ema * (1 - k);
        return ema;
    },

    _rsi(closes, period = 14) {
        if (closes.length < period + 1) return 50;
        let gains = 0, losses = 0;
        for (let i = closes.length - period; i < closes.length; i++) {
            const diff = closes[i] - closes[i - 1];
            if (diff > 0) gains += diff; else losses -= diff;
        }
        const avgGain = gains / period, avgLoss = losses / period;
        if (avgLoss === 0) return 100;
        const rs = avgGain / avgLoss;
        return 100 - (100 / (1 + rs));
    },

    _macd(closes) {
        const ema12 = [], ema26 = [];
        let e12 = closes[0], e26 = closes[0];
        const k12 = 2/13, k26 = 2/27;
        for (const c of closes) {
            e12 = c * k12 + e12 * (1 - k12); ema12.push(e12);
            e26 = c * k26 + e26 * (1 - k26); ema26.push(e26);
        }
        const macdLine = ema12.map((v, i) => v - ema26[i]);
        let signal = macdLine[0]; const k9 = 2/10;
        const signalLine = macdLine.map(v => { signal = v * k9 + signal * (1 - k9); return signal; });
        const histogram = macdLine.map((v, i) => v - signalLine[i]);
        const len = histogram.length;
        return {
            value: macdLine[len - 1], signal: signalLine[len - 1],
            histogram: histogram[len - 1], prevHistogram: histogram[len - 2] || 0,
            crossUp: macdLine[len - 2] < signalLine[len - 2] && macdLine[len - 1] > signalLine[len - 1],
            crossDown: macdLine[len - 2] > signalLine[len - 2] && macdLine[len - 1] < signalLine[len - 1],
        };
    },

    _bollinger(closes, period = 20) {
        if (closes.length < period) return null;
        const slice = closes.slice(-period);
        const ma = slice.reduce((a, b) => a + b, 0) / period;
        const variance = slice.reduce((s, v) => s + (v - ma) ** 2, 0) / period;
        const std = Math.sqrt(variance);
        return { upper: ma + 2 * std, mid: ma, lower: ma - 2 * std };
    },

    _atr(highs, lows, closes, period = 14) {
        if (highs.length < period + 1) return 0;
        let trs = [];
        for (let i = 1; i < highs.length; i++) {
            trs.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i-1]), Math.abs(lows[i] - closes[i-1])));
        }
        return trs.slice(-period).reduce((a, b) => a + b, 0) / period;
    }
};

function fmt(n, d = 2) { return typeof n === 'number' ? n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : n; }
