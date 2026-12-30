const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 4000;
const MONGO_URI = "mongodb+srv://netis-router:opOIEqVWrSvV7YSJ@simplecrud.h04rjld.mongodb.net/netis_wf2409e?retryWrites=true&w=majority";
const SECRET_TOKEN = "iamrahatbro24";

app.use(cors());
app.use(express.json());

const verifySecret = (req, res, next) => {
    const token = req.headers['x-netis-secret'];
    if (token === SECRET_TOKEN) {
        next();
    } else {
        res.status(403).json({ success: false, error: 'Access Denied: Unauthorized' });
    }
};

// 1. Time-series stats log with TTL index (auto-delete after 30 days)
const routerStatsSchema = new mongoose.Schema({
    timestamp: { type: Date, default: Date.now, expires: '30d' },
    downloadGB: Number,
    uploadGB: Number,
    totalGB: Number,
    dailyUsageGB: Number,
    monthlyUsageGB: Number,
    downloadSpeed: Number,
    uploadSpeed: Number,
    devices: Array
});
const RouterStats = mongoose.model('RouterStats', routerStatsSchema);

// 2. Persistent Summary Model (Never deleted, holds true cumulative monthly/daily totals)
const routerSummarySchema = new mongoose.Schema({
    id: { type: String, default: 'main_summary', unique: true },
    downloadGB: { type: Number, default: 0 },
    uploadGB: { type: Number, default: 0 },
    totalGB: { type: Number, default: 0 },
    dailyUsageGB: { type: Number, default: 0 },
    monthlyUsageGB: { type: Number, default: 0 },
    lastRxBytes: { type: Number, default: 0 },
    lastTxBytes: { type: Number, default: 0 },
    lastUpdate: { type: Date, default: Date.now }
});
const RouterSummary = mongoose.model('RouterSummary', routerSummarySchema);

mongoose.connect(MONGO_URI)
    .then(() => console.log('Connected to MongoDB Atlas (netis_wf2409e) with TTL & Summary support!'))
    .catch(err => console.error('MongoDB connection error:', err));

app.get('/', (req, res) => {
    res.json({ success: true, message: 'Netis Secure Server Running with TTL & Summary', database: 'netis_wf2409e' });
});

// POST router stats: Server calculates delta, updates persistent summary, and saves time-series log
app.post('/api/router-stats', verifySecret, async (req, res) => {
    try {
        const { downloadGB, uploadGB, totalGB, dailyUsageGB, monthlyUsageGB, downloadSpeed, uploadSpeed, devices, rxBytes, txBytes } = req.body;

        let summary = await RouterSummary.findOne({ id: 'main_summary' });
        if (!summary) {
            summary = new RouterSummary({ id: 'main_summary' });
        }

        const currentRx = rxBytes || (downloadGB * 1024 * 1024 * 1024);
        const currentTx = txBytes || (uploadGB * 1024 * 1024 * 1024);

        if (summary.lastRxBytes > 0 && currentRx >= summary.lastRxBytes) {
            const rxDelta = currentRx - summary.lastRxBytes;
            const txDelta = currentTx - summary.lastTxBytes;

            const rxDeltaGB = rxDelta / (1024 ** 3);
            const txDeltaGB = txDelta / (1024 ** 3);

            summary.downloadGB += rxDeltaGB;
            summary.uploadGB += txDeltaGB;
            summary.totalGB = summary.downloadGB + summary.uploadGB;
            summary.monthlyUsageGB = summary.totalGB;
            summary.dailyUsageGB += (rxDeltaGB + txDeltaGB);
        } else {
            summary.downloadGB = downloadGB || summary.downloadGB;
            summary.uploadGB = uploadGB || summary.uploadGB;
            summary.totalGB = totalGB || summary.totalGB;
            summary.monthlyUsageGB = monthlyUsageGB || summary.monthlyUsageGB;
            summary.dailyUsageGB = dailyUsageGB || summary.dailyUsageGB;
        }

        summary.lastRxBytes = currentRx;
        summary.lastTxBytes = currentTx;
        summary.lastUpdate = new Date();
        await summary.save();

        const newStats = new RouterStats({
            downloadGB: summary.downloadGB,
            uploadGB: summary.uploadGB,
            totalGB: summary.totalGB,
            dailyUsageGB: summary.dailyUsageGB,
            monthlyUsageGB: summary.monthlyUsageGB,
            downloadSpeed,
            uploadSpeed,
            devices
        });
        await newStats.save();

        res.status(201).json({ success: true, summary, message: 'Stats processed and saved with summary & TTL' });
    } catch (error) {
        console.error('Failed to process stats:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// GET router stats: returns persistent summary (monthly totals) + latest stats
app.get('/api/router-stats', verifySecret, async (req, res) => {
    try {
        let summary = await RouterSummary.findOne({ id: 'main_summary' });
        if (!summary) {
            summary = { downloadGB: 0, uploadGB: 0, totalGB: 0, dailyUsageGB: 0, monthlyUsageGB: 0 };
        }
        const latestStats = await RouterStats.findOne().sort({ timestamp: -1 });

        res.json({
            success: true,
            data: {
                usage: {
                    downloadGB: Number((summary.downloadGB || 0).toFixed(2)),
                    uploadGB: Number((summary.uploadGB || 0).toFixed(2)),
                    totalGB: Number((summary.totalGB || 0).toFixed(2)),
                    dailyUsageGB: Number((summary.dailyUsageGB || 0).toFixed(2)),
                    monthlyUsageGB: Number((summary.monthlyUsageGB || 0).toFixed(2))
                },
                devices: latestStats ? latestStats.devices : [],
                downloadSpeed: latestStats ? latestStats.downloadSpeed : 0,
                uploadSpeed: latestStats ? latestStats.uploadSpeed : 0
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Netis Server running on port ${PORT}`);
});
