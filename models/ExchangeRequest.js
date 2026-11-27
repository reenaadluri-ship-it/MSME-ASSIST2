const mongoose = require('mongoose');

const exchangeRequestSchema = new mongoose.Schema({
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'ScrapListing', required: true },
  requesterBusinessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  ownerBusinessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  requestedQuantity: { type: Number, required: true, min: 0 },
  message: { type: String, trim: true, maxlength: 1000, default: '' },
  status: { type: String, required: true, enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'], default: 'PENDING' }
}, { timestamps: true, versionKey: false });

exchangeRequestSchema.index({ listingId: 1, requesterBusinessId: 1 }, { unique: true, partialFilterExpression: { status: 'PENDING' } });
exchangeRequestSchema.index({ ownerBusinessId: 1, status: 1 });
exchangeRequestSchema.index({ requesterBusinessId: 1, status: 1 });
module.exports = mongoose.model('ExchangeRequest', exchangeRequestSchema);
