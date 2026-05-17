/**
 * SMC Engine — Smart Money Concepts Analysis
 * Implements the 6-step strategy:
 * 1. Market Structure (HTF)
 * 2. Liquidity Zones
 * 3. Liquidity Sweep detection
 * 4. CHOCH / BOS confirmation
 * 5. OB / FVG entry zones
 * 6. Trade setup (Entry, SL, TP1, TP2)
 */
class SMCEngine {
    constructor() {
        this.swingLookback = 5; // bars each side to qualify as swing
    }

    // ─────────────────────────────────────────
    //  OHLC DATA GENERATOR (Simulated)
    // ─────────────────────────────────────────
    generateOHLC(numBars = 120, scenario = 'random') {
        const candles = [];
        let close = 1800 + Math.random() * 400;
        let trend = 0;
        let trendStrength = 0;

        // Pick a dominant scenario
        const scenarios = ['bullish', 'bearish', 'ranging'];
        if (scenario === 'random') scenario = scenarios[Math.floor(Math.random() * scenarios.length)];

        for (let i = 0; i < numBars; i++) {
            // Slowly shift trend
            if (i % 20 === 0) {
                if (scenario === 'bullish') { trend = 0.6 + Math.random() * 0.4; trendStrength = 0.3; }
                else if (scenario === 'bearish') { trend = -0.6 - Math.random() * 0.4; trendStrength = 0.3; }
                else { trend = (Math.random() - 0.5) * 0.4; trendStrength = 0.1; }
            }

            const volatility = close * (0.003 + Math.random() * 0.006);
            const drift = close * trend * 0.003;
            const open = close;
            const bodyMove = drift + (Math.random() - 0.5) * volatility * 2;
            close = open + bodyMove;

            const highExtra = Math.random() * volatility * 1.5;
            const lowExtra = Math.random() * volatility * 1.5;
            const high = Math.max(open, close) + highExtra;
            const low = Math.min(open, close) - lowExtra;

            // Occasional spike candles (displacement)
            const isDisplacement = Math.random() < 0.06;
            const dispMultiplier = isDisplacement ? 2.5 + Math.random() : 1;

            candles.push({
                index: i,
                open: parseFloat(open.toFixed(2)),
                high: parseFloat((Math.max(open, close) + highExtra * dispMultiplier).toFixed(2)),
                low: parseFloat((Math.min(open, close) - lowExtra * dispMultiplier).toFixed(2)),
                close: parseFloat(close.toFixed(2)),
                volume: Math.floor(500 + Math.random() * 2000),
                isDisplacement,
                bullish: close >= open
            });
        }
        return { candles, scenario };
    }

    // ─────────────────────────────────────────
    //  STEP 1: MARKET STRUCTURE
    // ─────────────────────────────────────────
    detectMarketStructure(candles) {
        const swingHighs = [];
        const swingLows = [];
        const lb = this.swingLookback;

        for (let i = lb; i < candles.length - lb; i++) {
            let isSwingHigh = true, isSwingLow = true;
            for (let j = i - lb; j <= i + lb; j++) {
                if (j === i) continue;
                if (candles[j].high >= candles[i].high) isSwingHigh = false;
                if (candles[j].low <= candles[i].low) isSwingLow = false;
            }
            if (isSwingHigh) swingHighs.push({ index: i, price: candles[i].high });
            if (isSwingLow) swingLows.push({ index: i, price: candles[i].low });
        }

        // Determine trend from last 4 pivots
        let trend = 'ranging';
        const recentHighs = swingHighs.slice(-3);
        const recentLows = swingLows.slice(-3);

        if (recentHighs.length >= 2 && recentLows.length >= 2) {
            const hhCount = recentHighs.filter((h, i) => i > 0 && h.price > recentHighs[i - 1].price).length;
            const hlCount = recentLows.filter((l, i) => i > 0 && l.price > recentLows[i - 1].price).length;
            const llCount = recentLows.filter((l, i) => i > 0 && l.price < recentLows[i - 1].price).length;
            const lhCount = recentHighs.filter((h, i) => i > 0 && h.price < recentHighs[i - 1].price).length;

            if (hhCount >= 1 && hlCount >= 1) trend = 'bullish';
            else if (llCount >= 1 && lhCount >= 1) trend = 'bearish';
        }

        return { trend, swingHighs, swingLows };
    }

