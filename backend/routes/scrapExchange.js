const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const {
  createListing,
  browseListings,
  myListings,
  getListing,
  updateListing,
  closeListing,
  createRequest,
  receivedRequests,
  sentRequests,
  acceptRequest,
  rejectRequest,
  cancelRequest,
  completeExchange,
  cancelExchange,
  history
} = require('../controllers/scrapExchangeController');

const router = express.Router();
router.use(requireAuth);

router.post('/listings', createListing);
router.get('/listings', browseListings);
router.get('/listings/:id', getListing);
router.put('/listings/:id', updateListing);
router.delete('/listings/:id', closeListing);
router.post('/listings/:id/requests', createRequest);
router.get('/my-listings', myListings);
router.get('/requests/received', receivedRequests);
router.get('/requests/sent', sentRequests);
router.patch('/requests/:id/accept', acceptRequest);
router.patch('/requests/:id/reject', rejectRequest);
router.patch('/requests/:id/cancel', cancelRequest);
router.post('/exchanges/:id/complete', completeExchange);
router.post('/exchanges/:id/cancel', cancelExchange);
router.get('/history', history);

module.exports = router;
