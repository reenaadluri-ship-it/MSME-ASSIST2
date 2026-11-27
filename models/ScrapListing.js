const mongoose = require('mongoose');

const scrapListingSchema = new mongoose.Schema({
  businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
  scrapType: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, required: true, enum: ['kg', 'tonne', 'litre', 'unit'] },
  condition: { type: String, required: true, trim: true, maxlength: 80 },
  location: { type: String, required: true, trim: true, maxlength: 160 },
  expectedPrice: { type: Number, required: true, min: 0 },
  priceUnit: { type: String, required: true, trim: true, maxlength: 40 },
  availabilityDate: { type: Date, required: true },
  status: { type: String, required: true, enum: ['AVAILABLE', 'RESERVED', 'EXCHANGED', 'CLOSED', 'CANCELLED'], default: 'AVAILABLE' }
}, { timestamps: true, versionKey: false });

scrapListingSchema.index({ status: 1, category: 1, location: 1, condition: 1 });
module.exports = mongoose.model('ScrapListing', scrapListingSchema);