    // ─────────────────────────────────────────
    //  STEP 2: LIQUIDITY ZONES
    // ─────────────────────────────────────────
    detectLiquidityZones(candles, swingHighs, swingLows) {
        const zones = [];
        const priceRange = Math.max(...candles.map(c => c.high)) - Math.min(...candles.map(c => c.low));
        const equalTolerance = priceRange * 0.003;

        // Equal highs = buy-side liquidity (BSL)
        for (let i = 0; i < swingHighs.length; i++) {
            for (let j = i + 1; j < swingHighs.length; j++) {
                if (Math.abs(swingHighs[i].price - swingHighs[j].price) < equalTolerance) {
                    zones.push({
                        type: 'BSL',
                        price: (swingHighs[i].price + swingHighs[j].price) / 2,
                        index1: swingHighs[i].index,
                        index2: swingHighs[j].index,
                        swept: false
                    });
                }
            }
        }

        // Equal lows = sell-side liquidity (SSL)
        for (let i = 0; i < swingLows.length; i++) {
            for (let j = i + 1; j < swingLows.length; j++) {
                if (Math.abs(swingLows[i].price - swingLows[j].price) < equalTolerance) {
                    zones.push({
                        type: 'SSL',
                        price: (swingLows[i].price + swingLows[j].price) / 2,
                        index1: swingLows[i].index,
                        index2: swingLows[j].index,
                        swept: false
                    });
                }
            }
        }

        // Also mark recent swing highs as potential BSL and swing lows as SSL
        swingHighs.slice(-6).forEach(sh => {
            if (!zones.some(z => z.type === 'BSL' && Math.abs(z.price - sh.price) < equalTolerance * 3)) {
                zones.push({ type: 'BSL', price: sh.price, index1: sh.index, index2: sh.index, swept: false });
            }
        });
        swingLows.slice(-6).forEach(sl => {
            if (!zones.some(z => z.type === 'SSL' && Math.abs(z.price - sl.price) < equalTolerance * 3)) {
                zones.push({ type: 'SSL', price: sl.price, index1: sl.index, index2: sl.index, swept: false });
            }
        });

        return zones;
    }

    // ─────────────────────────────────────────
    //  STEP 3: LIQUIDITY SWEEPS
    // ─────────────────────────────────────────
    detectLiquiditySweeps(candles, liquidityZones) {
        const sweeps = [];

        candles.forEach((candle, i) => {
            liquidityZones.forEach(zone => {
                if (i <= zone.index2) return; // Only look after the zone formed

                const sweptHigh = zone.type === 'BSL' && candle.high > zone.price && candle.close < zone.price;
                const sweptLow = zone.type === 'SSL' && candle.low < zone.price && candle.close > zone.price;

                if (sweptHigh || sweptLow) {
                    if (!zone.swept) {
                        zone.swept = true;
                        sweeps.push({
                            type: zone.type === 'BSL' ? 'bearish_sweep' : 'bullish_sweep',
                            index: i,
                            price: zone.price,
                            candleHigh: candle.high,
                            candleLow: candle.low,
                            zone
                        });
                    }
                }
            });
        });

        return sweeps;
    }

    // ─────────────────────────────────────────
    //  STEP 4: CHOCH & BOS
    // ─────────────────────────────────────────
    detectCHOCHAndBOS(candles, swingHighs, swingLows, sweeps) {
        const events = [];

        // BOS: break of swing high/low in direction of trend
        for (let i = 5; i < candles.length; i++) {
            const prevHighs = swingHighs.filter(s => s.index < i);
            const prevLows = swingLows.filter(s => s.index < i);
            if (!prevHighs.length || !prevLows.length) continue;

            const lastHigh = prevHighs[prevHighs.length - 1];
            const lastLow = prevLows[prevLows.length - 1];

            // Bullish BOS: close above last swing high
            if (candles[i].close > lastHigh.price && candles[i - 1].close <= lastHigh.price) {
                const afterSweep = sweeps.some(s => s.type === 'bullish_sweep' && s.index >= i - 10 && s.index < i);
                events.push({
                    type: afterSweep ? 'CHOCH' : 'BOS',
                    direction: 'bullish',
                    index: i,
                    price: lastHigh.price,
                    strong: candles[i].isDisplacement || afterSweep
                });
            }

            // Bearish BOS: close below last swing low
            if (candles[i].close < lastLow.price && candles[i - 1].close >= lastLow.price) {
                const afterSweep = sweeps.some(s => s.type === 'bearish_sweep' && s.index >= i - 10 && s.index < i);
                events.push({
                    type: afterSweep ? 'CHOCH' : 'BOS',
                    direction: 'bearish',
                    index: i,
                    price: lastLow.price,
                    strong: candles[i].isDisplacement || afterSweep
                });
            }
        }

        return events;
    }

