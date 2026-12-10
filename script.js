/* ===================================================================
   KARIGARAI PROTOTYPE — 100% PURE HTML/CSS/JAVASCRIPT IMPLEMENTATION
   - Seller Onboarding Mandatory Terms & Conditions Gate
   - Dynamic Scannable GPay UPI QR Generator (upi://pay) + 5% Commission Split
   - Doorstep 4-Digit Delivery OTP -> Unlocks Normalized Seller QR Code
   - Cloud Firestore Real-Time Sync for Products, Orders, Bulk & Alerts
=================================================================== */

const firebaseConfig = {
    apiKey: "AIzaSyAK0d0A4F4d25XZto9T0TLMFxzPWd8_v_Y",
    authDomain: "karigarai-1c185.firebaseapp.com",
    projectId: "karigarai-1c185",
    storageBucket: "karigarai-1c185.firebasestorage.app",
    messagingSenderId: "98581147725",
    appId: "1:98581147725:web:526762ce96317cb4b6ec04",
    measurementId: "G-9GRP6PV9G0"
};

const DEFAULT_SELLER_UPI_ID = "santhosh220508@fam";
const PLATFORM_COMMISSION_RATE = 0.05;
const GATEWAY_FEE_RATE = 0.02;
const GATEWAY_GST_RATE = 0.18;

let db = null;
if (typeof firebase !== "undefined") {
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    if (typeof firebase.firestore === "function") {
        db = firebase.firestore();
    }
}

const GOOGLE_OTP_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxPTmVFLmHt3gDOkSfT37CN3H9pXsrHmRObuBy-NcdSehFOVL__rR7g4NIib8__UBnA/exec";

let generatedEmailOtp = null;
let otpExpiryTime = 0;
let isEmailOtpVerified = false;
let lastOtpEmail = "";
let isSellerAadhaarValid = false;
let pendingGatewayOrderContext = null;

let verifiedEmailsList = [];
let lockedSellerEmails = [];
let savedUserAddress = "";
let savedBuyerPhone = "";
let savedSellerQrImage = "";
let savedSellerBankDetails = DEFAULT_SELLER_UPI_ID;

try {
    const savedEmails = localStorage.getItem("karigar_verified_emails");
    if (savedEmails) verifiedEmailsList = JSON.parse(savedEmails);
    const savedLocked = localStorage.getItem("karigar_locked_seller_emails");
    if (savedLocked) lockedSellerEmails = JSON.parse(savedLocked);
    savedUserAddress = localStorage.getItem("karigar_user_address") || "";
    savedBuyerPhone = localStorage.getItem("karigar_buyer_phone") || "";
    savedSellerQrImage = localStorage.getItem("karigar_seller_qr_image") || "";
    savedSellerBankDetails = localStorage.getItem("karigar_seller_bank_details") || DEFAULT_SELLER_UPI_ID;
} catch (e) {}

function calculateOrderFinancialSplit(grossAmount) {
    const gross = Math.max(0, Number(grossAmount) || 0);
    const gatewayBase = gross * GATEWAY_FEE_RATE;
    const gatewayGst = gatewayBase * GATEWAY_GST_RATE;
    const totalGatewayFee = Number((gatewayBase + gatewayGst).toFixed(2));
    const platformCommission = Number((gross * PLATFORM_COMMISSION_RATE).toFixed(2));
    const sellerNetPayout = Number(Math.max(0, gross - totalGatewayFee - platformCommission).toFixed(2));
    return {
        gross,
        totalGatewayFee,
        platformCommission,
        sellerNetPayout
    };
}

function getDefaultAddress() {
    if (savedUserAddress && savedUserAddress.trim()) return savedUserAddress.trim();
    if (currentUser && currentUser.address && currentUser.address.trim()) return currentUser.address.trim();
    return "Chennai, Tamil Nadu";
}

