const KNOWLEDGE_CATALOG = [
  {
    documentTitle: 'MSME Sustainable (ZED) Certification Official Portal',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'MSME-ZED',
    source: 'https://zed.msme.gov.in/',
    section: 'Official portal',
    text: 'The MSME Sustainable (ZED) certification portal is an official source for current information about the ZED framework, certification process, and related MSME sustainability support. Users should verify current criteria and application instructions on the portal.'
  },
  {
    documentTitle: 'PMEGP — Prime Minister Employment Generation Programme',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'PMEGP',
    source: 'https://www.kviconline.gov.in/pmegpeportal/',
    section: 'Scheme overview',
    text: 'PMEGP stands for Prime Minister Employment Generation Programme. It is a central government credit-linked subsidy scheme implemented by the Khadi and Village Industries Commission (KVIC). PMEGP provides financial assistance to new micro enterprises in the non-farm sector. The scheme gives a government subsidy (called Margin Money) of 15% to 35% of the project cost depending on the category and location. General category applicants in urban areas get 15% subsidy and in rural areas 25%. SC/ST/Women/PwD/Minorities/OBC applicants get 25% in urban and 35% in rural areas. The applicant must contribute 5% to 10% of project cost as own contribution. The balance is financed through bank loans. Maximum project cost is Rs. 50 lakhs for manufacturing sector and Rs. 20 lakhs for service sector. The applicant must be above 18 years of age. Only new units are eligible — existing businesses already availing government subsidy are not eligible. Required documents include project report, identity proof, address proof, caste certificate if applicable, and Udyam registration. Applications are submitted online through the KVIC PMEGP portal.'
  },
  {
    documentTitle: 'PMEGP Eligibility and Benefits',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'PMEGP',
    source: 'https://www.kviconline.gov.in/pmegpeportal/',
    section: 'Eligibility criteria',
    text: 'PMEGP eligibility criteria: Any individual above 18 years of age can apply. For projects above Rs. 10 lakhs in manufacturing and above Rs. 5 lakhs in service sector, the applicant must have passed 8th standard. The business must be a new unit. Existing units and units that have already availed government subsidy under PMRY, REGP or any other central/state government scheme are not eligible. Self Help Groups, institutions registered under Societies Registration Act 1860, production co-operative societies, and charitable trusts are also eligible. The implementing agencies are KVIC, State KVIB, and District Industries Centres (DIC). The subsidy is released through the bank after the unit starts production. The implementing agency verifies the unit and releases the margin money subsidy directly to the bank account.'
  },
  {
    documentTitle: 'CGTMSE — Credit Guarantee Fund Trust for Micro and Small Enterprises',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'CGTMSE',
    source: 'https://www.cgtmse.in/',
    section: 'Scheme overview',
    text: 'CGTMSE provides collateral-free credit guarantee coverage to Micro and Small Enterprises. The scheme enables MSEs to obtain loans without third-party guarantee or collateral security from banks and NBFCs. The guarantee covers up to 85% of the credit facility for micro enterprises. Eligible credit facilities: term loans, working capital loans, composite loans. Maximum credit facility covered is Rs. 500 lakhs. The member lending institutions include scheduled commercial banks, regional rural banks, and NBFCs. The enterprise must have Udyam registration. Both new and existing businesses are eligible. The lending institution applies for guarantee cover on behalf of the borrower.'
  },
  {
    documentTitle: 'MSME ZED Certification Benefits and Process',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'MSME-ZED',
    source: 'https://zed.msme.gov.in/',
    section: 'Certification details',
    text: 'ZED Certification stands for Zero Defect Zero Effect. It is a quality and sustainability certification for MSMEs administered by the Ministry of MSME through the Quality Council of India. The certification assesses MSMEs on quality, energy efficiency, environment, and sustainability parameters. There are three levels: Bronze, Silver, and Gold. MSMEs with Udyam registration can apply. The certification helps MSMEs improve quality practices, reduce waste, and enhance competitiveness. Financial support is available for assessment and certification fees. The scheme promotes zero defect manufacturing and zero effect on environment.'
  },
  {
    documentTitle: 'Startup India DPIIT Recognition',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'STARTUP-INDIA-DPIIT',
    source: 'https://www.startupindia.gov.in/',
    section: 'Recognition benefits',
    text: 'Startup India DPIIT Recognition provides benefits including tax exemptions under Section 80-IAC, exemption from angel tax under Section 56(2)(viib), self-certification under 6 labour and 3 environmental laws, fast-track patent application with 80% rebate on patent fees, access to Fund of Funds managed by SIDBI, and easier public procurement norms. Eligible entities are Private Limited Companies, LLPs, or Registered Partnership Firms incorporated less than 10 years ago with annual turnover not exceeding Rs. 100 crore. The entity must work towards innovation, development, or improvement of products or processes.'
  },
  {
    documentTitle: 'MSME CHAMPIONS Support Platform',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'MSME-CHAMPIONS',
    source: 'https://champions.gov.in/',
    section: 'Official portal',
    text: 'The MSME CHAMPIONS portal is an official single-window system for grievance resolution and support facilitation for MSMEs. It helps resolve issues related to credit, raw materials, labour, permissions and technology. All MSMEs can access this portal for support. CHAMPIONS stands for Creating and Harmonising Avenues for MSME Promotion through National System.'
  },
  {
    documentTitle: 'Official PMEGP Portal',
    category: 'government_schemes',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    schemeId: 'PMEGP',
    source: 'https://www.kviconline.gov.in/pmegpeportal/',
    section: 'Official portal',
    text: 'The PMEGP portal is the official online application system for the Prime Minister Employment Generation Programme. Applications must be submitted online. The portal allows applicants to fill the application form, upload documents, and track application status. After submission, the application is forwarded to the implementing agency (KVIC/KVIB/DIC) for verification. The implementing agency forwards approved applications to banks. Banks sanction the loan and the subsidy is released after the unit starts operations.'
  },
  {
    documentTitle: 'MSMEAssist Sustainability Guidance',
    category: 'sustainability',
    domain: 'sustainability',
    pipeline: 'sustainability_guidance',
    source: 'internal://msmeassist/rule-based-guidance',
    section: 'Grounded application guidance',
    text: 'Sustainability priorities in MSMEAssist are based on the stored Module 2 assessment and Module 3 decision-support result. Recommendations are rule-based actions and do not guarantee savings, eligibility, or a particular environmental outcome.'
  },
  {
    documentTitle: 'MSMEAssist Energy Guidance',
    category: 'energy',
    domain: 'sustainability',
    pipeline: 'sustainability_guidance',
    source: 'internal://msmeassist/energy-guidance',
    section: 'Energy improvement',
    text: 'Energy-efficiency actions may include equipment assessment, maintenance, monitoring, and production-process review. Renewable-energy options should be evaluated for technical and financial suitability. Installing solar panels can reduce electricity costs and improve sustainability scores. Energy intensity is calculated as total energy in kWh divided by production quantity.'
  },
  {
    documentTitle: 'MSMEAssist Waste Guidance',
    category: 'waste',
    domain: 'sustainability',
    pipeline: 'sustainability_guidance',
    source: 'internal://msmeassist/waste-guidance',
    section: 'Waste improvement',
    text: 'Waste improvement can begin with source segregation, tracking of waste streams, reuse, recycling, composting where appropriate, and verification of recovery partners. Waste diversion rate is the percentage of waste diverted from landfill through recycling, reuse, and composting. A higher diversion rate indicates better waste management performance.'
  },
  {
    documentTitle: 'MSMEAssist Water Guidance',
    category: 'water',
    domain: 'sustainability',
    pipeline: 'sustainability_guidance',
    source: 'internal://msmeassist/water-guidance',
    section: 'Water improvement',
    text: 'Water-efficiency actions may include leak detection, metering, process review, water-efficient equipment, reuse assessment, and rainwater-harvesting feasibility. Water reuse rate is the percentage of recycled water in total water input. A higher reuse rate reduces freshwater dependency and improves sustainability performance.'
  }
];

module.exports = { KNOWLEDGE_CATALOG };