    // ─────────────────────────────────────────
    //  STEP 5: ORDER BLOCKS & FVGs
    // ─────────────────────────────────────────
    detectOrderBlocks(candles, structureEvents) {
        const obs = [];

        structureEvents.forEach(event => {
            // Look back up to 5 candles before the BOS/CHOCH for OB
            for (let i = event.index - 1; i >= Math.max(0, event.index - 5); i--) {
                const c = candles[i];
                if (event.direction === 'bullish' && !c.bullish) {
                    // Last bearish candle before bullish BOS = bullish OB
                    obs.push({
                        type: 'bullish',
                        top: c.open,
                        bottom: c.low,
                        index: i,
                        structureIndex: event.index,
                        structureType: event.type,
                        active: true
                    });
                    break;
                }
                if (event.direction === 'bearish' && c.bullish) {
                    // Last bullish candle before bearish BOS = bearish OB
                    obs.push({
                        type: 'bearish',
                        top: c.high,
                        bottom: c.open,
                        index: i,
                        structureIndex: event.index,
                        structureType: event.type,
                        active: true
                    });
                    break;
                }
            }
        });

        // Mark OBs as mitigated when price returns
        obs.forEach(ob => {
            for (let i = ob.structureIndex + 1; i < candles.length; i++) {
                if (ob.type === 'bullish' && candles[i].low <= ob.top) {
                    ob.mitigation = i;
                    break;
                }
                if (ob.type === 'bearish' && candles[i].high >= ob.bottom) {
                    ob.mitigation = i;
                    break;
                }
            }
        });

        return obs;
    }

    detectFVGs(candles) {
        const fvgs = [];

        for (let i = 2; i < candles.length; i++) {
            const prev2 = candles[i - 2];
            const curr = candles[i];

            // Bullish FVG: gap between candle[i-2].high and candle[i].low
            if (curr.low > prev2.high) {
                fvgs.push({
                    type: 'bullish',
                    top: curr.low,
                    bottom: prev2.high,
                    index: i - 1,
                    filled: false
                });
            }

            // Bearish FVG: gap between candle[i-2].low and candle[i].high
            if (curr.high < prev2.low) {
                fvgs.push({
                    type: 'bearish',
                    top: prev2.low,
                    bottom: curr.high,
                    index: i - 1,
                    filled: false
                });
            }
        }

        // Check if FVGs get filled
        fvgs.forEach(fvg => {
            for (let i = fvg.index + 2; i < candles.length; i++) {
                if (fvg.type === 'bullish' && candles[i].low <= fvg.bottom) { fvg.filled = true; fvg.fillIndex = i; break; }
                if (fvg.type === 'bearish' && candles[i].high >= fvg.top) { fvg.filled = true; fvg.fillIndex = i; break; }
            }
        });

        // Keep only significant ones (reasonable gap size)
        const priceRange = Math.max(...candles.map(c => c.high)) - Math.min(...candles.map(c => c.low));
        return fvgs.filter(f => (f.top - f.bottom) > priceRange * 0.001);
    }

    // ─────────────────────────────────────────
    //  PREMIUM / DISCOUNT
    // ─────────────────────────────────────────
    getPremiumDiscount(candles) {
        const high = Math.max(...candles.map(c => c.high));
        const low = Math.min(...candles.map(c => c.low));
        const mid = (high + low) / 2;
        return { high, low, mid, premium: { top: high, bottom: mid }, discount: { top: mid, bottom: low } };
    }