function setSavedAddress(addr) {
    const clean = (addr || "").trim();
    if (!clean) return;
    savedUserAddress = clean;
    try {
        localStorage.setItem("karigar_user_address", clean);
    } catch (e) {}
    if (currentUser) {
        currentUser.address = clean;
    }
}

function setSavedBuyerPhone(phone) {
    const clean = (phone || "").trim();
    if (!clean) return;
    savedBuyerPhone = clean;
    try {
        localStorage.setItem("karigar_buyer_phone", clean);
    } catch (e) {}
}

function setSavedSellerQrImage(qrImage) {
    if (!qrImage || typeof qrImage !== "string") return;
    savedSellerQrImage = qrImage;
    try {
        localStorage.setItem("karigar_seller_qr_image", qrImage);
    } catch (e) {}
}

function setSavedSellerBankDetails(bankDetails) {
    const clean = (bankDetails || "").trim() || DEFAULT_SELLER_UPI_ID;
    savedSellerBankDetails = clean;
    try {
        localStorage.setItem("karigar_seller_bank_details", clean);
    } catch (e) {}
}

function extractSellerUpiId() {
    const raw = (savedSellerBankDetails || "").trim();
    const match = raw.match(/[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+/);
    if (match) return match[0];
    return DEFAULT_SELLER_UPI_ID;
}

function buildUpiPaymentUri(upiId, payeeName, amountRupees, noteText) {
    const params = new URLSearchParams({
        pa: upiId,
        pn: payeeName || "KarigarAI Seller",
        am: Number(amountRupees).toFixed(2),
        cu: "INR",
        tn: noteText || "KarigarAI Order"
    });
    return `upi://pay?${params.toString()}`;
}

function renderGatewayQrFromUpiUri(upiUri, amountRupees, upiId) {
    const panel = document.getElementById("gatewayUpiQrPanel");
    const imgEl = document.getElementById("gatewayDynamicQrImg");
    const amtLabel = document.getElementById("gatewayQrAmountLabel");
    const upiLabel = document.getElementById("gatewayUpiIdLabel");

    const formattedAmt = "₹" + Number(amountRupees).toLocaleString("en-IN");
    if (amtLabel) amtLabel.innerText = formattedAmt;
    if (upiLabel) upiLabel.innerText = `UPI ID: ${upiId}`;

    if (imgEl) {
        imgEl.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=16&ecc=M&data=${encodeURIComponent(upiUri)}`;
    }

    if (panel) panel.classList.remove("hidden");
}

function hideGatewayQrPanel() {
    pendingGatewayOrderContext = null;
    const panel = document.getElementById("gatewayUpiQrPanel");
    if (panel) panel.classList.add("hidden");
}

async function confirmGatewayUpiPaymentDone() {
    if (!pendingGatewayOrderContext) return;
    const ctx = pendingGatewayOrderContext;
    hideGatewayQrPanel();

    await finalizePlacedOrder({
        targetProd: ctx.targetProd,
        name: ctx.name,
        qty: ctx.qty,
        split: ctx.split,
        paymentMethod: "Gateway",
        paymentStatus: "Paid via GPay UPI (Auto-Split)",
        gatewayPaymentId: "gpay_" + Date.now(),
        buyerName: ctx.buyerName,
        buyerPhone: ctx.buyerPhone,
        address: ctx.address
    });
}

function isEmailAlreadyVerified(email) {
    if (!email) return false;
    return verifiedEmailsList.includes(email.trim().toLowerCase());
}

function markEmailAsVerified(email) {
    if (!email) return;
    const clean = email.trim().toLowerCase();
    if (!verifiedEmailsList.includes(clean)) {
        verifiedEmailsList.push(clean);
        try {
            localStorage.setItem("karigar_verified_emails", JSON.stringify(verifiedEmailsList));
        } catch (e) {}
    }
}

function isSellerEmailLocked(email) {
    if (!email) return false;
    return lockedSellerEmails.includes(email.trim().toLowerCase());
}

function lockSellerEmail(email) {
    if (!email) return;
    const clean = email.trim().toLowerCase();
    if (!lockedSellerEmails.includes(clean)) {
        lockedSellerEmails.push(clean);
        try {
            localStorage.setItem("karigar_locked_seller_emails", JSON.stringify(lockedSellerEmails));
        } catch (e) {}
    }
}

function saveActiveSession() {
    try {
        if (currentUser) {
            localStorage.setItem("karigar_active_session", JSON.stringify(currentUser));
        } else {
            localStorage.removeItem("karigar_active_session");
        }
    } catch (e) {}
}

function loadActiveSession() {
    try {
        const raw = localStorage.getItem("karigar_active_session");
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        if (parsed.contact && isSellerEmailLocked(parsed.contact)) {
            parsed.role = "seller";
            parsed.roleLocked = true;
        }
        return parsed;
    } catch (e) {
        return null;
    }
}

let currentUser = null;
let customSellerProducts = [];
let customerOrdersList = [];
let bulkOrdersList = [];
let sellerBulkSettings = { moq: 20, leadDays: 7 };
let sellerNotifications = [];
let activeNotificationFilter = "all";
let activeCategoryFilter = "all";
let originalPreviewSrc = null;
let currentProcessedImage = null;
let voiceTranslationData = { original: "", english: "", hindi: "" };
let domTextNodes = [];
let originalDomTexts = new Map();
let activeOrderTargetProduct = null;
let activeDoorstepVerificationOrder = null;

const UI_DICTIONARY = {
    hi: {
        "KarigarAI": "कारीगरAI",
        "Smart Business for Artisans": "कारीगरों के लिए स्मार्ट व्यवसाय",
        "Artisan": "कारीगर",
        "Seller": "विक्रेता",
        "Buyer": "खरीदार",
        "Retailer": "खुदरा विक्रेता",
        "Add New Product": "नया उत्पाद जोड़ें",
        "Explore Available Products": "उपलब्ध उत्पाद देखें",
        "My Products": "मेरे उत्पाद",
        "Available Handmade Crafts": "उपलब्ध हस्तनिर्मित शिल्प",
        "Order Now 🛍": "अभी ऑर्डर करें 🛍"
    },
    ta: {
        "KarigarAI": "காரிகர்AI",
        "Smart Business for Artisans": "கைவினைஞர்களுக்கான ஸ்மார்ட் வணிகம்",
        "Artisan": "கைவினைஞர்",
        "Seller": "விற்பனையாளர்",
        "Buyer": "வாங்குபவர்",
        "Retailer": "சில்லறை விற்பனையாளர்",
        "Add New Product": "புதிய தயாரிப்பைச் சேர்",
        "Explore Available Products": "கிடைக்கும் தயாரிப்புகளை ஆராயுங்கள்",
        "My Products": "என் தயாரிப்புகள்",
        "Available Handmade Crafts": "கிடைக்கும் கைவினை பொருட்கள்",
        "Order Now 🛍": "இப்போது ஆர்டர் செய்க 🛍"
    }
};

const i18nCache = {
    hi: Object.assign({}, UI_DICTIONARY.hi),
    ta: Object.assign({}, UI_DICTIONARY.ta)
};

try {
    const savedProds = localStorage.getItem("karigar_custom_products");
    if (savedProds) customSellerProducts = JSON.parse(savedProds);
    const savedOrders = localStorage.getItem("karigar_customer_orders");
    if (savedOrders) customerOrdersList = JSON.parse(savedOrders);
    const savedBulkOrders = localStorage.getItem("karigar_bulk_orders");
    if (savedBulkOrders) bulkOrdersList = JSON.parse(savedBulkOrders);
    const savedBulkSettings = localStorage.getItem("karigar_bulk_settings");
    if (savedBulkSettings) sellerBulkSettings = Object.assign(seller
