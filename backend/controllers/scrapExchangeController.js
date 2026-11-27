const ScrapListing = require('../../models/ScrapListing');
const ExchangeRequest = require('../../models/ExchangeRequest');
const ScrapExchange = require('../../models/ScrapExchange');

const units = ['kg', 'tonne', 'litre', 'unit'];
const statuses = ['AVAILABLE', 'RESERVED', 'EXCHANGED', 'CLOSED', 'CANCELLED'];

function domainError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

function text(value, field, maxLength, required = true) {
  const valueText = String(value ?? '').trim();
  if (required && !valueText) throw domainError(400, `${field.toUpperCase()}_REQUIRED`, `${field} is required.`);
  if (valueText.length > maxLength) throw domainError(400, `${field.toUpperCase()}_TOO_LONG`, `${field} is too long.`);
  return valueText;
}

function positiveNumber(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw domainError(400, `${field.toUpperCase()}_INVALID`, `${field} must be greater than zero.`);
  return number;
}

function nonNegativeNumber(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw domainError(400, `${field.toUpperCase()}_INVALID`, `${field} cannot be negative.`);
  return number;
}

function listingPayload(body) {
  const availabilityDate = new Date(body.availabilityDate);
  if (!body.availabilityDate || Number.isNaN(availabilityDate.getTime())) throw domainError(400, 'AVAILABILITY_DATE_INVALID', 'Enter a valid availability date.');
  const unit = String(body.unit || '').toLowerCase();
  if (!units.includes(unit)) throw domainError(400, 'UNIT_INVALID', 'Choose a valid quantity unit.');
  return {
    scrapType: text(body.scrapType, 'scrapType', 120),
    category: text(body.category, 'category', 80),
    description: text(body.description, 'description', 1000),
    quantity: positiveNumber(body.quantity, 'quantity'),
    unit,
    condition: text(body.condition, 'condition', 80),
    location: text(body.location, 'location', 160),
    expectedPrice: nonNegativeNumber(body.expectedPrice, 'expectedPrice'),
    priceUnit: text(body.priceUnit, 'priceUnit', 40),
    availabilityDate
  };
}

function listFilters(query, businessId) {
  // Escape regex special characters to prevent ReDoS via query parameters
  const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').trim().slice(0, 100);
  const filter = { status: query.status || 'AVAILABLE', ...(query.includeOwn === 'true' ? {} : { businessId: { $ne: businessId } }) };
  for (const field of ['scrapType', 'category', 'location', 'condition']) {
    if (query[field]) filter[field] = { $regex: escapeRegex(query[field]), $options: 'i' };
  }
  if (query.minQuantity !== undefined) filter.quantity = { ...(filter.quantity || {}), $gte: nonNegativeNumber(query.minQuantity, 'minQuantity') };
  if (query.maxQuantity !== undefined) filter.quantity = { ...(filter.quantity || {}), $lte: nonNegativeNumber(query.maxQuantity, 'maxQuantity') };
  if (!statuses.includes(filter.status)) throw domainError(400, 'STATUS_INVALID', 'Choose a valid listing status.');
  return filter;
}

async function createListing(req, res, next) {
  try { return res.status(201).json({ listing: await ScrapListing.create({ ...listingPayload(req.body), businessId: req.businessId }), message: 'Scrap listing created.' }); } catch (error) { return next(error); }
}

async function browseListings(req, res, next) {
  try { return res.json({ listings: await ScrapListing.find(listFilters(req.query, req.businessId)).sort({ createdAt: -1 }).lean() }); } catch (error) { return next(error); }
}

async function myListings(req, res, next) {
  try { return res.json({ listings: await ScrapListing.find({ businessId: req.businessId }).sort({ createdAt: -1 }).lean() }); } catch (error) { return next(error); }
}

async function getListing(req, res, next) {
  try {
    const listing = await ScrapListing.findOne({ _id: req.params.id, $or: [{ businessId: req.businessId }, { status: 'AVAILABLE' }] }).lean();
    if (!listing) return res.status(404).json({ message: 'Scrap listing not found.' });
    return res.json({ listing });
  } catch (error) { return next(error); }
}

async function updateListing(req, res, next) {
  try {
    const listing = await ScrapListing.findOneAndUpdate({ _id: req.params.id, businessId: req.businessId, status: { $in: ['AVAILABLE', 'CLOSED'] } }, listingPayload(req.body), { new: true, runValidators: true });
    if (!listing) return res.status(404).json({ message: 'Editable scrap listing not found.' });
    return res.json({ listing, message: 'Scrap listing updated.' });
  } catch (error) { return next(error); }
}

async function closeListing(req, res, next) {
  try {
    const listing = await ScrapListing.findOneAndUpdate({ _id: req.params.id, businessId: req.businessId, status: { $in: ['AVAILABLE', 'CLOSED'] } }, { $set: { status: 'CLOSED' } }, { new: true, runValidators: true });
    if (!listing) return res.status(404).json({ message: 'Open scrap listing not found.' });
    return res.json({ listing, message: 'Scrap listing closed.' });
  } catch (error) { return next(error); }
}

