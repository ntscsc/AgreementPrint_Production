import { business } from "./business.js";
export const pages = {
  "/privacy-policy": {
    title: "Privacy Policy",
    description:
      "How AgreementPrint handles account details, agreement information, documents and payment records.",
    sections: [
      [
        "Identity and scope",
        "AgreementPrint operates under the name Net Time Systems. This policy covers accounts, document preparation, printing, delivery and support. The registered entity and business address require owner confirmation before publication.",
      ],
      [
        "Account and contact information",
        "We process names, usernames, mobile numbers, email where supplied, password authentication records and sessions. Google sign-in provides identity information such as a Google identifier, name and email; we do not receive your Google password. Sender and recipient details include names, phone numbers and postal addresses.",
      ],
      [
        "Agreement information and files",
        "Submitted particulars may concern landlords, tenants, owners, witnesses, property, rent, deposits and dates. Rent receipts may include an owner's PAN when supplied. Customized requests include uploaded source files and instructions; generated documents and order records are stored. Provide only information you are entitled to use, inform other parties appropriately and avoid unnecessary identity documents or sensitive information.",
      ],
      [
        "Payments",
        "Razorpay processes payment credentials through its checkout. Our integration stores payment and order identifiers, amounts, currency, status, verification information and gateway responses for reconciliation. It does not provide an application field for collecting card numbers, CVV or UPI PINs. Never send banking credentials to support.",
      ],
      [
        "Browser storage and visitor counting",
        "Customer authentication tokens use browser session storage. Local or session storage also supports sign-in state, delivery preferences and a random browser identifier. While public or customer pages are visible and recently active, visitor requests send this identifier and a general page category without authentication credentials or query parameters; the server stores a daily keyed hash and a stable keyed hash with the latest activity time for approximate daily, all-time and five-minute active browser counts. Clearing browser storage can cause a new count. Visitor records exclude account details, agreement data and raw IP addresses. Infrastructure may process technical request information. Google and Razorpay may use their own browser technologies; this is not a claim that the website uses no cookies.",
      ],
      [
        "Purposes and service providers",
        "Information supports authentication, preparation, previews, payment verification, printing, delivery, support, security, service measurement and legally required records. Supabase provides PostgreSQL and private file storage; Render hosts the API and Cloudflare hosts the frontend. Google supports optional sign-in and Razorpay processes payments. Necessary information may be handled by these providers, authorised staff and delivery services involved in fulfilment. Disclosures may also be required by law, payment disputes or protection of lawful rights. Provider locations and international processing arrangements require review; India-only processing is not promised.",
      ],
      [
        "Access and security",
        "Document requests require ownership or administrator checks and private storage access. Agreement previews are view-only. Access controls reduce risk but cannot guarantee absolute security. Protect your credentials and report suspected unauthorised access promptly.",
      ],
      [
        "Retention, deletion and privacy requests",
        "A published retention schedule and customer self-service account deletion procedure have not been established. They require business approval before publication. Contact support for access, correction, deletion or privacy concerns. Requests require identity verification and review of legal, payment, dispute and record-keeping obligations; immediate deletion or deletion from all backups is not promised.",
      ],
      [
        "Applicable Indian privacy law",
        "The Digital Personal Data Protection Act, 2023 and Rules, 2025 have phased commencement. Not all substantive duties and rights were in force on this draft's review date. This draft does not represent every DPDP right as already operational. Existing applicable Information Technology Act and sensitive personal data rules also require legal review. The business must confirm its privacy/grievance contact and request procedure before publication.",
      ],
      [
        "Updates and contact",
        `This review draft is dated ${business.reviewedOn}; an approved effective date is still required. Publish policy changes with the approved version. Send privacy enquiries to ${business.supportEmail} without attaching unnecessary personal documents.`,
      ],
    ],
  },
  "/terms-and-conditions": {
    title: "Terms and Conditions",
    description:
      "AgreementPrint services, prices, customer responsibilities and document preparation limitations.",
    sections: [
      [
        "Business and acceptance",
        "AgreementPrint operates under the name Net Time Systems. Registered legal identity and the effective date require confirmation. Review these terms and linked policies before registration or ordering. This review draft does not establish a new retrospective agreement.",
      ],
      [
        "Eligibility and accounts",
        "Use the platform only where you can lawfully enter the transaction and provide the submitted information. Keep credentials secure, use accurate contact details and report misuse. Do not use another person's account without permission. Requirements for minors and representatives require confirmation before publication.",
      ],
      [
        "Scope of services",
        "Supported workflows include house rental, lease and shop rental agreements, English and Tamil templates, rent receipts and customized document requests. Customized work requires review and an individual quotation. Preparation and printing assistance do not include legal advice, government registration, notarisation or official stamp issuance.",
      ],
      [
        "Customer particulars and prohibited use",
        "Submit information you are authorised to use. Review names, property particulars, dates, amounts and delivery details carefully. Completing a draft or creating a payment attempt can lock changes; contact support for corrections. Do not create false receipts, forged signatures, fraudulent documents or misleading identities, infringe others' rights or interfere with the service.",
      ],
      [
        "Pricing and payment",
        "Checkout displays current server-calculated service and selected stamp-paper amounts, courier charges, any valid agent-code discount and the payable total. Customized quotations must be published before payment. Refer to checkout for actual prices; these terms do not invent an additional fee or tax. Server verification is required to confirm payment. A changed price before payment may require renewed review; an existing gateway order retains its saved amount.",
      ],
      [
        "Orders, previews and completion",
        "Orders progress through payment confirmation, processing, printing, dispatch and delivery as applicable. Review your dashboard for status and available actions. Specimen markings identify review copies. Agreement previews are view-only and customer downloads of generated agreements and customized source files are restricted. Rent receipts have a separate supported PDF download flow. Payment does not promise an unrestricted final agreement download.",
      ],
      [
        "Stamp paper and legal execution",
        "Selected stamp denominations belong to the preparation and printing workflow. No government affiliation, authorised stamp-vendor status or official stamp-issuance licence is established by this website. Procurement authority and state-specific requirements must be verified before commercial claims are published. Generating, printing or downloading a document does not automatically execute, register, notarise or make it legally enforceable. Appropriate signatures, duty, registration and independent advice may still be necessary.",
      ],
      [
        "Intellectual property",
        "Use supplied documents for your legitimate transaction. Software, branding and templates may be protected by intellectual property law; do not resell or misuse them or infringe third-party rights. These terms do not transfer ownership of your submitted information or source material.",
      ],
      [
        "Availability and liability",
        "Technical, browser, payment and delivery failures may interrupt service. Report inaccessible or incorrect documents promptly. No absolute uptime, universal legal suitability or guaranteed outcome is offered. Responsibility and remedies remain subject to applicable law; mandatory consumer rights and remedies for deficient service are preserved. This draft does not excuse fraud or unlawful conduct.",
      ],
      [
        "Support, refunds and disputes",
        `Read the Cancellation and Refund Policy and Shipping and Delivery Policy for the relevant order stage. Contact ${business.supportEmail} with your order reference. Indian law applies subject to mandatory protections. A contractual jurisdiction has not been confirmed; access to competent consumer authorities or courts is not restricted by this draft. Named grievance details require owner approval.`,
      ],
      [
        "Changes and effective date",
        "Publish approved changes with an effective date before new transactions. No change removes rights applicable to an existing transaction under law. This version remains a review draft.",
      ],
    ],
  },
  "/refund-policy": {
    title: "Cancellation and Refund Policy",
    description:
      "Cancellation requests, payment problems, document corrections and refund enquiries.",
    sections: [
      [
        "Scope and approval status",
        "This draft covers preparation and printing orders. Commercial conditions and timelines require owner approval before publication. It introduces no blanket no-refund rule, arbitrary cancellation fee or unsupported refund deadline. Mandatory consumer remedies remain available.",
      ],
      [
        "Before processing",
        "Contact support promptly to request cancellation with your order reference. An unpaid order, dismissed checkout or failed payment screen does not establish that payment was captured. There is no customer self-service cancellation or refund action in the current application; support must check the work and payment status.",
      ],
      [
        "After preparation begins",
        "State the reason and requested cancellation as soon as possible. Eligibility must consider the work actually performed and applicable law. Stage-specific deductions or charges have not been approved and are not imposed by this draft.",
      ],
      [
        "After generation or delivery",
        "A preview, final generated file, printed order or delivery requires review of the issue and fulfilment stage. These stages do not automatically remove remedies for provider-caused defects, incorrect documents or non-delivery. No blanket exclusion is introduced.",
      ],
      [
        "Failed, duplicate or excess payments",
        "Check your dashboard and payment reference before retrying a failed checkout. For a debit without confirmation, duplicate capture or excess payment, send the order reference, payment identifier, amount, date and redacted evidence. Support must reconcile the transaction with Razorpay. A failed screen does not necessarily mean no debit; do not send passwords, PINs or full card details.",
      ],
      [
        "Incorrect documents",
        "For a provider-caused error or inaccessible document, describe the mismatch and expected result so support can investigate correction or an appropriate remedy. For customer-submitted errors, report the correction and current processing stage. Any additional work or proposed charge must be explained and agreed rather than assumed. Consumer remedies for deficient service remain available.",
      ],
      [
        "Request procedure",
        `Email ${business.supportEmail} with your order reference, concern and preferred resolution. A named grievance owner, acknowledgement procedure, eligibility conditions and decision deadlines require approval. The outcome should explain the reviewed decision and any information still needed; this draft promises no automatic approval.`,
      ],
      [
        "Method, timelines and bank delays",
        "The application does not implement an automated Razorpay refund workflow. An authorised decision and payment reconciliation are required. The business must confirm the refund method, merchant initiation period and bank credit estimates before publication. Return to the original payment method should be confirmed for the supported gateway process rather than assumed. Gateway and bank delays are separate from the merchant initiation date; no unverified settlement promise is made.",
      ],
      [
        "Escalation",
        "Follow up through Contact Us with the original reference and correspondence. Where the Consumer Protection (E-Commerce) Rules, 2020 apply, complaints must be acknowledged within 48 hours and redressed within one month. These statutory duties are separate from refund credit estimates and cannot be displaced by commercial conditions. The business must establish the required grievance contact and process before release. Lawful payment dispute and consumer remedies remain available.",
      ],
    ],
  },
  "/delivery-policy": {
    title: "Shipping and Delivery Policy",
    description:
      "Digital previews, document availability, printing, dispatch and delivery at AgreementPrint.",
    sections: [
      [
        "Nature of fulfilment",
        "AgreementPrint supports online preparation and review alongside a physical printing and courier order workflow. Digital access and physical delivery are separate. Collection, nationwide coverage, courier partners and same-day service have not been confirmed.",
      ],
      [
        "Digital access and downloads",
        "Sign in to your dashboard for supported previews and order tracking. Previews may have specimen markings. Generated agreements and customized source files are view-only for customers; a final agreement download or email attachment is not promised. Supported rent receipt PDFs can be downloaded through the separate receipt workflow.",
      ],
      [
        "Payment and order stages",
        "Server-verified payment confirms the order for further processing. Stages include processing, printed, dispatched and delivered. Customized requests first require team review and a published quotation. A gateway success screen alone does not confirm fulfilment.",
      ],
      [
        "Physical delivery and charges",
        "Checkout collects sender and recipient contacts and a postal address. Customers select Chennai or Other District and see the corresponding courier charge calculated by the server. These are pricing regions, not a guarantee that every address is serviceable. Actual service areas, partners and any collection options require owner confirmation. Tracking details may be added after dispatch.",
      ],
      [
        "Processing and delivery estimates",
        "Digital preparation, customized review, printing and courier estimates require business approval before publication. Separate processing and transit estimates, working-day definitions and cut-off conditions must be supplied. This draft offers no fixed completion date or delivery guarantee.",
      ],
      [
        "Delays and unsuccessful delivery",
        "For delayed dispatch, missing tracking, unsuccessful delivery or a delivered status without receipt, contact support with the order and tracking references. Support must investigate the actual status. Redelivery arrangements and any proposed charges require explanation and approval.",
      ],
      [
        "Customer responsibilities and document issues",
        `Review recipient details, phone, address, PIN code and delivery region before payment, which may lock changes. Report inaccessible previews, incorrect documents or damaged printed material to ${business.supportEmail} with your order reference and a description. Use redacted evidence. Correction or refund requests remain subject to the Refund Policy and applicable consumer rights.`,
      ],
    ],
  },
  "/contact-us": {
    title: "Contact Us",
    description:
      "AgreementPrint support for accounts, orders, documents, payments and privacy enquiries.",
    sections: [
      [
        "AgreementPrint support",
        "The platform operates under the name Net Time Systems. The email below is already used in the application. Registered legal entity, registration type, verified business address, telephone, working hours and named grievance contact require owner confirmation before publication. No verified phone or postal contact is available in this draft.",
      ],
      [
        "General enquiries and accounts",
        "Ask about services or account access using the email link below. Never send passwords, OTPs or Google credentials. Include enough context to explain the problem without exposing another party's personal information.",
      ],
      [
        "Orders and documents",
        "Include your order reference, service and the status shown in your dashboard. Describe any preview, correction, printing or delivery issue. Use redacted evidence where helpful.",
      ],
      [
        "Payments and refunds",
        "Include your order reference, payment identifier, amount and date for an unconfirmed debit, duplicate payment or refund enquiry. Never send full banking credentials.",
      ],
      [
        "Privacy and grievances",
        "Use the support email for access, correction, deletion enquiries and complaints, marking the subject Privacy or Grievance. A responsible contact, escalation process and statutory response procedure require confirmation. This page does not provide automated deletion or refund processing.",
      ],
    ],
  },
  "/about-us": {
    title: "About Us",
    description:
      "AgreementPrint by Net Time Systems offers online document preparation and printing assistance in English and Tamil.",
    sections: [
      [
        "AgreementPrint and Net Time Systems",
        "AgreementPrint is a document preparation and printing assistance platform operated under the name Net Time Systems. Customers can enter particulars, review supported documents and follow orders through a dashboard. Registered entity and contact disclosures require owner confirmation.",
      ],
      [
        "Available services",
        "The application supports house rental, lease and shop rental agreements, rent receipts and customized document requests. English and Tamil are available through supported templates. Customized requests are reviewed and individually quoted.",
      ],
      [
        "A transparent process",
        "Provide particulars, review a preview, select supported options and delivery details, and review the current price before payment. Valid agent codes may change the displayed total. Physical orders progress through processing, printing and dispatch. Agreement previews are view-only; rent receipts have a separate PDF download flow.",
      ],
      [
        "Responsible assistance",
        "Accurate particulars and careful review help avoid errors. Account and document access controls restrict access; the Privacy Policy explains information handling and outstanding retention procedures. No government affiliation, certification, notarial authority or authorised stamp issuance is claimed. Independent advice and execution formalities may still be required.",
      ],
      [
        "Customer support",
        `Contact ${business.supportEmail} for service, order and privacy enquiries. Review Contact Us and the linked policies before ordering. Business hours, postal address and phone require confirmation before publication.`,
      ],
    ],
  },
};
