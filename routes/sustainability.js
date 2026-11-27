const express = require('express');
const mongoose = require('mongoose');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const McdmAssessment = require('../backend/models/McdmAssessment');
const RecommendationResult = require('../backend/models/RecommendationResult');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const sections = ['energy', 'production', 'water', 'waste', 'greenPractices'];
const numericFields = ['electricityConsumption', 'diesel', 'petrol', 'lpg', 'naturalGas', 'renewableElectricity', 'productionQuantity', 'revenue', 'freshwater', 'recycledWater', 'waterConsumption', 'waterDischarge', 'rainwaterHarvesting', 'totalWaste', 'recycled', 'reused', 'composted', 'landfilled', 'incinerated', 'hazardousWaste', 'nonHazardousWaste'];
const booleanFields = ['solarEnergy', 'energyEfficientEquipment', 'wasteSegregation', 'waterReuse', 'environmentalMonitoring', 'greenCertification'];

function sanitizePayload(body) {
  const result = { energy: {}, production: {}, water: {}, waste: {}, greenPractices: {} };
  for (const section of sections) {
    for (const [key, value] of Object.entries(body[section] || {})) {
      if (numericFields.includes(key)) {
        const number = Number(value);
        if (!Number.isFinite(number) || number < 0) throw Object.assign(new Error('All numeric values must be zero or greater.'), { status: 400 });
        result[section][key] = number;
      } else if (booleanFields.includes(key)) result[section][key] = Boolean(value);
    }
  }
  return result;
}
function period(req) {
  const month = Number(req.body.reportingMonth);
  const year = Number(req.body.reportingYear);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2200) throw Object.assign(new Error('Choose a valid reporting month and year.'), { status: 400 });
  return { reportingMonth: month, reportingYear: year };
}

router.get('/', async (req, res, next) => { try { res.json({ records: await SustainabilityRecord.find({ businessId: req.businessId }).sort({ reportingYear: -1, reportingMonth: -1 }) }); } catch (error) { next(error); } });
router.get('/:id', async (req, res, next) => { try { const record = await SustainabilityRecord.findOne({ _id: req.params.id, businessId: req.businessId }); if (!record) return res.status(404).json({ message: 'Record not found.' }); res.json({ record }); } catch (error) { next(error); } });
router.post('/', async (req, res, next) => {
  try {
    const data = { ...period(req), ...sanitizePayload(req.body), businessId: req.businessId };
    const record = await SustainabilityRecord.create(data);
    res.status(201).json({ record, message: 'Sustainability data saved successfully.' });
  } catch (error) { if (error.code === 11000) return res.status(409).json({ message: 'This reporting month already exists. Open it to edit the existing record.' }); next(error); }
});
router.put('/:id', async (req, res, next) => {
  try {
    const data = { ...period(req), ...sanitizePayload(req.body) };
    const record = await SustainabilityRecord.findOneAndUpdate({ _id: req.params.id, businessId: req.businessId }, data, { new: true, runValidators: true });
    if (!record) return res.status(404).json({ message: 'Record not found.' });
    res.json({ record, message: 'Sustainability data updated successfully.' });
  } catch (error) { if (error.code === 11000) return res.status(409).json({ message: 'Another record already exists for this reporting month.' }); next(error); }
});
router.delete('/:id', async (req, res, next) => {
  let session;
  try {
    session = await mongoose.startSession();
    let deleted = false;
    await session.withTransaction(async () => {
      const record = await SustainabilityRecord.findOne({ _id: req.params.id, businessId: req.businessId }).session(session);
      if (!record) return;

      const assessments = await SustainabilityAssessment.find({
        _id: { $exists: true },
        businessId: req.businessId,
        sustainabilityRecordId: record._id
      }).select('_id').session(session).lean();
      const assessmentIds = assessments.map((assessment) => assessment._id);

      await RecommendationResult.deleteMany({
        businessId: req.businessId,
        sustainabilityRecordId: record._id
      }).session(session);
      await McdmAssessment.deleteMany({
        businessId: req.businessId,
        sustainabilityRecordId: record._id,
        ...(assessmentIds.length ? { sustainabilityAssessmentId: { $in: assessmentIds } } : {})
      }).session(session);
      await SustainabilityAssessment.deleteMany({
        businessId: req.businessId,
        sustainabilityRecordId: record._id
      }).session(session);
      await SustainabilityRecord.deleteOne({ _id: record._id, businessId: req.businessId }).session(session);
      deleted = true;
    });

    if (!deleted) return res.status(404).json({ message: 'Record not found.' });
    res.json({ message: 'Sustainability period and related assessment results deleted.' });
  } catch (error) {
    next(error);
  } finally {
    if (session) await session.endSession();
  }
});
module.exports = router;
