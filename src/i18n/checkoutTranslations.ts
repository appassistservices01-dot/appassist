import { CheckoutLanguage } from '../types/index.js';

export interface CheckoutStrings {
  langName: string;
  officialPortal: string;
  secureVerified: string;
  orderNumber: string;
  borrowerName: string;
  mobileNumber: string;
  emailAddress: string;
  panCard: string;
  bankAccount: string;
  executiveName: string;
  repaymentDate: string;
  dueDateLabel: string;
  dpdOverdueBanner: string;
  lateFeeLabel: string;
  daysOverdueSuffix: string;
  payableAmount: string;
  originalAmount: string;
  paidSoFar: string;
  remainingBalance: string;
  settlementTitle: string;
  settlementApprovedBy: string;
  settlementWaiverSaved: string;
  settlementValidTill: string;
  settlementClosureNotice: string;
  partialModeFull: string;
  partialModePartial: string;
  partialCustomAmountLabel: string;
  partialMinNote: string;
  payNowButton: string;
  processing: string;
  paidSuccessTitle: string;
  paidSuccessSubtitle: string;
  downloadReceiptBtn: string;
  expiredTitle: string;
  expiredSubtitle: string;
  disabledTitle: string;
  disabledSubtitle: string;
  notFoundTitle: string;
  notFoundSubtitle: string;
  recheckStatusBtn: string;
  scanAndPayTitle: string;
  copyUpiBtn: string;
  copied: string;
  openUpiAppBtn: string;
  utrLabel: string;
  utrPlaceholder: string;
  screenshotLabel: string;
  submitProofBtn: string;
  submittingProof: string;
  underReviewTitle: string;
  underReviewSubtitle: string;
  galleryLimitHeading: string;
  galleryLimitDesc: string;
  payViaUpiAppTab: string;
  payViaGallerySplitTab: string;
  uploadProofHeading: string;
}

