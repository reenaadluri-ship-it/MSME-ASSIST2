require('dotenv').config();
const mongoose = require('mongoose');
const KnowledgeChunk = require('./backend/models/KnowledgeChunk');

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const docs = await KnowledgeChunk.aggregate([
    { $group: { _id: '$documentId', count: { $sum: 1 }, domain: { $first: '$domain' }, title: { $first: '$documentTitle' } } },
    { $sort: { count: -1 } }
  ]);
  console.log('=== Documents in MongoDB ===');
  docs.forEach(d => console.log(d._id, '|', d.count, 'chunks |', d.domain));

  const total = await KnowledgeChunk.countDocuments();
  console.log('\nTotal chunks:', total);

  // Sample PMEGP chunk
  const pmegp = await KnowledgeChunk.findOne({ documentId: 'pmegp3.pdf' }).lean();
  if (pmegp) {
    console.log('\n=== PMEGP3 sample ===');
    console.log(pmegp.text.substring(0, 300));
  }

  await mongoose.disconnect();
  process.exit(0);
}).catch(e => { console.error(e.message); process.exit(1); });
