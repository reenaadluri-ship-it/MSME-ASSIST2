const mongoose = require('mongoose');

const scrapExchangeSchema = new mongoose.Schema({
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'ScrapListing', required: true },
  exchangeRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExchangeRequest', required: true, unique: true },
  sellerBusinessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  buyerBusinessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  scrapType: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, required: true, enum: ['kg', 'tonne', 'litre', 'unit'] },
  status: { type: String, required: true, enum: ['ACTIVE', 'COMPLETED', 'CANCELLED'], default: 'ACTIVE' },
  acceptedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  cancelledAt: { type: Date, default: null }
}, { timestamps: true, versionKey: false });

scrapExchangeSchema.index({ sellerBusinessId: 1, status: 1 });
scrapExchangeSchema.index({ buyerBusinessId: 1, status: 1 });
module.exports = mongoose.model('ScrapExchange', scrapExchangeSchema);