export const CHECKOUT_TRANSLATIONS: Record<CheckoutLanguage, CheckoutStrings> = {
  en: {
    langName: 'English',
    officialPortal: 'Authorized Repayment Portal',
    secureVerified: '256-Bit Encrypted Checkout',
    orderNumber: 'Loan / Order Ref',
    borrowerName: 'Customer Name',
    mobileNumber: 'Mobile Number',
    emailAddress: 'Email Address',
    panCard: 'PAN Number',
    bankAccount: 'Bank Account',
    executiveName: 'Assigned Officer',
    repaymentDate: 'Statement Date',
    dueDateLabel: 'Due Date',
    dpdOverdueBanner: 'Overdue Late Fee Applied',
    lateFeeLabel: 'DPD Late Fee',
    daysOverdueSuffix: 'days overdue',
    payableAmount: 'Total Payable Amount',
    originalAmount: 'Original Loan Amount',
    paidSoFar: 'Already Paid',
    remainingBalance: 'Remaining Balance',
    settlementTitle: 'Approved One-Time Settlement (OTS)',
    settlementApprovedBy: 'Approved by Settlement Officer',
    settlementWaiverSaved: 'Total Waiver Benefit',
    settlementValidTill: 'Valid Until',
    settlementClosureNotice: 'Paying the settlement amount closes your entire loan account with full No-Dues Clearance.',
    partialModeFull: 'Pay Full Balance',
    partialModePartial: 'Pay Partial / EMI',
    partialCustomAmountLabel: 'Enter Amount to Pay Today',
    partialMinNote: 'Minimum partial installment:',
    payNowButton: 'Proceed to Pay',
    processing: 'Connecting Securely...',
    paidSuccessTitle: 'Payment Confirmed & Account Credited',
    paidSuccessSubtitle: 'Thank you. Your payment has been verified and applied to your loan ledger.',
    downloadReceiptBtn: 'View & Print Official Receipt / NOC',
    expiredTitle: 'Payment Link Expired',
    expiredSubtitle: 'This repayment link has passed its validity period. Please contact your recovery officer for an updated link.',
    disabledTitle: 'Payment Link Temporarily Paused',
    disabledSubtitle: 'This payment link is currently inactive. Please reach out to support for assistance.',
    notFoundTitle: 'Invalid Payment Link',
    notFoundSubtitle: 'This link could not be located or may have been typed incorrectly.',
    recheckStatusBtn: 'Refresh Payment Status',
    scanAndPayTitle: 'Scan QR or Pay via UPI',
    copyUpiBtn: 'Copy UPI ID',
    copied: 'Copied',
    openUpiAppBtn: 'Open UPI App',
    utrLabel: '12-Digit UTR / Transaction Ref No.',
    utrPlaceholder: 'Enter 12-digit UTR number (e.g. 412345678901)',
    screenshotLabel: 'Upload Payment Screenshot',
    submitProofBtn: 'Submit Payment Proof for Verification',
    submittingProof: 'Uploading Proof...',
    underReviewTitle: 'Proof Submitted — Verification Under Review',
    underReviewSubtitle: 'Our verification desk has received your UTR and screenshot. Confirmation usually completes shortly.',
    galleryLimitHeading: 'UPI Gallery Scan Limit Notice (₹2,000 Cap)',
    galleryLimitDesc: 'If paying by saving QR & scanning from Phone Gallery, UPI limits each scan to ₹2,000. You may split into parts and upload multiple screenshots below.',
    payViaUpiAppTab: 'Direct UPI App (Full Amount)',
    payViaGallerySplitTab: 'Gallery QR Split (Up to ₹2,000 each)',
    uploadProofHeading: 'Submit Payment Confirmation',
  },
  hi: {
    langName: 'हिन्दी (Hindi)',
    officialPortal: 'अधिकृत भुगतान पोर्टल',
    secureVerified: 'सुरक्षित और एन्क्रिप्टेड चेकआउट',
    orderNumber: 'लोन / ऑर्डर नंबर',
    borrowerName: 'ग्राहक का नाम',
    mobileNumber: 'मोबाइल नंबर',
    emailAddress: 'ईमेल आईडी',
    panCard: 'पैन कार्ड नंबर',
    bankAccount: 'बैंक खाता',
    executiveName: 'अधिकारी का नाम',
    repaymentDate: 'तिथि',
    dueDateLabel: 'देय तिथि (Due Date)',
    dpdOverdueBanner: 'देरी से भुगतान शुल्क लागू',
    lateFeeLabel: 'लेट फीस (DPD)',
    daysOverdueSuffix: 'दिन की देरी',
    payableAmount: 'कुल देय राशि',
    originalAmount: 'मूल लोन राशि',
    paidSoFar: 'अब तक जमा राशि',
    remainingBalance: 'बकाया राशि',
    settlementTitle: 'स्वीकृत वन-टाइम सेटलमेंट (OTS)',
    settlementApprovedBy: 'सेटलमेंट अधिकारी द्वारा स्वीकृत',
    settlementWaiverSaved: 'कुल छूट लाभ',
    settlementValidTill: 'वैधता तिथि',
    settlementClosureNotice: 'यह सेटलमेंट राशि जमा करने पर आपका पूरा लोन खाता बंद कर दिया जाएगा और NOC जारी होगी।',
    partialModeFull: 'पूरी राशि जमा करें',
    partialModePartial: 'आंशिक / किस्त (Partial) जमा करें',
    partialCustomAmountLabel: 'आज जमा करने वाली राशि दर्ज करें',
    partialMinNote: 'न्यूनतम आंशिक राशि:',
    payNowButton: 'अभी भुगतान करें',
    processing: 'सुरक्षित कनेक्शन हो रहा है...',
    paidSuccessTitle: 'भुगतान सफल एवं सत्यापित',
    paidSuccessSubtitle: 'धन्यवाद। आपका भुगतान आपके लोन खाते में सफलतापूर्वक अपडेट हो गया है।',
    downloadReceiptBtn: 'आधिकारिक रसीद / NOC देखें व डाउनलोड करें',
    expiredTitle: 'भुगतान लिंक समाप्त हो गया है',
    expiredSubtitle: 'इस लिंक की समय-सीमा समाप्त हो चुकी है। नए लिंक के लिए कृपया अधिकारी से संपर्क करें।',
    disabledTitle: 'भुगतान लिंक अस्थायी रूप से बंद है',
    disabledSubtitle: 'यह लिंक अभी सक्रिय नहीं है। सहायता के लिए कृपया सपोर्ट से संपर्क करें।',
    notFoundTitle: 'अमान्य भुगतान लिंक',
    notFoundSubtitle: 'यह भुगतान लिंक उपलब्ध नहीं है। कृपया सही लिंक जांचें।',
    recheckStatusBtn: 'भुगतान स्थिति रीफ्रेश करें',
    scanAndPayTitle: 'QR स्कैन करें या UPI से भुगतान करें',
    copyUpiBtn: 'UPI कॉपी करें',
    copied: 'कॉपी हो गया',
    openUpiAppBtn: 'UPI ऐप खोलें',
    utrLabel: '12 अंकों का UTR / रेफरेंस नंबर',
    utrPlaceholder: '12 अंकों का UTR नंबर डालें (उदा. 412345678901)',
    screenshotLabel: 'भुगतान का स्क्रीनशॉट अपलोड करें',
    submitProofBtn: 'सत्यापन के लिए भुगतान प्रमाण भेजें',
    submittingProof: 'अपलोड हो रहा है...',
    underReviewTitle: 'प्रमाण प्राप्त हुआ — सत्यापन जारी है',
    underReviewSubtitle: 'आपका UTR और स्क्रीनशॉट मिल गया है। टीम द्वारा जांच के बाद रसीद जारी की जाएगी।',
    galleryLimitHeading: 'गैलरी से QR स्कैन सीमा नियम (₹2,000 प्रति स्कैन)',
    galleryLimitDesc: 'गैलरी में QR सेव करके भुगतान करने पर एक बार में अधिकतम ₹2,000 ही भेजे जा सकते हैं। आप नीचे कई भागों में भुगतान कर सभी स्क्रीनशॉट अपलोड कर सकते हैं।',
    payViaUpiAppTab: 'डायरेक्ट UPI ऐप (पूरी राशि)',
    payViaGallerySplitTab: 'गैलरी QR स्प्लिट (₹2,000 प्रति भाग)',
    uploadProofHeading: 'भुगतान की पुष्टि भेजें',
  },
  hinglish: {
    langName: 'Hinglish',
    officialPortal: 'Authorized Repayment Portal',
    secureVerified: 'Safe & Encrypted Payment',
    orderNumber: 'Loan / Order No.',
    borrowerName: 'Customer Name',
    mobileNumber: 'Mobile Number',
    emailAddress: 'Email ID',
    panCard: 'PAN Number',
    bankAccount: 'Bank Account',
    executiveName: 'Officer Name',
    repaymentDate: 'Date',
    dueDateLabel: 'Due Date',
    dpdOverdueBanner: 'Overdue Late Fee Lagoo Hai',
    lateFeeLabel: 'DPD Late Fee',
    daysOverdueSuffix: 'days overdue',
    payableAmount: 'Total Payable Amount',
    originalAmount: 'Total Loan Amount',
    paidSoFar: 'Abhi Tak Paid',
    remainingBalance: 'Baaki Balance',
    settlementTitle: 'Approved Loan Settlement (OTS)',
    settlementApprovedBy: 'Approved by Settlement Officer',
    settlementWaiverSaved: 'Aapki Total Bachat (Waiver)',
    settlementValidTill: 'Valid Till',
    settlementClosureNotice: 'Yeh settlement amount pay karne par aapka poora loan hamesha ke liye close ho jayega aur NOC milegi.',
    partialModeFull: 'Poora Payment Karein',
    partialModePartial: 'Abhi Thoda / EMI Pay Karein',
    partialCustomAmountLabel: 'Aaj Kitna Pay Karna Hai?',
    partialMinNote: 'Minimum partial amount:',
    payNowButton: 'Abhi Pay Karein',
    processing: 'Payment Start Ho Raha Hai...',
    paidSuccessTitle: 'Payment Confirm Ho Gaya Hai!',
    paidSuccessSubtitle: 'Dhanyawad! Aapka payment verify hokar aapke loan account mein update ho chuka hai.',
    downloadReceiptBtn: 'Official Receipt / NOC Download Karein',
    expiredTitle: 'Payment Link Expire Ho Gaya Hai',
    expiredSubtitle: 'Is link ka time khatam ho gaya hai. Naya link paane ke liye officer se contact karein.',
    disabledTitle: 'Payment Link Abhi Band Hai',
    disabledSubtitle: 'Admin ne is link ko abhi pause kiya hua hai. Support se baat karein.',
    notFoundTitle: 'Payment Link Galat Hai',
    notFoundSubtitle: 'Yeh link system mein nahi mila. Sahi link dobara check karein.',
    recheckStatusBtn: 'Status Refresh Karein',
    scanAndPayTitle: 'QR Scan Karein ya UPI se Pay Karein',
    copyUpiBtn: 'UPI ID Copy Karein',
    copied: 'Copied!',
    openUpiAppBtn: 'UPI App Kholein',
    utrLabel: '12-Digit UTR / Transaction Number',
    utrPlaceholder: '12 digit ka UTR number dalein (jaise 412345678901)',
    screenshotLabel: 'Payment Screenshot Upload Karein',
    submitProofBtn: 'Verification Ke Liye Proof Submit Karein',
    submittingProof: 'Upload Ho Raha Hai...',
    underReviewTitle: 'Proof Submit Ho Gaya — Verify Ho Raha Hai',
    underReviewSubtitle: 'Aapka UTR aur screenshot mil gaya hai. Verification hote hi receipt confirm ho jayegi.',
    galleryLimitHeading: 'Gallery QR Limit Alert (Max ₹2,000 per scan)',
    galleryLimitDesc: 'Phone Gallery se QR scan karne par UPI rules ke hisab se max ₹2,000 ek baar mein pay hota hai. Aap neeche parts mein pay karke sabhi screenshots upload kar sakte hain.',
    payViaUpiAppTab: 'Direct UPI App (Poori Amount)',
    payViaGallerySplitTab: 'Gallery QR Split (₹2,000 parts)',
    uploadProofHeading: 'Payment Proof Dalein',
  },
  mr: {
    langName: 'मराठी (Marathi)',
    officialPortal: 'अधिकृत कर्ज परतफेड पोर्टल',
    secureVerified: 'सुरक्षित एन्क्रिप्टेड पेमेंट',
    orderNumber: 'कर्ज / ऑर्डर क्रमांक',
    borrowerName: 'ग्राहकाचे नाव',
    mobileNumber: 'मोबाईल क्रमांक',
    emailAddress: 'ईमेल आयडी',
    panCard: 'पॅन क्रमांक',
    bankAccount: 'बँक खाते',
    executiveName: 'अधिकारी',
    repaymentDate: 'तारीख',
    dueDateLabel: 'देय तारीख',
    dpdOverdueBanner: 'विलंब शुल्क लागू',
    lateFeeLabel: 'विलंब शुल्क (DPD)',
    daysOverdueSuffix: 'दिवस विलंब',
    payableAmount: 'एकूण देय रक्कम',
    originalAmount: 'मूळ कर्ज रक्कम',
    paidSoFar: 'आतापर्यंत भरलेले',
    remainingBalance: 'शिल्लक रक्कम',
    settlementTitle: 'मंजूर वन-टाइम सेटलमेंट (OTS)',
    settlementApprovedBy: 'सेटलमेंट अधिकाऱ्याकडून मंजूर',
    settlementWaiverSaved: 'एकूण सूट लाभ',
    settlementValidTill: 'अंतिम तारीख',
    settlementClosureNotice: 'ही सेटलमेंट रक्कम भरल्यावर तुमचे संपूर्ण कर्ज खाते बंद केले जाईल.',
    partialModeFull: 'पूर्ण रक्कम भरा',
    partialModePartial: 'हप्ता / आंशिक रक्कम भरा',
    partialCustomAmountLabel: 'आज भरायची रक्कम टाका',
    partialMinNote: 'किमान आंशिक रक्कम:',
    payNowButton: 'पेमेंट करा',
    processing: 'सुरक्षित जोडणी सुरू आहे...',
    paidSuccessTitle: 'पेमेंट यशस्वी व प्रमाणित झाले',
    paidSuccessSubtitle: 'धन्यवाद. तुमचे पेमेंट कर्ज खात्यात जमा झाले आहे.',
    downloadReceiptBtn: 'अधिकृत पावती / NOC पहा व डाउनलोड करा',
    expiredTitle: 'पेमेंट लिंकची मुदत संपली आहे',
    expiredSubtitle: 'कृपया नवीन लिंकसाठी संबंधित अधिकाऱ्याशी संपर्क साधा.',
    disabledTitle: 'पेमेंट लिंक तात्पुरती बंद आहे',
    disabledSubtitle: 'मदतीसाठी कृपया सपोर्ट टीमशी संपर्क साधा.',
    notFoundTitle: 'अवैध पेमेंट लिंक',
    notFoundSubtitle: 'ही लिंक उपलब्ध नाही.',
    recheckStatusBtn: 'स्थिती तपासा',
    scanAndPayTitle: 'QR स्कॅन करा किंवा UPI ने भरा',
    copyUpiBtn: 'UPI कॉपी करा',
    copied: 'कॉपी झाले',
    openUpiAppBtn: 'UPI अ‍ॅप उघडा',
    utrLabel: '12 अंकी UTR क्रमांक',
    utrPlaceholder: '12 अंकी UTR क्रमांक टाका',
    screenshotLabel: 'पेमेंट स्क्रीनशॉट अपलोड करा',
    submitProofBtn: 'पडताळणीसाठी पुरावा पाठवा',
    submittingProof: 'अपलोड होत आहे...',
    underReviewTitle: 'पुरावा प्राप्त झाला — पडताळणी सुरू आहे',
    underReviewSubtitle: 'तुमचा UTR आणि स्क्रीनशॉट मिळाला आहे. लवकरच पुष्टी केली जाईल.',
    galleryLimitHeading: 'गॅलरी QR मर्यादा सूचना (₹2,000 मर्यादा)',
    galleryLimitDesc: 'गॅलरीतून QR स्कॅन करताना एका वेळी कमाल ₹2,000 मर्यादा असते. तुम्ही भागांमध्ये पेमेंट करून सर्व स्क्रीनशॉट अपलोड करू शकता.',
    payViaUpiAppTab: 'थेट UPI अ‍ॅप (पूर्ण रक्कम)',
    payViaGallerySplitTab: 'गॅलरी QR विभागणी (₹2,000 भाग)',
    uploadProofHeading: 'पेमेंट पुष्टी सबमिट करा',
  },
  ta: {
    langName: 'தமிழ் (Tamil)',
    officialPortal: 'அங்கீகரிக்கப்பட்ட கடன் செலுத்தும் தளம்',
    secureVerified: 'பாதுகாப்பான கட்டண தளம்',
    orderNumber: 'கடன் / ஆர்டர் எண்',
    borrowerName: 'வாடிக்கையாளர் பெயர்',
    mobileNumber: 'கைபேசி எண்',
    emailAddress: 'மின்னஞ்சல்',
    panCard: 'பான் எண்',
    bankAccount: 'வங்கி கணக்கு',
    executiveName: 'அதிகாரி பெயர்',
    repaymentDate: 'தேதி',
    dueDateLabel: 'கடைசி தேதி',
    dpdOverdueBanner: 'தாமதக் கட்டணம் பொருந்தும்',
    lateFeeLabel: 'தாமதக் கட்டணம் (DPD)',
    daysOverdueSuffix: 'நாட்கள் தாமதம்',
    payableAmount: 'செலுத்த வேண்டிய மொத்த தொகை',
    originalAmount: 'அசல் கடன் தொகை',
    paidSoFar: 'இதுவரை செலுத்தியது',
    remainingBalance: 'மீதமுள்ள தொகை',
    settlementTitle: 'அங்கீகரிக்கப்பட்ட ஒருமுறை தீர்வு (OTS)',
    settlementApprovedBy: 'அதிகாரியால் அங்கீகரிக்கப்பட்டது',
    settlementWaiverSaved: 'மொத்த தள்ளுபடி',
    settlementValidTill: 'செல்லுபடியாகும் தேதி',
    settlementClosureNotice: 'இந்தத் தொகையைச் செலுத்தியவுடன் உங்கள் கடன் கணக்கு முழுமையாக மூடப்படும்.',
    partialModeFull: 'முழு தொகையும் செலுத்தவும்',
    partialModePartial: 'பகுதி தொகை செலுத்தவும்',
    partialCustomAmountLabel: 'இன்று செலுத்தும் தொகை',
    partialMinNote: 'குறைந்தபட்ச பகுதி தொகை:',
    payNowButton: 'இப்போது செலுத்தவும்',
    processing: 'இணைக்கிறது...',
    paidSuccessTitle: 'கட்டணம் வெற்றிகரமாக உறுதி செய்யப்பட்டது',
    paidSuccessSubtitle: 'நன்றி. உங்கள் கட்டணம் கடன் கணக்கில் வரவு வைக்கப்பட்டது.',
    downloadReceiptBtn: 'அதிகாரப்பூர்வ ரசீது / NOC பார்க்கவும்',
    expiredTitle: 'கட்டண இணைப்பு காலாவதியானது',
    expiredSubtitle: 'புதிய இணைப்பிற்கு அதிகாரியைத் தொடர்பு கொள்ளவும்.',
    disabledTitle: 'கட்டண இணைப்பு தற்காலிகமாக நிறுத்தப்பட்டுள்ளது',
    disabledSubtitle: 'உதவிக்கு ஆதரவு குழுவை தொடர்பு கொள்ளவும்.',
    notFoundTitle: 'தவறான கட்டண இணைப்பு',
    notFoundSubtitle: 'இந்த இணைப்பு கிடைக்கவில்லை.',
    recheckStatusBtn: 'நிலையை புதுப்பிக்கவும்',
    scanAndPayTitle: 'QR ஸ்கேன் அல்லது UPI மூலம் செலுத்தவும்',
    copyUpiBtn: 'UPI நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது',
    openUpiAppBtn: 'UPI ஆப் திறக்கவும்',
    utrLabel: '12 இலக்க UTR எண்',
    utrPlaceholder: '12 இலக்க UTR எண்ணை உள்ளிடவும்',
    screenshotLabel: 'கட்டண ஸ்கிரீன்ஷாட்டை பதிவேற்றவும்',
    submitProofBtn: 'சரிபார்ப்புக்கு ஆதாரத்தை சமர்ப்பிக்கவும்',
    submittingProof: 'பதிவேற்றப்படுகிறது...',
    underReviewTitle: 'ஆதாரம் பெறப்பட்டது — சரிபார்ப்பில் உள்ளது',
    underReviewSubtitle: 'உங்கள் UTR மற்றும் ஸ்கிரீன்ஷாட் பெறப்பட்டது. விரைவில் உறுதி செய்யப்படும்.',
    galleryLimitHeading: 'கேலரி QR வரம்பு (₹2,000 வரை)',
    galleryLimitDesc: 'கேலரியில் இருந்து QR ஸ்கேன் செய்தால் ஒரு முறை ₹2,000 மட்டுமே செலுத்த முடியும். பகுதி பகுதியாக செலுத்தி ஸ்கிரீன்ஷாட்களைப் பதிவேற்றலாம்.',
    payViaUpiAppTab: 'நேரடி UPI ஆப் (முழு தொகை)',
    payViaGallerySplitTab: 'கேலரி QR பிரிவு (₹2,000 பாகங்கள்)',
    uploadProofHeading: 'கட்டண ஆதாரத்தை சமர்ப்பிக்கவும்',
  },
};

export function getCheckoutStrings(lang?: CheckoutLanguage): CheckoutStrings {
  if (lang && CHECKOUT_TRANSLATIONS[lang]) {
    return CHECKOUT_TRANSLATIONS[lang];
  }
  return CHECKOUT_TRANSLATIONS.en;
}
