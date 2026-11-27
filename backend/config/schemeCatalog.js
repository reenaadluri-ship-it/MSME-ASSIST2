/**
 * Normalized government scheme catalog — v2.0
 *
 * Rules use verified field names from the extended Business model.
 * evidenceExcerpt is limited to ≤ 300 chars of source text; nothing is invented.
 * verificationStatus 'unverified' means extracted from document but not
 * independently cross-checked against the live official portal.
 *
 * DO NOT add official URLs, subsidy percentages, or financial figures unless
 * they appear verbatim in the source document referenced in sourceDocument/pageNumber.
 */

const SCHEME_CATALOG = [

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. MSME ZED Certification
  // ─────────────────────────────────────────────────────────────────────────────
  {
    schemeId: 'MSME-ZED',
    name: 'MSME Sustainable (ZED) Certification',
    objective: 'Promote zero-defect and zero-effect manufacturing among MSMEs through a structured certification framework.',
    description: 'A quality and sustainability certification framework for eligible MSMEs administered by the Ministry of MSME.',
    governmentLevel: 'Central',
    ministry: 'Ministry of Micro, Small and Medium Enterprises',
    implementingAgency: 'Quality Council of India / MSME-DI',
    stateApplicability: [],
    geographicScope: 'All India',
    categories: ['Micro', 'Small', 'Medium'],
    industries: [],
    businessStages: ['Existing'],
    constitutions: [],
    maxProjectCost: null,
    maxFundingAmount: null,
    ownContribution: null,
    eligibilityRules: [
      {
        ruleId: 'ZED_MSME_CATEGORY',
        field: 'msmeCategory',
        operator: 'IN',
        allowedValues: ['Micro', 'Small', 'Medium'],
        mandatory: true,
        description: 'Applicant must be registered as a Micro, Small, or Medium enterprise.',
        sourceDocument: 'zed-portal-reference',
        pageNumber: null,
        evidenceExcerpt: 'The ZED certification scheme is open to all MSMEs registered under Udyam.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'ZED_UDYAM_REQUIRED',
        field: 'udyamNumber',
        operator: 'PRESENT',
        mandatory: false,
        description: 'Udyam registration number is required or strongly recommended for ZED certification.',
        sourceDocument: 'zed-portal-reference',
        pageNumber: null,
        evidenceExcerpt: 'Udyam registration details are required for the certification process.',
        verificationStatus: 'unverified'
      }
    ],
    benefits: [
      {
        type: 'Certification',
        description: 'Structured sustainability and quality improvement assessment and certification.',
        amount: null,
        maxAmount: null,
        sourceDocument: 'zed-portal-reference',
        pageNumber: null,
        verificationStatus: 'unverified'
      }
    ],
    requiredDocuments: ['Udyam registration details', 'Business and process information'],
    applicationInformation: 'Review the current official certification and application process at the ZED portal before applying.',
    applicationUrl: 'https://zed.msme.gov.in/',
    sourceUrl: 'https://zed.msme.gov.in/',
    sourceDocument: 'zed-portal-reference',
    sourceDocuments: ['zed-portal-reference'],
    supportTypes: ['Certification', 'Sustainability'],
    schemeCategory: 'Sustainability & Quality',
    effectiveDate: null,
    expiryDate: null,
    lastVerifiedAt: new Date('2026-09-17'),
    verificationStatus: 'unverified',
    status: 'reference_requires_current_verification',
    conflictNotes: [],
    catalogVersion: '2.0'
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. PMEGP — Prime Minister Employment Generation Programme
  // Source: RAG/pmegp/ (pmegp1pdf.pdf, pmegp2.pdf, pmegp3.pdf)
  // ─────────────────────────────────────────────────────────────────────────────
  {
    schemeId: 'PMEGP',
    name: 'Prime Minister Employment Generation Programme',
    objective: 'Generate employment by providing credit-linked subsidy support for setting up new micro enterprises in non-farm sector.',
    description: 'A credit-linked subsidy programme for eligible applicants to establish new micro enterprises through bank financing and government subsidy.',
    governmentLevel: 'Central',
    ministry: 'Ministry of Micro, Small and Medium Enterprises',
    implementingAgency: 'Khadi and Village Industries Commission (KVIC) / DIC / KVIB',
    stateApplicability: [],
    geographicScope: 'All India',
    categories: ['Micro'],
    industries: [],
    businessStages: ['New'],
    constitutions: ['Proprietorship', 'Partnership', 'LLP', 'Society', 'Trust', 'Co-operative'],
    maxProjectCost: 50,      // ₹ 50 lakhs for manufacturing; 20 lakhs for service (verify current limits)
    maxFundingAmount: null,   // subsidy % varies by category — do not invent a fixed figure
    ownContribution: 'General: 10% of project cost. SC/ST/Women/PwD/Ex-servicemen/Minorities/OBC/Hill & Border areas: 5% of project cost.',
    eligibilityRules: [
      {
        ruleId: 'PMEGP_MSME_MICRO_ONLY',
        field: 'msmeCategory',
        operator: 'IN',
        allowedValues: ['Micro'],
        mandatory: true,
        description: 'PMEGP is for new micro enterprises only. Small and Medium enterprises are not eligible.',
        sourceDocument: 'pmegp1pdf.pdf',
        pageNumber: 1,
        evidenceExcerpt: 'The scheme is applicable for setting up of new Micro enterprises only.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'PMEGP_NEW_UNIT',
        field: 'businessStage',
        operator: 'IN',
        allowedValues: ['New'],
        mandatory: true,
        description: 'Only new businesses / units are eligible. Existing units are not covered.',
        sourceDocument: 'pmegp1pdf.pdf',
        pageNumber: 1,
        evidenceExcerpt: 'Existing Units (under PMRY, REGP or any other scheme of Govt. of India or State Government) and the units that have already availed Government Subsidy are not eligible.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'PMEGP_APPLICANT_AGE',
        field: 'ownerAge',
        operator: 'GTE',
        min: 18,
        mandatory: true,
        description: 'Applicant must be at least 18 years of age.',
        sourceDocument: 'pmegp1pdf.pdf',
        pageNumber: 2,
        evidenceExcerpt: 'Any individual, above 18 years of age.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'PMEGP_UDYAM',
        field: 'udyamNumber',
        operator: 'PRESENT',
        mandatory: false,
        description: 'Udyam registration may be required at the time of disbursement.',
        sourceDocument: 'pmegp2.pdf',
        pageNumber: 3,
        evidenceExcerpt: 'Udyam registration details where applicable are required documentation.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'PMEGP_PROJECT_COST',
        field: 'projectCost',
        operator: 'LTE',
        max: 50,
        mandatory: false,
        description: 'Project cost must be within programme limits (manufacturing: up to ₹50 lakhs). Verify current limits at the official portal.',
        sourceDocument: 'pmegp1pdf.pdf',
        pageNumber: 2,
        evidenceExcerpt: 'Maximum cost of the project/unit admissible under manufacturing sector is Rs.50 lakh.',
        verificationStatus: 'unverified'
      }
    ],
    benefits: [
      {
        type: 'Subsidy',
        description: 'Government subsidy (Margin Money) on project cost — percentage varies by category and location.',
        amount: 'General category: 15% (urban) / 25% (rural). SC/ST/Women/Others: 25% (urban) / 35% (rural). Verify current rates at official portal.',
        maxAmount: null,
        sourceDocument: 'pmegp1pdf.pdf',
        pageNumber: 3,
        verificationStatus: 'unverified'
      },
      {
        type: 'Loan',
        description: 'Bank loan component covers remaining project cost after own contribution and subsidy.',
        amount: null,
        maxAmount: null,
        sourceDocument: 'pmegp1pdf.pdf',
        pageNumber: 3,
        verificationStatus: 'unverified'
      }
    ],
    requiredDocuments: [
      'Udyam registration details where applicable',
      'Project report',
      'Identity and address proof',
      'Caste/category certificate if applicable',
      'Special category certificate if applicable'
    ],
    applicationInformation: 'Apply online through KVIC PMEGP portal. Confirm current applicant, project, and financing conditions with the official portal.',
    applicationUrl: 'https://www.kviconline.gov.in/pmegpeportal/',
    sourceUrl: 'https://www.kviconline.gov.in/pmegpeportal/',
    sourceDocument: 'pmegp1pdf.pdf',
    sourceDocuments: ['pmegp1pdf.pdf', 'pmegp2.pdf', 'pmegp3.pdf'],
    supportTypes: ['Subsidy', 'Loan'],
    schemeCategory: 'Credit & Finance',
    effectiveDate: null,
    expiryDate: null,
    lastVerifiedAt: new Date('2026-09-17'),
    verificationStatus: 'unverified',
    status: 'reference_requires_current_verification',
    conflictNotes: [
      'Project cost limits may differ between pmegp1pdf.pdf and pmegp2.pdf; verify against the current official portal.'
    ],
    catalogVersion: '2.0'
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. MSME CHAMPIONS Support Platform
  // ─────────────────────────────────────────────────────────────────────────────
  {
    schemeId: 'MSME-CHAMPIONS',
    name: 'CHAMPIONS Support Platform',
    objective: 'Provide a single-window facilitation platform for MSMEs to resolve grievances and seek support.',
    description: 'An official MSME grievance and support facilitation platform operated by the Ministry of MSME.',
    governmentLevel: 'Central',
    ministry: 'Ministry of Micro, Small and Medium Enterprises',
    implementingAgency: 'Ministry of MSME',
    stateApplicability: [],
    geographicScope: 'All India',
    categories: ['Micro', 'Small', 'Medium'],
    industries: [],
    businessStages: ['New', 'Existing'],
    constitutions: [],
    maxProjectCost: null,
    maxFundingAmount: null,
    ownContribution: null,
    eligibilityRules: [
      {
        ruleId: 'CHAMPIONS_MSME_CATEGORY',
        field: 'msmeCategory',
        operator: 'IN',
        allowedValues: ['Micro', 'Small', 'Medium'],
        mandatory: true,
        description: 'Open to all registered MSMEs.',
        sourceDocument: 'champions-portal-reference',
        pageNumber: null,
        evidenceExcerpt: 'The CHAMPIONS portal is open to all MSMEs for grievance and support facilitation.',
        verificationStatus: 'unverified'
      }
    ],
    benefits: [
      {
        type: 'Other',
        description: 'Access to MSME support, issue resolution, and facilitation channels.',
        amount: null,
        maxAmount: null,
        sourceDocument: 'champions-portal-reference',
        pageNumber: null,
        verificationStatus: 'unverified'
      }
    ],
    requiredDocuments: ['Business identity and issue-specific documents if requested'],
    applicationInformation: 'Use the official CHAMPIONS portal for current support channels.',
    applicationUrl: 'https://champions.gov.in/',
    sourceUrl: 'https://champions.gov.in/',
    sourceDocument: 'champions-portal-reference',
    sourceDocuments: ['champions-portal-reference'],
    supportTypes: ['Other'],
    schemeCategory: 'Support & Facilitation',
    effectiveDate: null,
    expiryDate: null,
    lastVerifiedAt: new Date('2026-09-17'),
    verificationStatus: 'unverified',
    status: 'reference_requires_current_verification',
    conflictNotes: [],
    catalogVersion: '2.0'
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. Startup India — DPIIT Recognition
  // Source: RAG/government/documents/startup-india.pdf
  // ─────────────────────────────────────────────────────────────────────────────
  {
    schemeId: 'STARTUP-INDIA-DPIIT',
    name: 'Startup India — DPIIT Recognition',
    objective: 'Recognize eligible startups to provide access to tax benefits, funding, and regulatory support under Startup India.',
    description: 'Government recognition for innovative startups enabling access to fund of funds, tax exemptions, self-certification under labour/environment laws, and faster exit.',
    governmentLevel: 'Central',
    ministry: 'Department for Promotion of Industry and Internal Trade (DPIIT)',
    implementingAgency: 'DPIIT',
    stateApplicability: [],
    geographicScope: 'All India',
    categories: ['Micro', 'Small'],
    industries: [],
    businessStages: ['New', 'Existing'],
    constitutions: ['Private Limited', 'LLP', 'Partnership'],
    maxProjectCost: null,
    maxFundingAmount: null,
    ownContribution: null,
    eligibilityRules: [
      {
        ruleId: 'STARTUP_MSME_CATEGORY',
        field: 'msmeCategory',
        operator: 'IN',
        allowedValues: ['Micro', 'Small'],
        mandatory: true,
        description: 'Startups are generally Micro or Small enterprises at inception.',
        sourceDocument: 'startup-india.pdf',
        pageNumber: 1,
        evidenceExcerpt: 'An entity shall be considered a Startup if its annual turnover has not exceeded INR 100 Crore in any of the financial years since incorporation.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'STARTUP_CONSTITUTION',
        field: 'businessConstitution',
        operator: 'IN',
        allowedValues: ['Private Limited', 'LLP', 'Partnership'],
        mandatory: true,
        description: 'Only Private Limited companies, LLPs, and Registered Partnership firms are eligible for DPIIT recognition.',
        sourceDocument: 'startup-india.pdf',
        pageNumber: 2,
        evidenceExcerpt: 'Incorporated as a Private Limited Company (as defined in the Companies Act, 2013) or as a Registered Partnership Firm (registered under section 59 of the Partnership Act, 1932) or as a Limited Liability Partnership (under the Limited Liability Partnership Act, 2008).',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'STARTUP_BUSINESS_STAGE',
        field: 'businessStage',
        operator: 'IN',
        allowedValues: ['New', 'Existing'],
        mandatory: false,
        description: 'Entity must have been incorporated / registered within a defined period. Verify current age limit at the official portal.',
        sourceDocument: 'startup-india.pdf',
        pageNumber: 2,
        evidenceExcerpt: 'Up to 10 years from the date of its incorporation/registration.',
        verificationStatus: 'unverified'
      }
    ],
    benefits: [
      {
        type: 'Other',
        description: 'Tax exemption under Section 80-IAC and Section 56(2)(viib) of the Income Tax Act, subject to eligibility. Verify current conditions.',
        amount: null,
        maxAmount: null,
        sourceDocument: 'startup-india.pdf',
        pageNumber: 5,
        verificationStatus: 'unverified'
      },
      {
        type: 'Other',
        description: 'Access to Fund of Funds for Startups (FFS) managed by SIDBI.',
        amount: null,
        maxAmount: null,
        sourceDocument: 'startup-india.pdf',
        pageNumber: 6,
        verificationStatus: 'unverified'
      }
    ],
    requiredDocuments: [
      'Certificate of Incorporation / Registration',
      'PAN Card',
      'Brief description of innovative nature of the business',
      'Website / pitch deck (if available)'
    ],
    applicationInformation: 'Apply online through the Startup India portal for DPIIT recognition.',
    applicationUrl: 'https://www.startupindia.gov.in/',
    sourceUrl: 'https://www.startupindia.gov.in/',
    sourceDocument: 'startup-india.pdf',
    sourceDocuments: ['startup-india.pdf'],
    supportTypes: ['Other', 'Certification'],
    schemeCategory: 'Startup Support',
    effectiveDate: null,
    expiryDate: null,
    lastVerifiedAt: new Date('2026-09-17'),
    verificationStatus: 'unverified',
    status: 'reference_requires_current_verification',
    conflictNotes: [],
    catalogVersion: '2.0'
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. CGTMSE — Credit Guarantee Fund Trust for Micro and Small Enterprises
  // ─────────────────────────────────────────────────────────────────────────────
  {
    schemeId: 'CGTMSE',
    name: 'Credit Guarantee Fund Trust for Micro and Small Enterprises',
    objective: 'Provide collateral-free credit guarantee coverage to micro and small enterprises through lending institutions.',
    description: 'Enables MSEs to obtain loans without third-party guarantee or collateral security from scheduled commercial banks and other lending institutions.',
    governmentLevel: 'Central',
    ministry: 'Ministry of Micro, Small and Medium Enterprises',
    implementingAgency: 'CGTMSE (jointly set up by Govt. of India and SIDBI)',
    stateApplicability: [],
    geographicScope: 'All India',
    categories: ['Micro', 'Small'],
    industries: [],
    businessStages: ['New', 'Existing'],
    constitutions: [],
    maxProjectCost: null,
    maxFundingAmount: 500,   // ₹ 500 lakhs (₹5 crore) — verify current limit
    ownContribution: null,
    eligibilityRules: [
      {
        ruleId: 'CGTMSE_MSME_CATEGORY',
        field: 'msmeCategory',
        operator: 'IN',
        allowedValues: ['Micro', 'Small'],
        mandatory: true,
        description: 'CGTMSE coverage is available for Micro and Small enterprises only.',
        sourceDocument: 'cgtmse-reference',
        pageNumber: null,
        evidenceExcerpt: 'Credit facilities extended to Micro and Small Enterprises are eligible for coverage under CGTMSE.',
        verificationStatus: 'unverified'
      },
      {
        ruleId: 'CGTMSE_FUNDING_NEED',
        field: 'fundingRequirement',
        operator: 'GTE',
        min: 1,
        mandatory: false,
        description: 'Business must have a credit/loan requirement to be covered.',
        sourceDocument: 'cgtmse-reference',
        pageNumber: null,
        evidenceExcerpt: 'The scheme covers collateral-free credit facilities extended by lending institutions.',
        verificationStatus: 'unverified'
      }
    ],
    benefits: [
      {
        type: 'Credit Guarantee',
        description: 'Collateral-free credit guarantee for loans up to eligible limits. Guarantees up to 85% of credit facility for micro enterprises in some cases. Verify current coverage at official portal.',
        amount: 'Up to 85% of credit facility for micro enterprises (verify current rates)',
        maxAmount: 500,
        sourceDocument: 'cgtmse-reference',
        pageNumber: null,
        verificationStatus: 'unverified'
      }
    ],
    requiredDocuments: [
      'Loan application to member lending institution',
      'Udyam registration',
      'Business financials / project report'
    ],
    applicationInformation: 'Apply through member lending institutions (scheduled commercial banks, NBFCs). The lending institution files for guarantee cover with CGTMSE.',
    applicationUrl: 'https://www.cgtmse.in/',
    sourceUrl: 'https://www.cgtmse.in/',
    sourceDocument: 'cgtmse-reference',
    sourceDocuments: ['cgtmse-reference'],
    supportTypes: ['Credit Guarantee'],
    schemeCategory: 'Credit & Finance',
    effectiveDate: null,
    expiryDate: null,
    lastVerifiedAt: new Date('2026-09-17'),
    verificationStatus: 'unverified',
    status: 'reference_requires_current_verification',
    conflictNotes: [],
    catalogVersion: '2.0'
  }

];

module.exports = { SCHEME_CATALOG };