    // ─────────────────────────────────────────
    //  STEP 6: GENERATE TRADE SIGNALS
    // ─────────────────────────────────────────
    generateSignals(candles, analysis) {
        const { trend, swingHighs, swingLows, sweeps, structureEvents, orderBlocks, fvgs, pdLevels } = analysis;
        const signals = [];
        const lastN = 15; // look at last N candles for setups

        // Only generate signals aligned with trend
        const recentEvents = structureEvents.filter(e => e.index >= candles.length - lastN);
        const recentSweeps = sweeps.filter(s => s.index >= candles.length - lastN);

        // BUY SIGNAL: bullish CHOCH/BOS after SSL sweep, OB or FVG in discount
        if (trend === 'bullish' || trend === 'ranging') {
            const bullishCHOCH = recentEvents.find(e => e.direction === 'bullish' && e.type === 'CHOCH');
            const bullishBOS = recentEvents.find(e => e.direction === 'bullish');
            const bullishSweep = recentSweeps.find(s => s.type === 'bullish_sweep');
            const bullishOB = orderBlocks.filter(ob => ob.type === 'bullish' && !ob.mitigation && ob.top < pdLevels.mid).slice(-1)[0];
            const bullishFVG = fvgs.filter(f => f.type === 'bullish' && !f.filled && f.bottom < pdLevels.mid).slice(-1)[0];

            const hasConfirmation = bullishCHOCH || bullishBOS;
            const hasEntry = bullishOB || bullishFVG;
            const hasSweep = bullishSweep;

            if (hasConfirmation && hasEntry) {
                const entryZone = bullishOB || bullishFVG;
                const entryPrice = entryZone.type === 'bullish' ? entryZone.top : entryZone.top;
                const sl = entryZone.bottom - (entryZone.top - entryZone.bottom) * 0.2;
                const tp1 = swingHighs.length ? swingHighs[swingHighs.length - 1].price : entryPrice * 1.015;
                const tp2 = pdLevels.high;
                const rr1 = ((tp1 - entryPrice) / (entryPrice - sl)).toFixed(1);
                const rr2 = ((tp2 - entryPrice) / (entryPrice - sl)).toFixed(1);

                signals.push({
                    direction: 'buy',
                    confidence: hasSweep ? 'High' : 'Medium',
                    entry: parseFloat(entryPrice.toFixed(2)),
                    sl: parseFloat(sl.toFixed(2)),
                    tp1: parseFloat(tp1.toFixed(2)),
                    tp2: parseFloat(tp2.toFixed(2)),
                    rr1: Math.max(0.1, parseFloat(rr1)),
                    rr2: Math.max(0.1, parseFloat(rr2)),
                    entryType: bullishOB ? 'Order Block' : 'FVG',
                    reason: `${hasSweep ? 'SSL swept → ' : ''}Bullish ${hasConfirmation.type} confirmed → ${bullishOB ? 'Bullish OB' : 'Bullish FVG'} in discount zone`,
                    zoneTop: entryZone.top,
                    zoneBottom: entryZone.bottom,
                    eventIndex: hasConfirmation.index
                });
            }
        }

        // SELL SIGNAL: bearish CHOCH/BOS after BSL sweep, OB or FVG in premium
        if (trend === 'bearish' || trend === 'ranging') {
            const bearishCHOCH = recentEvents.find(e => e.direction === 'bearish' && e.type === 'CHOCH');
            const bearishBOS = recentEvents.find(e => e.direction === 'bearish');
            const bearishSweep = recentSweeps.find(s => s.type === 'bearish_sweep');
            const bearishOB = orderBlocks.filter(ob => ob.type === 'bearish' && !ob.mitigation && ob.bottom > pdLevels.mid).slice(-1)[0];
            const bearishFVG = fvgs.filter(f => f.type === 'bearish' && !f.filled && f.top > pdLevels.mid).slice(-1)[0];

            const hasConfirmation = bearishCHOCH || bearishBOS;
            const hasEntry = bearishOB || bearishFVG;
            const hasSweep = bearishSweep;

            if (hasConfirmation && hasEntry) {
                const entryZone = bearishOB || bearishFVG;
                const entryPrice = entryZone.bottom;
                const sl = entryZone.top + (entryZone.top - entryZone.bottom) * 0.2;
                const tp1 = swingLows.length ? swingLows[swingLows.length - 1].price : entryPrice * 0.985;
                const tp2 = pdLevels.low;
                const rr1 = ((entryPrice - tp1) / (sl - entryPrice)).toFixed(1);
                const rr2 = ((entryPrice - tp2) / (sl - entryPrice)).toFixed(1);

                signals.push({
                    direction: 'sell',
                    confidence: hasSweep ? 'High' : 'Medium',
                    entry: parseFloat(entryPrice.toFixed(2)),
                    sl: parseFloat(sl.toFixed(2)),
                    tp1: parseFloat(tp1.toFixed(2)),
                    tp2: parseFloat(tp2.toFixed(2)),
                    rr1: Math.max(0.1, parseFloat(rr1)),
                    rr2: Math.max(0.1, parseFloat(rr2)),
                    entryType: bearishOB ? 'Order Block' : 'FVG',
                    reason: `${hasSweep ? 'BSL swept → ' : ''}Bearish ${hasConfirmation.type} confirmed → ${bearishOB ? 'Bearish OB' : 'Bearish FVG'} in premium zone`,
                    zoneTop: entryZone.top,
                    zoneBottom: entryZone.bottom,
                    eventIndex: hasConfirmation.index
                });
            }
        }

        return signals;
    }

    // ─────────────────────────────────────────
    //  FULL ANALYSIS PIPELINE
    // ─────────────────────────────────────────
    analyze(candles) {
        const { trend, swingHighs, swingLows } = this.detectMarketStructure(candles);
        const liquidityZones = this.detectLiquidityZones(candles, swingHighs, swingLows);
        const sweeps = this.detectLiquiditySweeps(candles, liquidityZones);
        const structureEvents = this.detectCHOCHAndBOS(candles, swingHighs, swingLows, sweeps);
        const orderBlocks = this.detectOrderBlocks(candles, structureEvents);
        const fvgs = this.detectFVGs(candles);
        const pdLevels = this.getPremiumDiscount(candles);

        const analysis = { trend, swingHighs, swingLows, liquidityZones, sweeps, structureEvents, orderBlocks, fvgs, pdLevels };
        const signals = this.generateSignals(candles, analysis);

        return { ...analysis, signals };
    }
}