async function createRequest(req, res, next) {
  try {
    const listing = await ScrapListing.findOne({ _id: req.params.id, status: 'AVAILABLE' }).lean();
    if (!listing) return res.status(404).json({ message: 'Available scrap listing not found.' });
    if (String(listing.businessId) === String(req.businessId)) throw domainError(403, 'OWNER_REQUEST_FORBIDDEN', 'You cannot request your own listing.');
    const requestedQuantity = positiveNumber(req.body.requestedQuantity, 'requestedQuantity');
    if (requestedQuantity > listing.quantity) throw domainError(422, 'QUANTITY_EXCEEDS_AVAILABLE', 'Requested quantity exceeds available quantity.');
    const request = await ExchangeRequest.create({ listingId: listing._id, requesterBusinessId: req.businessId, ownerBusinessId: listing.businessId, requestedQuantity, message: text(req.body.message, 'message', 1000, false) });
    return res.status(201).json({ request, message: 'Exchange request sent.' });
  } catch (error) { if (error.code === 11000) return res.status(409).json({ message: 'An active request already exists for this listing.' }); return next(error); }
}

async function receivedRequests(req, res, next) {
  try { return res.json({ requests: await ExchangeRequest.find({ ownerBusinessId: req.businessId }).sort({ createdAt: -1 }).lean() }); } catch (error) { return next(error); }
}

async function sentRequests(req, res, next) {
  try { return res.json({ requests: await ExchangeRequest.find({ requesterBusinessId: req.businessId }).sort({ createdAt: -1 }).lean() }); } catch (error) { return next(error); }
}

async function acceptRequest(req, res, next) {
  let request;
  let listing;
  try {
    request = await ExchangeRequest.findOneAndUpdate({ _id: req.params.id, ownerBusinessId: req.businessId, status: 'PENDING' }, { $set: { status: 'ACCEPTED' } }, { new: true });
    if (!request) return res.status(404).json({ message: 'Pending received request not found.' });
    listing = await ScrapListing.findOneAndUpdate({ _id: request.listingId, businessId: req.businessId, status: 'AVAILABLE', quantity: { $gte: request.requestedQuantity } }, { $inc: { quantity: -request.requestedQuantity } }, { new: true });
    if (!listing) throw domainError(409, 'LISTING_UNAVAILABLE', 'The listing no longer has enough available quantity.');
    if (listing.quantity === 0) await ScrapListing.updateOne({ _id: listing._id, businessId: req.businessId }, { $set: { status: 'EXCHANGED' } });
    const exchange = await ScrapExchange.create({ listingId: listing._id, exchangeRequestId: request._id, sellerBusinessId: request.ownerBusinessId, buyerBusinessId: request.requesterBusinessId, scrapType: listing.scrapType, quantity: request.requestedQuantity, unit: listing.unit });
    return res.status(201).json({ request, exchange, message: 'Exchange request accepted.' });
  } catch (error) {
    if (request) {
      await ExchangeRequest.updateOne({ _id: request._id, status: 'ACCEPTED' }, { $set: { status: 'PENDING' } }).catch(() => {});
      if (listing) await ScrapListing.updateOne({ _id: listing._id }, { $inc: { quantity: request.requestedQuantity }, $set: { status: 'AVAILABLE' } }).catch(() => {});
    }
    return next(error);
  }
}

async function rejectRequest(req, res, next) {
  try {
    const request = await ExchangeRequest.findOneAndUpdate({ _id: req.params.id, ownerBusinessId: req.businessId, status: 'PENDING' }, { $set: { status: 'REJECTED' } }, { new: true });
    if (!request) return res.status(404).json({ message: 'Pending received request not found.' });
    return res.json({ request, message: 'Exchange request rejected.' });
  } catch (error) { return next(error); }
}

async function cancelRequest(req, res, next) {
  try {
    const request = await ExchangeRequest.findOneAndUpdate({ _id: req.params.id, requesterBusinessId: req.businessId, status: 'PENDING' }, { $set: { status: 'CANCELLED' } }, { new: true });
    if (!request) return res.status(404).json({ message: 'Cancellable sent request not found.' });
    return res.json({ request, message: 'Exchange request cancelled.' });
  } catch (error) { return next(error); }
}

async function completeExchange(req, res, next) {
  try {
    const exchange = await ScrapExchange.findOneAndUpdate({ _id: req.params.id, $or: [{ sellerBusinessId: req.businessId }, { buyerBusinessId: req.businessId }], status: 'ACTIVE' }, { $set: { status: 'COMPLETED', completedAt: new Date() } }, { new: true });
    if (!exchange) return res.status(404).json({ message: 'Active exchange not found.' });
    return res.json({ exchange, message: 'Exchange marked as completed.' });
  } catch (error) { return next(error); }
}

async function cancelExchange(req, res, next) {
  try {
    const exchange = await ScrapExchange.findOneAndUpdate({ _id: req.params.id, $or: [{ sellerBusinessId: req.businessId }, { buyerBusinessId: req.businessId }], status: 'ACTIVE' }, { $set: { status: 'CANCELLED', cancelledAt: new Date() } }, { new: true });
    if (!exchange) return res.status(404).json({ message: 'Active exchange not found.' });
    return res.json({ exchange, message: 'Exchange cancelled.' });
  } catch (error) { return next(error); }
}

async function history(req, res, next) {
  try { return res.json({ exchanges: await ScrapExchange.find({ $or: [{ sellerBusinessId: req.businessId }, { buyerBusinessId: req.businessId }] }).sort({ createdAt: -1 }).lean() }); } catch (error) { return next(error); }
}

module.exports = { createListing, browseListings, myListings, getListing, updateListing, closeListing, createRequest, receivedRequests, sentRequests, acceptRequest, rejectRequest, cancelRequest, completeExchange, cancelExchange, history, listingPayload, listFilters };
