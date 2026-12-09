/* ===================================================================
   KARIGARAI PROTOTYPE — 100% PURE HTML/CSS/JAVASCRIPT IMPLEMENTATION
   Role-Based Views (Buyer: Products Only | Seller: AI Tools & Studio)
   Cloud Firestore Real-Time Sync for Products, Bulk Orders & Alerts
=================================================================== */

// Firebase Config (From Firebase Project: karigarai-1c185)
const firebaseConfig = {
    apiKey: "AIzaSyAK0d0A4F4d25XZto9T0TLMFxzPWd8_v_Y",
    authDomain: "karigarai-1c185.firebaseapp.com",
    projectId: "karigarai-1c185",
    storageBucket: "karigarai-1c185.firebasestorage.app",
    messagingSenderId: "98581147725",
    appId: "1:98581147725:web:526762ce96317cb4b6ec04",
    measurementId: "G-9GRP6PV9G0"
};

let db = null;
if (typeof firebase !== "undefined") {
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    if (typeof firebase.firestore === "function") {
        db = firebase.firestore();
    }
}

// Google Apps Script Web App URL for 6-Digit Email OTP (New Deployment)
const GOOGLE_OTP_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxPTmVFLmHt3gDOkSfT37CN3H9pXsrHmRObuBy-NcdSehFOVL__rR7g4NIib8__UBnA/exec";

let generatedEmailOtp = null;
let otpExpiryTime = 0;
let isEmailOtpVerified = false;
let lastOtpEmail = "";
let isSellerAadhaarValid = false;

let verifiedEmailsList = [];
let lockedSellerEmails = [];
let savedUserAddress = "";
let savedBuyerPhone = "";
let savedSellerQrImage = "";

try {
    const savedEmails = localStorage.getItem("karigar_verified_emails");
    if (savedEmails) verifiedEmailsList = JSON.parse(savedEmails);
    const savedLocked = localStorage.getItem("karigar_locked_seller_emails");
    if (savedLocked) lockedSellerEmails = JSON.parse(savedLocked);
    savedUserAddress = localStorage.getItem("karigar_user_address") || "";
    savedBuyerPhone = localStorage.getItem("karigar_buyer_phone") || "";
    savedSellerQrImage = localStorage.getItem("karigar_seller_qr_image") || "";
} catch (e) {}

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
    if (!qrImage) return;
    savedSellerQrImage = qrImage;
    try {
        localStorage.setItem("karigar_seller_qr_image", qrImage);
    } catch (e) {}
}

function isMobileDeviceForUpi() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") || window.innerWidth <= 768;
}

function launchUpiAppOnMobile(appChoice, amountRupees, noteText) {
    const cleanNote = encodeURIComponent(noteText || "KarigarAI Order");
    const amt = encodeURIComponent(String(amountRupees || 1));
    const upiUri = `upi://pay?pa=seller@upi&pn=KarigarAI%20Seller&am=${amt}&cu=INR&tn=${cleanNote}`;

    if (/Android/i.test(navigator.userAgent || "")) {
        const pkg = appChoice === "Paytm" ? "net.one97.paytm" : "com.google.android.apps.nbu.paisa.user";
        const intentUrl = `intent://pay?pa=seller@upi&pn=KarigarAI%20Seller&am=${amt}&cu=INR&tn=${cleanNote}#Intent;scheme=upi;package=${pkg};end`;
        window.location.href = intentUrl;
        setTimeout(() => {
            window.location.href = upiUri;
        }, 500);
    } else {
        window.location.href = upiUri;
    }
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

// Global User State
let currentUser = null;

let customSellerProducts = [];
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

// Built-in Comprehensive UI Translation Dictionaries (Instant & Offline-Safe)
const UI_DICTIONARY = {
    hi: {
        "KarigarAI": "कारीगरAI",
        "Smart Business for Artisans": "कारीगरों के लिए स्मार्ट व्यवसाय",
        "Artisan": "कारीगर",
        "Seller": "विक्रेता",
        "Buyer": "खरीदार",
        "Retailer": "खुदरा विक्रेता",
        "AI-POWERED BUSINESS MANAGER": "AI-संचालित व्यवसाय प्रबंधक",
        "HANDMADE MARKETPLACE": "हस्तशिल्प मार्केटप्लेस",
        "Turn your craft into a digital business.": "अपने शिल्प को एक डिजिटल व्यवसाय में बदलें।",
        "Turn your craft": "अपने शिल्प को",
        "into a digital business.": "डिजिटल व्यवसाय में बदलें।",
        "Create professional product listings, discover competitive prices and reach buyers across India — with the power of AI.": "पेशेवर उत्पाद लिस्टिंग बनाएं, प्रतिस्पर्धी मूल्य खोजें और भारत भर के खरीदारों तक पहुंचें — AI की शक्ति के साथ।",
        "Discover authentic handmade crafts from skilled artisans across India with transparent pricing and direct ordering.": "पारदर्शी मूल्य निर्धारण और प्रत्यक्ष ऑर्डर के साथ पूरे भारत के कुशल कारीगरों से प्रामाणिक हस्तनिर्मित शिल्प खोजें।",
        "Add New Product": "नया उत्पाद जोड़ें",
        "Explore Available Products": "उपलब्ध उत्पाद देखें",
        "AI Catalog": "AI कैटलॉग",
        "Generated": "जनरेट हुआ",
        "Smart Price": "स्मार्ट मूल्य",
        "Products Listed": "सूचीबद्ध उत्पाद",
        "Potential Sales": "संभावित बिक्री",
        "Buyer Views": "खरीदार दृश्य",
        "Product Rating": "उत्पाद रेटिंग",
        "YOUR AI ASSISTANT": "आपका AI सहायक",
        "What would you like to do?": "आप क्या करना चाहेंगे?",
        "AI Image Studio": "AI इमेज स्टूडियो",
        "Turn ordinary product photos into professional e-commerce images.": "साधारण उत्पाद तस्वीरों को पेशेवर ई-कॉमर्स छवियों में बदलें।",
        "Background Removal · Lighting · Crop": "पृष्ठभूमि हटाना · प्रकाश · क्रॉप",
        "Smart Catalog": "स्मार्ट कैटलॉग",
        "Describe your product in your regional language and let AI do the rest.": "अपने उत्पाद का वर्णन अपनी क्षेत्रीय भाषा में करें और बाकी AI पर छोड़ दें।",
        "Voice · Translation · SEO": "आवाज़ · अनुवाद · SEO",
        "Dynamic Pricing": "गतिशील मूल्य निर्धारण",
        "Get an AI-powered competitive price based on costs and market trends.": "लागत और बाजार के रुझान के आधार पर AI-संचालित प्रतिस्पर्धी मूल्य प्राप्त करें।",
        "Market · Cost · Demand": "बाजार · लागत · मांग",
        "Bulk Orders": "थोक ऑर्डर",
        "Market Link": "मार्केट लिंक",
        "Connect your products with buyers, retailers and larger markets.": "अपने उत्पादों को खरीदारों, खुदरा विक्रेताओं और बड़े बाजारों से जोड़ें।",
        "B2B · Buyers · Government": "B2B · खरीदार · सरकार",
        "YOUR INVENTORY": "आपकी सूची",
        "My Products": "मेरे उत्पाद",
        "AUTHENTIC CATALOG": "प्रामाणिक कैटलॉग",
        "Available Handmade Crafts": "उपलब्ध हस्तनिर्मित शिल्प",
        "View All →": "सभी देखें →",
        "Order Now 🛍": "अभी ऑर्डर करें 🛍",
        "All Crafts": "सभी शिल्प",
        "STEP 01": "चरण 01",
        "STEP 02": "चरण 02",
        "STEP 03": "चरण 03",
        "STEP 04": "चरण 04"
    },
    ta: {
        "KarigarAI": "காரிகர்AI",
        "Smart Business for Artisans": "கைவினைஞர்களுக்கான ஸ்மார்ட் வணிகம்",
        "Artisan": "கைவினைஞர்",
        "Seller": "விற்பனையாளர்",
        "Buyer": "வாங்குபவர்",
        "Retailer": "சில்லறை விற்பனையாளர்",
        "AI-POWERED BUSINESS MANAGER": "AI-இயங்கும் வணிக மேலாளர்",
        "HANDMADE MARKETPLACE": "கைவினை சந்தை",
        "Turn your craft into a digital business.": "உங்கள் கைவினையை டிஜிட்டல் வணிகமாக மாற்றுங்கள்.",
        "Turn your craft": "உங்கள் கைவினையை",
        "into a digital business.": "டிஜிட்டல் வணிகமாக மாற்றுங்கள்.",
        "Create professional product listings, discover competitive prices and reach buyers across India — with the power of AI.": "தொழில்முறை தயாரிப்பு பட்டியல்களை உருவாக்குங்கள், சிறந்த விலைகளைக் கண்டறியுங்கள் மற்றும் இந்தியா முழுவதும் உள்ள வாங்குபவர்களை சென்றடையுங்கள் — AI ஆற்றலுடன்.",
        "Discover authentic handmade crafts from skilled artisans across India with transparent pricing and direct ordering.": "வெளிப்படையான விலை மற்றும் நேரடி ஆர்டருடன் இந்தியா முழுவதிலும் உள்ள திறமையான கைவினைஞர்களிடமிருந்து உண்மையான கைவினைப் பொருட்களைக் கண்டறியவும்.",
        "Add New Product": "புதிய தயாரிப்பைச் சேர்",
        "Explore Available Products": "கிடைக்கும் தயாரிப்புகளை ஆராயுங்கள்",
        "AI Catalog": "AI பட்டியல்",
        "Generated": "உருவாக்கப்பட்டது",
        "Smart Price": "ஸ்மார்ட் விலை",
        "Products Listed": "பட்டியலிடப்பட்ட தயாரிப்புகள்",
        "Potential Sales": "சாத்தியமான விற்பனை",
        "Buyer Views": "வாங்குபவர் பார்வைகள்",
        "Product Rating": "தயாரிப்பு மதிப்பீடு",
        "YOUR AI ASSISTANT": "உங்கள் AI உதவியாளர்",
        "What would you like to do?": "நீங்கள் என்ன செய்ய விரும்புகிறீர்கள்?",
        "AI Image Studio": "AI பட அரங்கம் (ஸ்டுடியோ)",
        "Turn ordinary product photos into professional e-commerce images.": "சாதாரண தயாரிப்பு புகைப்படங்களை தொழில்முறை இ-காமர்ஸ் படங்களாக மாற்றுங்கள்.",
        "Background Removal · Lighting · Crop": "பின்னணி நீக்கம் · வெளிச்சம் · வெட்டுதல்",
        "Smart Catalog": "ஸ்மார்ட் பட்டியல்",
        "Describe your product in your regional language and let AI do the rest.": "உங்கள் தயாரிப்பை உங்கள் தாய்மொழியில் விவரியுங்கள், மீதியை AI செய்யும்.",
        "Voice · Translation · SEO": "குரல் · மொழிபெயர்ப்பு · SEO",
        "Dynamic Pricing": "டைனமிக் விலை நிர்ணயம்",
        "Get an AI-powered competitive price based on costs and market trends.": "செலவுகள் மற்றும் சந்தை போக்குகளின் அடிப்படையில் AI-இயங்கும் போட்டி விலையைப் பெறுங்கள்.",
        "Market · Cost · Demand": "சந்தை · செலவு · தேவை",
        "Bulk Orders": "மொத்த ஆர்டர்கள்",
        "Market Link": "சந்தை இணைப்பு",
        "Connect your products with buyers, retailers and larger markets.": "உங்கள் தயாரிப்புகளை வாங்குபவர்கள், சில்லறை விற்பனையாளர்கள் மற்றும் பெரிய சந்தைகளுடன் இணைக்கவும்.",
        "B2B · Buyers · Government": "B2B · வாங்குபவர்கள் · அரசு",
        "YOUR INVENTORY": "உங்கள் இருப்பு",
        "My Products": "என் தயாரிப்புகள்",
        "AUTHENTIC CATALOG": "உண்மையான பட்டியல்",
        "Available Handmade Crafts": "கிடைக்கும் கைவினை பொருட்கள்",
        "View All →": "அனைத்தையும் காண்க →",
        "Order Now 🛍": "இப்போது ஆர்டர் செய்க 🛍",
        "All Crafts": "அனைத்து கைவினைகளும்",
        "STEP 01": "படி 01",
        "STEP 02": "படி 02",
        "STEP 03": "படி 03",
        "STEP 04": "படி 04"
    }
};

// Cache manager
const i18nCache = {
    hi: Object.assign({}, UI_DICTIONARY.hi),
    ta: Object.assign({}, UI_DICTIONARY.ta)
};

try {
    const savedHi = localStorage.getItem("karigar_i18n_hi");
    if (savedHi) Object.assign(i18nCache.hi, JSON.parse(savedHi));
    const savedTa = localStorage.getItem("karigar_i18n_ta");
    if (savedTa) Object.assign(i18nCache.ta, JSON.parse(savedTa));
    const savedProds = localStorage.getItem("karigar_custom_products");
    if (savedProds) customSellerProducts = JSON.parse(savedProds);
    const savedBulkOrders = localStorage.getItem("karigar_bulk_orders");
    if (savedBulkOrders) bulkOrdersList = JSON.parse(savedBulkOrders);
    const savedBulkSettings = localStorage.getItem("karigar_bulk_settings");
    if (savedBulkSettings) sellerBulkSettings = Object.assign(sellerBulkSettings, JSON.parse(savedBulkSettings));
    const savedNotifs = localStorage.getItem("karigar_seller_notifications");
    if (savedNotifs) sellerNotifications = JSON.parse(savedNotifs);
} catch (e) {
    console.warn("localStorage init error:", e);
}


/* ================= CLOUD FIRESTORE REAL-TIME SYNC ================= */

function compressImageForFirestore(dataUrl, maxDim = 480) {
    if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
        return Promise.resolve(dataUrl || null);
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.72));
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
    });
}

async function syncProductToCloud(productObj) {
    if (!db || !productObj || !productObj.id) return;
    try {
        const safeImage = await compressImageForFirestore(productObj.image, 480);
        const safeQrImage = await compressImageForFirestore(productObj.sellerQrImage, 320);
        await db.collection("products").doc(String(productObj.id)).set({
            id: String(productObj.id),
            name: String(productObj.name || "Handcrafted Craft"),
            subtitle: String(productObj.subtitle || "Handcrafted · Verified Artisan"),
            price: Number(productObj.price || 1250),
            category: String(productObj.category || "textile"),
            stock: Math.max(0, Number(productObj.stock ?? 0)),
            image: safeImage || null,
            sellerQrImage: safeQrImage || null,
            createdAt: Number(productObj.createdAt || Date.now())
        }, { merge: true });
    } catch (err) {
        console.warn("Firestore product write warning:", err);
    }
}

async function deleteProductFromCloud(productId) {
    if (!db || !productId) return;
    try {
        await db.collection("products").doc(String(productId)).delete();
    } catch (err) {
        console.warn("Firestore product delete warning:", err);
    }
}

async function syncNotificationToCloud(notifObj) {
    if (!db || !notifObj || !notifObj.id) return;
    try {
        await db.collection("notifications").doc(String(notifObj.id)).set({
            id: String(notifObj.id),
            title: String(notifObj.title || ""),
            detail: String(notifObj.detail || ""),
            time: String(notifObj.time || ""),
            read: Boolean(notifObj.read),
            createdAt: Number(notifObj.createdAt || Date.now())
        }, { merge: true });
    } catch (err) {
        console.warn("Firestore notification write warning:", err);
    }
}

async function syncBulkOrderToCloud(bulkObj) {
    if (!db || !bulkObj || !bulkObj.id) return;
    try {
        await db.collection("bulkOrders").doc(String(bulkObj.id)).set({
            id: String(bulkObj.id),
            target: String(bulkObj.target || ""),
            qty: Number(bulkObj.qty || 20),
            buyerPhone: String(bulkObj.buyerPhone || ""),
            notes: String(bulkObj.notes || ""),
            buyerName: String(bulkObj.buyerName || "Buyer"),
            status: String(bulkObj.status || "Pending"),
            createdAt: Number(bulkObj.createdAt || Date.now())
        }, { merge: true });
    } catch (err) {
        console.warn("Firestore bulk order write warning:", err);
    }
}

async function syncBulkSettingsToCloud(settingsObj) {
    if (!db || !settingsObj) return;
    try {
        await db.collection("settings").doc("bulkTerms").set({
            moq: Number(settingsObj.moq || 20),
            leadDays: Number(settingsObj.leadDays || 7)
        }, { merge: true });
    } catch (err) {
        console.warn("Firestore bulk settings write warning:", err);
    }
}

function initCloudRealtimeSync() {
    if (!db) return;

    // 1. Real-time Products collection (visible in Incognito & GitHub Pages)
    db.collection("products").onSnapshot((snapshot) => {
        const cloudProducts = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            if (data && data.name) {
                cloudProducts.push(Object.assign({ id: doc.id }, data));
            }
        });
        cloudProducts.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        customSellerProducts = cloudProducts;
        try {
            localStorage.setItem("karigar_custom_products", JSON.stringify(customSellerProducts));
        } catch (e) {}
        renderCustomProductsToBuyerGrid();
    }, (err) => {
        console.warn("Firestore products listener error:", err);
    });

    // 2. Real-time Seller Notifications
    db.collection("notifications").onSnapshot((snapshot) => {
        const cloudNotifs = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            if (data && data.title) {
                cloudNotifs.push(Object.assign({ id: doc.id }, data));
            }
        });
        cloudNotifs.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        sellerNotifications = cloudNotifs;
        saveSellerNotifications();
        renderSellerNotifications();
    }, (err) => {
        console.warn("Firestore notifications listener error:", err);
    });

    // 3. Real-time Bulk Orders
    db.collection("bulkOrders").onSnapshot((snapshot) => {
        const cloudBulk = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            if (data && data.target) {
                cloudBulk.push(Object.assign({ id: doc.id }, data));
            }
        });
        cloudBulk.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        bulkOrdersList = cloudBulk;
        try {
            localStorage.setItem("karigar_bulk_orders", JSON.stringify(bulkOrdersList));
        } catch (e) {}
        renderSellerBulkOrders();
    }, (err) => {
        console.warn("Firestore bulkOrders listener error:", err);
    });

    // 4. Real-time Bulk Settings
    db.collection("settings").doc("bulkTerms").onSnapshot((doc) => {
        if (doc.exists) {
            const data = doc.data() || {};
            sellerBulkSettings = {
                moq: Number(data.moq || 20),
                leadDays: Number(data.leadDays || 7)
            };
            try {
                localStorage.setItem("karigar_bulk_settings", JSON.stringify(sellerBulkSettings));
            } catch (e) {}
            syncBulkSettingsUI();
        }
    }, (err) => {
        console.warn("Firestore bulkTerms listener error:", err);
    });
}


/* ================= SELLER ORDER NOTIFICATIONS (READ / UNREAD) ================= */

function saveSellerNotifications() {
    try {
        localStorage.setItem("karigar_seller_notifications", JSON.stringify(sellerNotifications));
    } catch (e) {}
}

function addSellerNotification(title, detail) {
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const newNotif = {
        id: "notif_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        title,
        detail,
        time: nowTime,
        read: false,
        createdAt: Date.now()
    };
    sellerNotifications.unshift(newNotif);
    saveSellerNotifications();
    renderSellerNotifications();
    syncNotificationToCloud(newNotif);
}

function setNotificationFilter(filterType, buttonElem) {
    activeNotificationFilter = filterType;
    ["notifFilterAll", "notifFilterUnread", "notifFilterRead"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("active");
    });
    if (buttonElem) buttonElem.classList.add("active");
    renderSellerNotifications();
}

function toggleNotificationReadState(notifId) {
    let updatedItem = null;
    sellerNotifications = sellerNotifications.map(n => {
        if (n.id === notifId) {
            updatedItem = Object.assign({}, n, { read: !n.read });
            return updatedItem;
        }
        return n;
    });
    saveSellerNotifications();
    renderSellerNotifications();
    if (updatedItem) syncNotificationToCloud(updatedItem);
}

function markAllNotificationsRead() {
    sellerNotifications = sellerNotifications.map(n => Object.assign({}, n, { read: true }));
    saveSellerNotifications();
    renderSellerNotifications();
    sellerNotifications.forEach(n => syncNotificationToCloud(n));
}

function renderSellerNotifications() {
    const listEl = document.getElementById("sellerNotificationsList");
    const badgeEl = document.getElementById("sellerUnreadBadge");

    const unreadCount = sellerNotifications.filter(n => !n.read).length;
    if (badgeEl) {
        badgeEl.innerText = `${unreadCount} Unread`;
        badgeEl.style.background = unreadCount > 0 ? "#fef6e7" : "#f3f4f6";
        badgeEl.style.color = unreadCount > 0 ? "#8b6528" : "#6b7280";
    }

    if (!listEl) return;

    const filtered = sellerNotifications.filter(n => {
        if (activeNotificationFilter === "unread") return !n.read;
        if (activeNotificationFilter === "read") return n.read;
        return true;
    });

    if (filtered.length === 0) {
        listEl.innerHTML = `
            <p style="padding: 14px; border: 1px dashed var(--border); border-radius: 12px; color: var(--text-light); font-size: 13px; text-align: center;">
                ${activeNotificationFilter === "unread"
                    ? "No unread order notifications."
                    : activeNotificationFilter === "read"
                        ? "No read order notifications yet."
                        : "No order notifications yet. When a buyer orders a product, it will appear here."}
            </p>
        `;
        return;
    }

    listEl.innerHTML = filtered.map(n => `
        <div style="border: 1px solid ${n.read ? "var(--border)" : "#d99b3d"}; background: ${n.read ? "#fcfbf8" : "#fffdf7"}; border-radius: 12px; padding: 12px 14px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;">
            <div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: ${n.read ? "#e5e7eb" : "#dcfce7"}; color: ${n.read ? "#4b5563" : "#166534"};">${n.read ? "READ" : "UNREAD"}</span>
                    <strong style="font-size: 13.5px;">${n.title}</strong>
                    <span style="font-size: 11px; color: var(--text-light);">${n.time}</span>
                </div>
                <div style="font-size: 12.5px; color: var(--text-light); margin-top: 4px;">${n.detail}</div>
            </div>
            <button type="button" class="switch-role-btn" onclick="toggleNotificationReadState('${n.id}')">
                ${n.read ? "Mark Unread" : "Mark Read"}
            </button>
        </div>
    `).join("");
}


/* ================= BULK ORDERS & BULK PUBLISH (SELLER & BUYER) ================= */

function syncBulkSettingsUI() {
    const moqInput = document.getElementById("sellerBulkMoqInput");
    const leadInput = document.getElementById("sellerBulkLeadInput");
    const moqDisplay = document.getElementById("sellerBulkMoqDisplay");
    const leadDisplay = document.getElementById("sellerBulkLeadDisplay");

    if (moqInput) moqInput.value = sellerBulkSettings.moq;
    if (leadInput) leadInput.value = sellerBulkSettings.leadDays;
    if (moqDisplay) moqDisplay.innerText = `${sellerBulkSettings.moq} pcs`;
    if (leadDisplay) leadDisplay.innerText = `Estimated lead time: ${sellerBulkSettings.leadDays} days for wholesale orders.`;

    const bMoq = document.getElementById("clusterMoqBamboo");
    const bLead = document.getElementById("clusterLeadBamboo");
    const tMoq = document.getElementById("clusterMoqTextile");
    const tLead = document.getElementById("clusterLeadTextile");
    const pMoq = document.getElementById("clusterMoqPottery");
    const pLead = document.getElementById("clusterLeadPottery");

    if (bMoq) bMoq.innerText = `${sellerBulkSettings.moq} pcs`;
    if (bLead) bLead.innerText = `${sellerBulkSettings.leadDays} days`;
    if (tMoq) tMoq.innerText = `${Math.max(1, Math.round(sellerBulkSettings.moq / 2))} pcs`;
    if (tLead) tLead.innerText = `${sellerBulkSettings.leadDays + 3} days`;
    if (pMoq) pMoq.innerText = `${sellerBulkSettings.moq * 2} pcs`;
    if (pLead) pLead.innerText = `${Math.max(1, sellerBulkSettings.leadDays - 2)} days`;
}

function saveSellerBulkSettings() {
    const moq = Math.max(1, Number(document.getElementById("sellerBulkMoqInput")?.value) || 20);
    const leadDays = Math.max(1, Number(document.getElementById("sellerBulkLeadInput")?.value) || 7);

    sellerBulkSettings = { moq, leadDays };
    try {
        localStorage.setItem("karigar_bulk_settings", JSON.stringify(sellerBulkSettings));
    } catch (e) {}

    syncBulkSettingsToCloud(sellerBulkSettings);
    syncBulkSettingsUI();
    alert(`✓ Bulk order terms updated: Min ${moq} pcs · ${leadDays} days lead time.`);
}

function parseBulkLinesToProducts(rawText) {
    const lines = (rawText || "")
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);

    const created = [];

    lines.forEach((line, index) => {
        const parts = line.split(",").map(p => p.trim());
        const name = parts[0];
        if (!name) return;

        const price = Math.max(1, Number((parts[1] || "1250").replace(/[^\d.]/g, "")) || 1250);
        const stock = Math.max(0, Number((parts[2] || sellerBulkSettings.moq || 10).replace(/[^\d.]/g, "")) || 0);
        const subtitle = parts.slice(3).join(", ").trim() || "Handcrafted · Verified Artisan";
        const category = detectCraftCategory(`${name} ${subtitle}`);

        created.push({
            id: `prod_${Date.now()}_${index}`,
            name,
            subtitle: subtitle.slice(0, 65),
            price,
            category,
            stock,
            image: currentProcessedImage || null,
            sellerQrImage: savedSellerQrImage || null,
            createdAt: Date.now() + index
        });
    });

    return created;
}

async function publishBulkProducts() {
    const textarea = document.getElementById("bulkProductsInput");
    const rawText = textarea ? textarea.value : "";
    const newItems = parseBulkLinesToProducts(rawText);

    if (newItems.length === 0) {
        alert("Please enter at least one product line (e.g. Bamboo Basket, 650, 20, Handmade).");
        return;
    }

    customSellerProducts = newItems.concat(customSellerProducts);
    try {
        localStorage.setItem("karigar_custom_products", JSON.stringify(customSellerProducts));
    } catch (e) {}

    for (const item of newItems) {
        await syncProductToCloud(item);
    }

    renderCustomProductsToBuyerGrid();
    if (textarea) textarea.value = "";

    alert(`🎉 Published ${newItems.length} product(s) in bulk! They are now live across all browsers and Incognito.`);
}

function handleBulkCsvUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        const content = String(e.target.result || "");
        const textarea = document.getElementById("bulkProductsInput");
        if (textarea) {
            textarea.value = textarea.value.trim()
                ? `${textarea.value.trim()}\n${content.trim()}`
                : content.trim();
        }
        event.target.value = "";
    };
    reader.readAsText(file);
}

function renderSellerBulkOrders() {
    syncBulkSettingsUI();

    const listEl = document.getElementById("sellerBulkRequestsList");
    const totalEl = document.getElementById("bulkRequestsCount");
    const acceptedEl = document.getElementById("bulkAcceptedCount");
    const pendingEl = document.getElementById("bulkPendingCount");

    const acceptedCount = bulkOrdersList.filter(item => item.status === "Accepted").length;
    const pendingCount = bulkOrdersList.filter(item => item.status === "Pending").length;

    if (totalEl) totalEl.innerText = String(bulkOrdersList.length);
    if (acceptedEl) acceptedEl.innerText = String(acceptedCount);
    if (pendingEl) pendingEl.innerText = String(pendingCount);

    if (!listEl) return;

    if (bulkOrdersList.length === 0) {
        listEl.innerHTML = `
            <p style="padding: 20px; border: 1px dashed var(--border); border-radius: 12px; color: var(--text-light); font-size: 13px; text-align: center;">
                No incoming bulk order requests yet. Buyer bulk quote inquiries will appear here.
            </p>
        `;
        return;
    }

    listEl.innerHTML = bulkOrdersList.map(req => `
        <div style="border: 1px solid var(--border); border-radius: 14px; padding: 16px; background: #fcfbf8; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;">
            <div>
                <strong>${req.target}</strong> · <span style="font-size: 12px; color: var(--text-light);">Qty: <strong>${req.qty} pcs</strong> · Buyer: ${req.buyerName}${req.buyerPhone ? ` · Phone: <strong>${req.buyerPhone}</strong>` : ""}</span>
                <div style="font-size: 12px; color: var(--text-light); margin-top: 4px;">${req.notes}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: ${req.status === "Accepted" ? "#dcfce7" : req.status === "Declined" ? "#fee2e2" : "#fef6e7"}; color: ${req.status === "Accepted" ? "#166534" : req.status === "Declined" ? "#991b1b" : "#8b6528"};">${req.status}</span>
                <button type="button" class="buy-btn" onclick="updateBulkRequestStatus('${req.id}', 'Accepted')">Accept</button>
                <button type="button" class="switch-role-btn" onclick="updateBulkRequestStatus('${req.id}', 'Declined')">Decline</button>
            </div>
        </div>
    `).join("");
}

function updateBulkRequestStatus(requestId, status) {
    let updatedReq = null;
    bulkOrdersList = bulkOrdersList.map(item => {
        if (item.id === requestId) {
            updatedReq = Object.assign({}, item, { status });
            return updatedReq;
        }
        return item;
    });
    try {
        localStorage.setItem("karigar_bulk_orders", JSON.stringify(bulkOrdersList));
    } catch (e) {}
    if (updatedReq) syncBulkOrderToCloud(updatedReq);
    renderSellerBulkOrders();
}

function openBulkOrderModal(targetLabel) {
    const modal = document.getElementById("bulkOrderModal");
    const targetInput = document.getElementById("bulkTargetName");
    const qtyInput = document.getElementById("bulkQtyInput");
    const phoneInput = document.getElementById("bulkBuyerPhone");
    const notesInput = document.getElementById("bulkNotesInput");

    if (targetInput) targetInput.value = targetLabel || "Bulk Craft Order";
    if (qtyInput) qtyInput.value = String(sellerBulkSettings.moq || 20);
    if (phoneInput) phoneInput.value = savedBuyerPhone;
    if (notesInput) notesInput.value = "";
    if (modal) modal.classList.remove("hidden");
}

function closeBulkOrderModal() {
    const modal = document.getElementById("bulkOrderModal");
    if (modal) modal.classList.add("hidden");
}

function handleBulkOrderSubmit(event) {
    event.preventDefault();
    const target = document.getElementById("bulkTargetName")?.value || "Bulk Craft Order";
    const qty = Math.max(1, Number(document.getElementById("bulkQtyInput")?.value) || 20);
    const phoneInput = document.getElementById("bulkBuyerPhone");
    const buyerPhone = (phoneInput && phoneInput.value.trim()) || "";
    const notes = document.getElementById("bulkNotesInput")?.value.trim() || "";
    const buyerName = (currentUser && currentUser.name) || "Retailer Buyer";

    if (!/^[6-9][0-9]{9}$/.test(buyerPhone)) {
        alert("Please enter a valid 10-digit buyer mobile number.");
        if (phoneInput) phoneInput.focus();
        return;
    }

    setSavedBuyerPhone(buyerPhone);

    const newBulkReq = {
        id: "bulk_" + Date.now(),
        target,
        qty,
        buyerPhone,
        notes,
        buyerName,
        status: "Pending",
        createdAt: Date.now()
    };

    bulkOrdersList.unshift(newBulkReq);
    try {
        localStorage.setItem("karigar_bulk_orders", JSON.stringify(bulkOrdersList));
    } catch (e) {}

    syncBulkOrderToCloud(newBulkReq);

    addSellerNotification(
        `New Bulk Quote Request: ${target} (${qty} pcs)`,
        `Buyer: ${buyerName} · Phone: ${buyerPhone} · Qty: ${qty} pcs · Notes: ${notes}`
    );

    renderSellerBulkOrders();
    closeBulkOrderModal();

    alert(
        `📦 Bulk Request Sent!\n\n` +
        `Target: ${target}\n` +
        `Quantity: ${qty} pcs\n` +
        `Buyer: ${buyerName} (${buyerPhone})\n` +
        `Sent to Seller Bulk Orders & Notifications.`
    );
}


/* ================= USER AUTH, EMAIL OTP & SELLER ROLE LOCK ================= */

let selectedRoleInModal = "seller";

function isCurrentUserRoleLocked() {
    return Boolean(
        currentUser &&
        currentUser.role === "seller" &&
        (currentUser.roleLocked || isSellerEmailLocked(currentUser.contact))
    );
}

function syncRoleAddressFieldVisibility(role) {
    const buyerAddressBlock = document.getElementById("buyerAddressBlock");
    const sellerPaymentBlock = document.getElementById("sellerPaymentSetupBlock");
    const addressInput = document.getElementById("authUserAddress");
    const qrWrap = document.getElementById("sellerQrPreviewWrap");
    const qrImg = document.getElementById("sellerQrPreviewImg");
    const isBuyer = role === "buyer";

    if (buyerAddressBlock) {
        if (isBuyer) {
            buyerAddressBlock.classList.remove("hidden");
        } else {
            buyerAddressBlock.classList.add("hidden");
        }
    }

    if (sellerPaymentBlock) {
        if (!isBuyer) {
            sellerPaymentBlock.classList.remove("hidden");
        } else {
            sellerPaymentBlock.classList.add("hidden");
        }
    }

    if (qrWrap && qrImg && savedSellerQrImage) {
        qrImg.src = savedSellerQrImage;
        qrWrap.classList.remove("hidden");
    }

    if (addressInput) {
        addressInput.required = isBuyer;
        if (isBuyer && !addressInput.value.trim()) {
            addressInput.value = getDefaultAddress();
        }
    }
}

function handleSellerQrChange(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (e) {
        const compressed = await compressImageForFirestore(e.target.result, 320);
        if (compressed) {
            setSavedSellerQrImage(compressed);
            const qrWrap = document.getElementById("sellerQrPreviewWrap");
            const qrImg = document.getElementById("sellerQrPreviewImg");
            if (qrImg) qrImg.src = compressed;
            if (qrWrap) qrWrap.classList.remove("hidden");
        }
    };
    reader.readAsDataURL(file);
}

function resetOtpState(message = "") {
    generatedEmailOtp = null;
    otpExpiryTime = 0;
    isEmailOtpVerified = false;
    lastOtpEmail = "";

    const otpInput = document.getElementById("otpInput");
    const otpRow = document.getElementById("otpVerifyRow");
    const statusText = document.getElementById("otpStatusText");

    if (otpInput) otpInput.value = "";
    if (otpRow) otpRow.style.display = "none";
    if (statusText) {
        statusText.style.color = "#6b7280";
        statusText.innerText = message;
    }
}

function openAuthModal() {
    const modal = document.getElementById("authModal");
    if (modal) {
        modal.classList.remove("hidden");
        const targetRole = isCurrentUserRoleLocked()
            ? "seller"
            : ((currentUser && currentUser.role) || "seller");
        selectRole(targetRole);
        resetOtpState("");
    }
}

function closeAuthModal() {
    if (!currentUser) {
        alert("Please complete login to continue into KarigarAI.");
        return;
    }
    const modal = document.getElementById("authModal");
    if (modal) modal.classList.add("hidden");
}

function selectRole(role) {
    if (role === "buyer" && isCurrentUserRoleLocked()) {
        alert("This Seller account is locked to Seller mode and cannot switch to Buyer.");
        role = "seller";
    }

    selectedRoleInModal = role;
    const sellerCard = document.getElementById("roleCardSeller");
    const buyerCard = document.getElementById("roleCardBuyer");
    const submitBtn = document.getElementById("authSubmitBtn");
    const nameInput = document.getElementById("authUserName");
    const aadhaarBlock = document.getElementById("sellerAadhaarBlock");

    if (role === "seller") {
        if (sellerCard) sellerCard.classList.add("active");
        if (buyerCard) buyerCard.classList.remove("active");
        if (aadhaarBlock) aadhaarBlock.classList.remove("hidden");
        if (submitBtn) submitBtn.innerText = "✦ Enter KarigarAI as Seller";
        if (nameInput && (!nameInput.value || nameInput.value.includes("Buyer") || nameInput.value.includes("Retailer"))) {
            nameInput.value = "Ramesh Kumar (Artisan)";
        }
    } else {
        if (buyerCard) buyerCard.classList.add("active");
        if (sellerCard) sellerCard.classList.remove("active");
        if (aadhaarBlock) aadhaarBlock.classList.add("hidden");
        if (submitBtn) submitBtn.innerText = "🛍 Enter KarigarAI as Buyer";
        if (nameInput && (!nameInput.value || nameInput.value.includes("Artisan"))) {
            nameInput.value = "Priya Sharma (Craft Boutique Buyer)";
        }
    }

    syncRoleAddressFieldVisibility(role);
}

function checkImageSharpness(imgElement) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const width = 400;
    const scale = width / (imgElement.naturalWidth || imgElement.width || 400);
    const height = Math.round((imgElement.naturalHeight || imgElement.height || 300) * scale);

    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(imgElement, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height).data;
    const gray = new Float32Array(width * height);

    for (let i = 0, j = 0; i < imgData.length; i += 4, j++) {
        gray[j] = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
    }

    let sum = 0;
    let sumSq = 0;
    let count = 0;

    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const idx = y * width + x;
            const laplacian =
                gray[idx - width] +
                gray[idx - 1] -
                4 * gray[idx] +
                gray[idx + 1] +
                gray[idx + width];
            sum += laplacian;
            sumSq += laplacian * laplacian;
            count++;
        }
    }

    const mean = sum / count;
    return sumSq / count - mean * mean;
}

async function checkCardFaceClear(imgElement) {
    if ("FaceDetector" in window) {
        try {
            const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 2 });
            const faces = await detector.detect(imgElement);
            return faces.length > 0;
        } catch (e) {
            return true;
        }
    }
    return true;
}

function showAadhaarError(message) {
    const promptEl = document.getElementById("sellerAadhaarPrompt");
    const selectedEl = document.getElementById("sellerAadhaarSelected");
    const errorEl = document.getElementById("sellerAadhaarError");
    const dropzone = document.getElementById("sellerAadhaarDropzone");

    isSellerAadhaarValid = false;
    if (promptEl) promptEl.style.display = "block";
    if (selectedEl) selectedEl.style.display = "none";
    if (dropzone) dropzone.style.borderColor = "#dc2626";
    if (errorEl) {
        errorEl.style.display = "block";
        errorEl.innerText = message;
    }
    alert(message);
}

async function handleSellerAadhaarChange(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const promptEl = document.getElementById("sellerAadhaarPrompt");
    const selectedEl = document.getElementById("sellerAadhaarSelected");
    const errorEl = document.getElementById("sellerAadhaarError");
    const dropzone = document.getElementById("sellerAadhaarDropzone");

    isSellerAadhaarValid = false;
    if (errorEl) errorEl.style.display = "none";

    if (!file.type.startsWith("image/")) {
        showAadhaarError("Error: Please upload a clear JPG or PNG image of a valid ID card.");
        event.target.value = "";
        return;
    }

    if (promptEl) promptEl.style.display = "none";
    if (selectedEl) {
        selectedEl.style.display = "block";
        selectedEl.style.color = "#8b6528";
        selectedEl.innerHTML = "⏳ Verifying card clarity, face & ID details...";
    }

    try {
        const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

        const imgElem = await loadImageElement(dataUrl);

        const sharpnessScore = checkImageSharpness(imgElem);
        if (sharpnessScore < 65) {
            showAadhaarError("Error: Image is blurry or unclear. Upload a valid card.");
            event.target.value = "";
            return;
        }

        const hasClearFace = await checkCardFaceClear(imgElem);
        if (!hasClearFace) {
            showAadhaarError("Error: Photo/face on the card is not clear. Upload a valid card.");
            event.target.value = "";
            return;
        }

        if (typeof Tesseract !== "undefined") {
            const ocrResult = await Tesseract.recognize(dataUrl, "eng");
            const rawText = (ocrResult.data.text || "").toLowerCase();

            const hasCardKeywords =
                rawText.includes("government of india") ||
                rawText.includes("unique identification") ||
                rawText.includes("aadhaar") ||
                rawText.includes("aadhar") ||
                rawText.includes("dob") ||
                rawText.includes("year of birth") ||
                rawText.includes("male") ||
                rawText.includes("female");

            const hasIdNumberPattern =
                /\b\d{4}\s?\d{4}\s?\d{4}\b/.test(rawText) ||
                /\b[x*]{4}\s?[x*]{4}\s?\d{4}\b/i.test(rawText);

            if (!hasCardKeywords && !hasIdNumberPattern) {
                showAadhaarError("Error: Invalid image. Upload a valid card.");
                event.target.value = "";
                return;
            }
        }

        isSellerAadhaarValid = true;
        if (dropzone) dropzone.style.borderColor = "#166534";
        if (selectedEl) {
            selectedEl.style.display = "block";
            selectedEl.style.color = "#166534";
            selectedEl.innerHTML = `✓ Verified Valid Card: <span id="sellerAadhaarFileName">${file.name}</span>`;
        }
    } catch (err) {
        console.error("ID verification error:", err);
        showAadhaarError("Error: Could not read image. Upload a valid card.");
        event.target.value = "";
    }
}

async function sendEmailOtp() {
    const contactInput = document.getElementById("authUserContact");
    const nameInput = document.getElementById("authUserName");
    const statusText = document.getElementById("otpStatusText");
    const sendBtn = document.getElementById("sendOtpBtn");
    const otpRow = document.getElementById("otpVerifyRow");

    const email = contactInput ? contactInput.value.trim() : "";
    const userName = nameInput ? nameInput.value.trim() : "KarigarAI User";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        alert("Please enter a valid email address first.");
        if (contactInput) contactInput.focus();
        return;
    }

    if (!GOOGLE_OTP_SCRIPT_URL) {
        alert("Google Apps Script Web App URL is missing.");
        return;
    }

    generatedEmailOtp = Math.floor(100000 + Math.random() * 900000).toString();
    otpExpiryTime = Date.now() + 5 * 60 * 1000;
    isEmailOtpVerified = false;
    lastOtpEmail = email.toLowerCase();

    if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.innerText = "Sending...";
    }
    if (statusText) {
        statusText.style.color = "#6b7280";
        statusText.innerText = "Sending 6-digit OTP to " + email + "...";
    }

    try {
        const payload = JSON.stringify({
            email: email,
            otp: generatedEmailOtp,
            name: userName
        });

        try {
            const res = await fetch(GOOGLE_OTP_SCRIPT_URL, {
                method: "POST",
                headers: { "Content-Type": "text/plain" },
                body: payload
            });
            if (res.ok) {
                const resultJson = await res.json().catch(() => null);
                if (resultJson && resultJson.status === "error") {
                    throw new Error(resultJson.message || "Apps Script returned error");
                }
            }
        } catch (corsOrNetErr) {
            await fetch(GOOGLE_OTP_SCRIPT_URL, {
                method: "POST",
                mode: "no-cors",
                headers: { "Content-Type": "text/plain" },
                body: payload
            });
        }

        if (otpRow) otpRow.style.display = "flex";
        if (statusText) {
            statusText.style.color = "#166534";
            statusText.innerText = "✓ 6-digit OTP sent to " + email + " (check Spam/Inbox, valid 5 mins).";
        }
        if (sendBtn) sendBtn.innerText = "Resend OTP";
    } catch (error) {
        console.error("OTP send error:", error);
        if (statusText) {
            statusText.style.color = "#dc2626";
            statusText.innerText = "Could not send OTP: " + error.message;
        }
        if (sendBtn) sendBtn.innerText = "Send OTP";
    } finally {
        if (sendBtn) sendBtn.disabled = false;
    }
}

function verifyEmailOtp() {
    const otpInput = document.getElementById("otpInput");
    const statusText = document.getElementById("otpStatusText");
    const contactInput = document.getElementById("authUserContact");
    const enteredOtp = otpInput ? otpInput.value.trim() : "";

    if (!generatedEmailOtp) {
        alert("Please click 'Send OTP' first.");
        return;
    }

    if (Date.now() > otpExpiryTime) {
        isEmailOtpVerified = false;
        if (statusText) {
            statusText.style.color = "#dc2626";
            statusText.innerText = "✗ OTP expired. Click 'Resend OTP' for a new code.";
        }
        return;
    }

    if (enteredOtp === generatedEmailOtp) {
        isEmailOtpVerified = true;
        const currentEmail = contactInput ? contactInput.value.trim().toLowerCase() : lastOtpEmail;
        if (currentEmail) markEmailAsVerified(currentEmail);
        if (statusText) {
            statusText.style.color = "#166534";
            statusText.innerText = "✓ Email OTP verified!";
        }
    } else {
        isEmailOtpVerified = false;
        if (statusText) {
            statusText.style.color = "#dc2626";
            statusText.innerText = "✗ Invalid 6-digit OTP. Please try again.";
        }
    }
}

async function handleGoogleAuthUser(user) {
    if (!user) return;
    const displayName = user.displayName || "KarigarAI User";
    const email = (user.email || "").trim();

    const nameInput = document.getElementById("authUserName");
    const contactInput = document.getElementById("authUserContact");
    if (nameInput) nameInput.value = displayName;
    if (contactInput) contactInput.value = email;

    if (!email) {
        alert("Google account email not found. Please enter your email address.");
        return;
    }

    if (isEmailAlreadyVerified(email)) {
        isEmailOtpVerified = true;
        lastOtpEmail = email.toLowerCase();
        applyUserLogin(selectedRoleInModal, displayName, email, true);
        closeAuthModal();
        return;
    }

    isEmailOtpVerified = false;
    const statusText = document.getElementById("otpStatusText");
    if (statusText) {
        statusText.style.color = "#8b6528";
        statusText.innerText = "New Google account detected. Sending 6-digit OTP to " + email + "...";
    }

    await sendEmailOtp();
    const otpInput = document.getElementById("otpInput");
    if (otpInput) otpInput.focus();
}

async function loginWithGoogle() {
    if (typeof firebase === "undefined" || !firebase.apps.length) {
        alert("Firebase SDK not initialized. Please check your internet connection.");
        return;
    }

    const provider = new firebase.auth.GoogleAuthProvider();

    try {
        const result = await firebase.auth().signInWithPopup(provider);
        await handleGoogleAuthUser(result.user);
    } catch (error) {
        if (
            error &&
            (error.code === "auth/popup-blocked" ||
                error.code === "auth/operation-not-supported-in-this-environment" ||
                error.code === "auth/popup-closed-by-user")
        ) {
            await firebase.auth().signInWithRedirect(provider);
            return;
        }
        console.error("Google Sign-In Error:", error);
        alert("Google Sign-In failed: " + error.message);
    }
}

function quickLogin(role) {
    if (role === "buyer" && isCurrentUserRoleLocked()) {
        alert("This Seller account is locked to Seller mode and cannot switch to Buyer.");
        return;
    }
    selectRole(role);
    const nameInput = document.getElementById("authUserName");
    const contactInput = document.getElementById("authUserContact");
    const addressInput = document.getElementById("authUserAddress");

    if (role === "seller") {
        nameInput.value = "Ramesh Kumar (Artisan)";
        contactInput.value = "demo.seller@karigarai.in";
    } else {
        nameInput.value = "Priya Sharma (Craft Boutique Buyer)";
        contactInput.value = "demo.buyer@karigarai.in";
    }

    const address = role === "buyer"
        ? ((addressInput && addressInput.value.trim()) || getDefaultAddress())
        : "";
    if (address) setSavedAddress(address);

    markEmailAsVerified(contactInput.value);
    isEmailOtpVerified = true;
    applyUserLogin(role, nameInput.value, contactInput.value, false, address);
    closeAuthModal();
}

function handleAuthSubmit(event) {
    event.preventDefault();
    const nameInput = document.getElementById("authUserName");
    const contactInput = document.getElementById("authUserContact");
    const addressInput = document.getElementById("authUserAddress");
    const otpInput = document.getElementById("otpInput");

    const name = nameInput ? nameInput.value.trim() : "User";
    const contact = contactInput ? contactInput.value.trim() : "";
    const normalizedEmail = contact.toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
        alert("Please enter a valid email address and verify the 6-digit OTP.");
        return;
    }

    if (!isEmailAlreadyVerified(normalizedEmail)) {
        if (!isEmailOtpVerified || normalizedEmail !== lastOtpEmail) {
            if (generatedEmailOtp && otpInput && otpInput.value.trim() === generatedEmailOtp && Date.now() <= otpExpiryTime) {
                isEmailOtpVerified = true;
            } else {
                alert("Please click 'Send OTP' and verify the 6-digit code sent to your email.");
                return;
            }
        }
        markEmailAsVerified(normalizedEmail);
    }

    const effectiveRole = isSellerEmailLocked(normalizedEmail) ? "seller" : selectedRoleInModal;

    if (effectiveRole === "seller" && !isSellerAadhaarValid) {
        alert("Error: Please upload a clear, valid ID card image before entering as Seller.");
        return;
    }

    const address = effectiveRole === "buyer"
        ? ((addressInput && addressInput.value.trim()) || getDefaultAddress())
        : "";
    if (address) setSavedAddress(address);

    const lockRole = effectiveRole === "seller";
    applyUserLogin(effectiveRole, name, contact, lockRole, address);
    closeAuthModal();
}

function applyUserLogin(role, name, contact, lockRole = false, address = "") {
    const cleanEmail = (contact || "").trim().toLowerCase();
    const finalRole = isSellerEmailLocked(cleanEmail) ? "seller" : role;
    const roleLocked = finalRole === "seller" && (lockRole || isSellerEmailLocked(cleanEmail));
    const finalAddress = finalRole === "buyer"
        ? ((address || "").trim() || getDefaultAddress())
        : "";

    if (finalAddress) {
        setSavedAddress(finalAddress);
    }

    if (roleLocked && cleanEmail) {
        lockSellerEmail(cleanEmail);
    }

    currentUser = {
        role: finalRole,
        name,
        contact,
        roleLocked,
        address: finalAddress
    };
    saveActiveSession();
    updateUIRole();

    const roleName = roleLocked
        ? "Artisan / Seller (Role Locked)"
        : (finalRole === "seller" ? "Artisan / Seller" : "Buyer / Retailer");

    alert(
        `Welcome, ${name}!\n\n` +
        `Logged in as ${roleName}.\n` +
        (finalRole === "buyer" ? `Saved Delivery Address: ${finalAddress}\n\n` : `QR Code Status: ${savedSellerQrImage ? "Uploaded" : "Not uploaded yet"}\n\n`) +
        (finalRole === "seller"
            ? "Your AI Creator Studio, Pricing & Auto-Cataloger are ready."
            : "Available artisan products and direct GPay / Paytm / COD ordering are ready.")
    );
}

function updateUIRole() {
    if (!currentUser) {
        document.querySelectorAll(".buyer-only, .seller-only").forEach(el => el.classList.add("hidden"));
        openAuthModal();
        return;
    }

    const isSeller = currentUser.role === "seller";
    const isBuyer = currentUser.role === "buyer";
    const roleLocked = isCurrentUserRoleLocked();
    const avatar = document.getElementById("headerAvatar");
    const userName = document.getElementById("headerUserName");
    const roleBadge = document.getElementById("headerRoleBadge");
    const notifText = document.getElementById("roleNotifText");
    const notifIcon = document.getElementById("notifIcon");
    const switchBtn = document.getElementById("switchRoleBtn");
    const buyerCard = document.getElementById("roleCardBuyer");
    const demoBuyerBtn = document.getElementById("demoBuyerBtn");
    const heroBadge = document.getElementById("heroBadge");
    const heroTitle = document.getElementById("heroTitle");
    const heroSubtitle = document.getElementById("heroSubtitle");
    const heroBtn = document.getElementById("heroActionBtn");
    const heroCardOne = document.getElementById("heroCardOne");
    const heroCardTwo = document.getElementById("heroCardTwo");
    const inventoryEyebrow = document.getElementById("inventoryEyebrow");
    const inventoryTitle = document.getElementById("inventoryTitle");

    if (avatar) avatar.innerText = isSeller ? "A" : "B";
    if (userName) userName.innerText = isSeller ? "Artisan" : "Retailer";
    if (roleBadge) {
        roleBadge.innerText = roleLocked ? "Seller · Locked" : (isSeller ? "Seller" : "Buyer");
        roleBadge.style.color = isSeller ? "#8b6528" : "#2f6f4e";
    }

    if (switchBtn) {
        switchBtn.style.display = roleLocked ? "none" : "";
    }
    if (buyerCard) {
        buyerCard.style.opacity = roleLocked ? "0.45" : "1";
        buyerCard.style.pointerEvents = roleLocked ? "none" : "auto";
    }
    if (demoBuyerBtn) {
        demoBuyerBtn.disabled = roleLocked;
        demoBuyerBtn.style.opacity = roleLocked ? "0.5" : "1";
    }

    if (notifIcon) notifIcon.innerText = isSeller ? "✦" : "🛍";
    if (notifText) {
        notifText.innerHTML = isSeller
            ? `Logged in as <strong>${currentUser.name} (${roleLocked ? "Locked Seller Mode" : "Seller Mode"})</strong>. AI creator studio, dynamic pricing, and cataloger are active.`
            : `Logged in as <strong>${currentUser.name} (Buyer Mode)</strong>. Pay directly via GPay, Paytm, or Cash on Delivery.`;
    }

    if (heroBadge) {
        heroBadge.innerHTML = isSeller
            ? `<span>✦</span> AI-POWERED BUSINESS MANAGER`
            : `<span>🛍</span> HANDMADE MARKETPLACE`;
    }

    if (heroTitle) {
        heroTitle.innerHTML = isSeller
            ? `Turn your craft<br>into a <span>digital business.</span>`
            : `Discover authentic crafts<br><span>directly from Indian artisans.</span>`;
    }

    if (heroSubtitle) {
        heroSubtitle.innerText = isSeller
            ? `Create professional product listings, discover competitive prices and reach buyers across India — with the power of AI.`
            : `Discover authentic handmade crafts from skilled artisans across India with transparent pricing and direct ordering.`;
    }

    if (heroBtn) {
        heroBtn.innerHTML = isSeller
            ? `<span>＋</span> Add New Product`
            : `<span>🛍</span> Explore Available Products`;
    }

    if (heroCardOne) {
        heroCardOne.innerHTML = isSeller
            ? `<span>✦</span> AI Catalog<strong>Generated</strong>`
            : `<span>✦</span> Verified<strong>500+ Makers</strong>`;
    }

    if (heroCardTwo) {
        heroCardTwo.innerHTML = isSeller
            ? `<span>₹</span> Smart Price<strong>₹1,250</strong>`
            : `<span>🤝</span> Direct<strong>0% Commission</strong>`;
    }

    if (inventoryEyebrow) inventoryEyebrow.innerText = isSeller ? "YOUR INVENTORY" : "AUTHENTIC CATALOG";
    if (inventoryTitle) inventoryTitle.innerText = isSeller ? "My Products" : "Available Handmade Crafts";

    document.querySelectorAll(".seller-only").forEach(el => {
        if (isSeller) {
            el.classList.remove("hidden");
        } else {
            el.classList.add("hidden");
        }
    });

    document.querySelectorAll(".buyer-only").forEach(el => {
        if (isBuyer) {
            el.classList.remove("hidden");
        } else {
            el.classList.add("hidden");
        }
    });

    if (!isSeller) {
        hideAllWorkspaces();
    }

    renderCustomProductsToBuyerGrid();
    renderSellerBulkOrders();
    renderSellerNotifications();
}

function handleHeroAction() {
    if (!currentUser) {
        openAuthModal();
        return;
    }
    if (currentUser.role === "seller") {
        openStudio();
    } else {
        const prodSec = document.getElementById("buyerFilterSection") || document.getElementById("productsSection");
        if (prodSec) {
            prodSec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }
}


/* ================= BUYER SOURCING & ORDERING ================= */

function detectCraftCategory(nameText) {
    const lower = (nameText || "").toLowerCase();
    if (lower.includes("bamboo") || lower.includes("cane") || lower.includes("basket") || lower.includes("tray") || lower.includes("மூங்கில்") || lower.includes("பிரம்பு")) {
        return "bamboo";
    }
    if (
        lower.includes("saree") ||
        lower.includes("silk") ||
        lower.includes("cotton") ||
        lower.includes("loom") ||
        lower.includes("shirt") ||
        lower.includes("kurta") ||
        lower.includes("cloth") ||
        lower.includes("சேலை") ||
        lower.includes("பருத்தி")
    ) {
        return "textile";
    }
    if (lower.includes("pot") || lower.includes("terracotta") || lower.includes("clay") || lower.includes("vase") || lower.includes("பானை") || lower.includes("மட்பாண்ட")) {
        return "pottery";
    }
    if (lower.includes("brass") || lower.includes("metal") || lower.includes("diya") || lower.includes("lamp") || lower.includes("பித்தளை")) {
        return "metal";
    }
    return "textile";
}

function deleteCustomProduct(productId) {
    customSellerProducts = customSellerProducts.filter(item => item.id !== productId);
    try {
        localStorage.setItem("karigar_custom_products", JSON.stringify(customSellerProducts));
    } catch (e) {}
    deleteProductFromCloud(productId);
    renderCustomProductsToBuyerGrid();
}

function renderCustomProductsToBuyerGrid() {
    const grid = document.getElementById("productsGrid");
    const noResultsBox = document.getElementById("noSearchResultsBox");
    if (!grid) return;

    grid.innerHTML = "";

    const isSeller = !currentUser || currentUser.role === "seller";

    if (!customSellerProducts || customSellerProducts.length === 0) {
        if (noResultsBox) {
            noResultsBox.classList.add("hidden");
            noResultsBox.style.display = "none";
        }
        grid.innerHTML = `
            <p style="grid-column: 1 / -1; text-align: center; padding: 32px; color: #6b7280;">
                ${isSeller
                    ? "No products uploaded yet. Add your product details, set stock & price, and click Publish Product."
                    : "No products available yet. Please check back once the seller publishes a product."}
            </p>
        `;
        return;
    }

    customSellerProducts.forEach(prod => {
        const card = document.createElement("div");
        card.className = "product-card custom-seller-product";
        card.setAttribute("data-category", prod.category || "textile");
        card.setAttribute("data-name", prod.name);

        const imgStyle = prod.image
            ? `style="background-image: url('${prod.image}'); background-size: cover; background-position: center;"`
            : "";

        const safeName = String(prod.name || "Craft Item").replace(/'/g, "\\'");
        const safeId = String(prod.id || "").replace(/'/g, "\\'");
        const formattedPrice = "₹" + Number(prod.price || 1250).toLocaleString("en-IN");
        const stockCount = Math.max(0, Number(prod.stock ?? 0));
        const stockLabel = stockCount > 0 ? `In Stock: ${stockCount} pcs` : "Out of Stock";

        card.innerHTML = `
            <div class="product-image ${prod.category || "textile"}" ${imgStyle}>
                <span>HANDCRAFT</span>
                <span class="stock-badge buyer-only ${isSeller ? "hidden" : ""}">${stockLabel}</span>
            </div>
            <div class="product-info">
                <h3>${prod.name}</h3>
                <p>${prod.subtitle || "Handcrafted · Verified Artisan"}</p>
                <div class="product-bottom">
                    <strong>${formattedPrice}</strong>
                    <span class="status seller-only ${!isSeller ? "hidden" : ""}">● ${stockCount > 0 ? `${stockCount} in stock` : "Out of stock"}</span>
                    <button type="button" class="seller-only ${!isSeller ? "hidden" : ""}" onclick="deleteCustomProduct('${safeId}')" style="margin-left: 8px; cursor: pointer;">
                        Remove
                    </button>
                    <button class="buy-btn buyer-only ${isSeller ? "hidden" : ""}" ${stockCount <= 0 ? "disabled" : ""} onclick="orderProduct('${safeName}', '${formattedPrice}', '${safeId}')">
                        ${stockCount > 0 ? "Order Now 🛍" : "Sold Out"}
                    </button>
                </div>
            </div>
        `;

        grid.appendChild(card);
    });

    filterBuyerProducts();
}

async function publishSellerProduct() {
    const nameElem = document.getElementById("productName");
    const descElem = document.getElementById("productDescription");
    const priceElem = document.getElementById("recommendedPrice");
    const stockElem = document.getElementById("sellerStockInput");

    const rawName = (nameElem && nameElem.value.trim()) || "Handcrafted Artisan Craft";
    const rawDesc = (descElem && descElem.value.trim()) || "Handmade · Eco-friendly · Artisan Made";
    const priceText = (priceElem && priceElem.innerText) || "₹1,250";
    const numericPrice = Number(priceText.replace(/[^\d]/g, "")) || 1250;
    const userStock = Math.max(0, Number(stockElem && stockElem.value) || 0);
    const category = detectCraftCategory(rawName + " " + rawDesc);

    const newProduct = {
        id: "prod_" + Date.now(),
        name: rawName,
        subtitle: rawDesc.slice(0, 65),
        price: numericPrice,
        category: category,
        stock: userStock,
        image: currentProcessedImage || null,
        sellerQrImage: savedSellerQrImage || null,
        createdAt: Date.now()
    };

    customSellerProducts.unshift(newProduct);
    try {
        localStorage.setItem("karigar_custom_products", JSON.stringify(customSellerProducts));
    } catch (e) {}

    await syncProductToCloud(newProduct);
    renderCustomProductsToBuyerGrid();

    alert(
        `🎉 Product Published Successfully!\n\n` +
        `"${newProduct.name}" (${"₹" + newProduct.price.toLocaleString("en-IN")} · Stock: ${newProduct.stock} pcs) is now live in Cloud Firestore for all Buyers (including Incognito & GitHub Pages).`
    );
}

function setCategoryFilter(category, buttonElement) {
    activeCategoryFilter = category;
    document.querySelectorAll(".category-pills .pill").forEach(p => p.classList.remove("active"));
    if (buttonElement) buttonElement.classList.add("active");
    filterBuyerProducts();
}

function filterBuyerProducts() {
    const grid = document.getElementById("productsGrid");
    const noResultsBox = document.getElementById("noSearchResultsBox");
    if (!grid) return;

    const searchInput = document.getElementById("buyerSearchInput");
    const rawSearch = (searchInput?.value || "").trim();
    const searchVal = rawSearch.toLowerCase();
    const cards = Array.from(grid.querySelectorAll(".product-card"));

    let visibleCount = 0;

    cards.forEach(card => {
        const cardCategory = (card.getAttribute("data-category") || "").toLowerCase();
        const cardName = (card.getAttribute("data-name") || "").toLowerCase();
        const cardTitle = (card.querySelector("h3")?.innerText || "").toLowerCase();
        const cardDesc = (card.querySelector("p")?.innerText || "").toLowerCase();

        const combinedText = `${cardName} ${cardTitle} ${cardDesc} ${cardCategory}`;

        const matchesCategory = activeCategoryFilter === "all" || cardCategory === activeCategoryFilter;
        const matchesSearch = !searchVal || combinedText.includes(searchVal);

        if (matchesCategory && matchesSearch) {
            card.style.setProperty("display", "flex", "important");
            visibleCount++;
        } else {
            card.style.setProperty("display", "none", "important");
        }
    });

    if (noResultsBox) {
        if (visibleCount === 0) {
            noResultsBox.innerText = rawSearch
                ? `No results found for "${rawSearch}"`
                : "No results found";
            noResultsBox.classList.remove("hidden");
            noResultsBox.style.display = "block";
        } else {
            noResultsBox.classList.add("hidden");
            noResultsBox.style.display = "none";
        }
    }
}

function toggleOrderAddressEdit() {
    const addressInput = document.getElementById("orderAddress");
    const savedBox = document.getElementById("orderSavedAddressBox");
    const toggleBtn = document.getElementById("toggleChangeAddressBtn");
    if (!addressInput || !savedBox) return;

    const isHidden = addressInput.classList.contains("hidden");
    if (isHidden) {
        addressInput.classList.remove("hidden");
        addressInput.value = savedBox.innerText || getDefaultAddress();
        addressInput.focus();
        if (toggleBtn) toggleBtn.innerText = "Save Address";
    } else {
        const updated = addressInput.value.trim();
        if (updated) {
            setSavedAddress(updated);
            savedBox.innerText = updated;
        }
        addressInput.classList.add("hidden");
        if (toggleBtn) toggleBtn.innerText = "Change Address";
    }
}

function getSelectedPaymentMethod() {
    const checked = document.querySelector('input[name="orderPaymentMethod"]:checked');
    return checked ? checked.value : "GPay";
}

function updateOrderPaymentView() {
    const priceText = document.getElementById("orderProductPrice")?.value || "₹1,250";
    const unitPrice = Number(priceText.replace(/[^\d]/g, "")) || 1250;
    const qty = Math.max(1, Number(document.getElementById("orderQuantity")?.value) || 1);
    const total = unitPrice * qty;
    const formattedTotal = "₹" + total.toLocaleString("en-IN");

    const method = getSelectedPaymentMethod();
    const upiBox = document.getElementById("directSellerUpiBox");
    const codBox = document.getElementById("codInfoBox");
    const totalSpan = document.getElementById("orderTotalPayable");
    const codTotalSpan = document.getElementById("codTotalPayable");
    const appLabelSpan = document.getElementById("selectedUpiAppLabel");
    const mobileTargetSpan = document.getElementById("mobileTargetAppName");
    const mobileNotice = document.getElementById("mobileAppLaunchNotice");
    const qrContainer = document.getElementById("buyerSellerQrContainer");
    const qrImg = document.getElementById("buyerSellerQrImg");
    const qrHint = document.getElementById("qrDeviceHint");
    const submitBtn = document.getElementById("orderConfirmSubmitBtn");

    const sellerQr = (activeOrderTargetProduct && activeOrderTargetProduct.sellerQrImage) || savedSellerQrImage;
    const onMobile = isMobileDeviceForUpi();

    if (totalSpan) totalSpan.innerText = formattedTotal;
    if (codTotalSpan) codTotalSpan.innerText = formattedTotal;
    if (mobileTargetSpan) mobileTargetSpan.innerText = method;

    if (method === "GPay" || method === "Paytm") {
        if (upiBox) upiBox.classList.remove("hidden");
        if (codBox) codBox.classList.add("hidden");
        if (appLabelSpan) appLabelSpan.innerText = method;

        if (onMobile) {
            if (mobileNotice) mobileNotice.classList.remove("hidden");
            if (qrContainer) {
                if (sellerQr) {
                    qrImg.src = sellerQr;
                    qrContainer.classList.remove("hidden");
                    if (qrHint) qrHint.innerText = `Or scan Seller QR if ${method} app does not open automatically`;
                } else {
                    qrContainer.classList.add("hidden");
                }
            }
            if (submitBtn) submitBtn.innerText = `Open ${method} & Confirm Order`;
        } else {
            if (mobileNotice) mobileNotice.classList.add("hidden");
            if (qrContainer && qrImg) {
                if (sellerQr) {
                    qrImg.src = sellerQr;
                    qrContainer.classList.remove("hidden");
                    if (qrHint) qrHint.innerText = `Scan with ${method} on your phone to pay ${formattedTotal}`;
                } else {
                    qrContainer.classList.remove("hidden");
                    qrImg.removeAttribute("src");
                    if (qrHint) qrHint.innerText = "Seller has not uploaded a QR code yet.";
                }
            }
            if (submitBtn) submitBtn.innerText = `I Paid ${formattedTotal} via ${method} · Confirm Order`;
        }
    } else {
        if (upiBox) upiBox.classList.add("hidden");
        if (codBox) codBox.classList.remove("hidden");
        if (submitBtn) submitBtn.innerText = `Confirm Order (${formattedTotal} COD)`;
    }
}

function orderProduct(name, price, productId = "") {
    const modal = document.getElementById("orderModal");
    const nameInput = document.getElementById("orderProductName");
    const priceInput = document.getElementById("orderProductPrice");
    const qtyInput = document.getElementById("orderQuantity");
    const phoneInput = document.getElementById("orderBuyerPhone");
    const refInput = document.getElementById("orderUpiRefInput");
    const savedBox = document.getElementById("orderSavedAddressBox");
    const addressInput = document.getElementById("orderAddress");
    const toggleBtn = document.getElementById("toggleChangeAddressBtn");

    activeOrderTargetProduct =
        customSellerProducts.find(p => String(p.id) === String(productId)) ||
        customSellerProducts.find(p => p.name === name) ||
        null;

    const currentAddr = getDefaultAddress();

    if (nameInput) nameInput.value = name;
    if (priceInput) priceInput.value = price;
    if (qtyInput) qtyInput.value = "1";
    if (phoneInput) phoneInput.value = savedBuyerPhone;
    if (refInput) refInput.value = "";
    if (savedBox) savedBox.innerText = currentAddr;
    if (addressInput) {
        addressInput.value = currentAddr;
        addressInput.classList.add("hidden");
    }
    if (toggleBtn) toggleBtn.innerText = "Change Address";

    updateOrderPaymentView();
    if (modal) modal.classList.remove("hidden");
}

function closeOrderModal() {
    const modal = document.getElementById("orderModal");
    if (modal) modal.classList.add("hidden");
}

async function handleOrderSubmit(event) {
    event.preventDefault();
    const name = document.getElementById("orderProductName")?.value || "Craft Item";
    const price = document.getElementById("orderProductPrice")?.value || "";
    const unitPrice = Number(price.replace(/[^\d]/g, "")) || 1250;
    const qty = Math.max(1, Number(document.getElementById("orderQuantity")?.value) || 1);
    const totalNumber = unitPrice * qty;
    const totalAmount = "₹" + totalNumber.toLocaleString("en-IN");
    const paymentMethod = getSelectedPaymentMethod();
    const upiRef = (document.getElementById("orderUpiRefInput")?.value || "").trim();
    const phoneInput = document.getElementById("orderBuyerPhone");
    const buyerPhone = (phoneInput && phoneInput.value.trim()) || "";
    const addressInput = document.getElementById("orderAddress");
    const typedAddr = (addressInput && addressInput.value.trim()) || "";
    const address = typedAddr || getDefaultAddress();

    if (!/^[6-9][0-9]{9}$/.test(buyerPhone)) {
        alert("Please enter a valid 10-digit buyer mobile number.");
        if (phoneInput) phoneInput.focus();
        return;
    }

    if (paymentMethod === "GPay" || paymentMethod === "Paytm") {
        if (isMobileDeviceForUpi()) {
            launchUpiAppOnMobile(paymentMethod, totalNumber, `${name} (${qty} pcs)`);
        }
        const confirmedPaid = confirm(
            `💳 Direct ${paymentMethod} Payment Confirmation\n\n` +
            `Amount: ${totalAmount}\n` +
            (upiRef ? `UPI Ref / UTR: ${upiRef}\n\n` : `\n`) +
            `Have you completed the ${totalAmount} payment via ${paymentMethod} to the Seller?`
        );
        if (!confirmedPaid) return;
    }

    setSavedBuyerPhone(buyerPhone);

    if (typedAddr) {
        setSavedAddress(typedAddr);
    }

    const buyerName = (currentUser && currentUser.name) || "Buyer";

    const targetProd = activeOrderTargetProduct || customSellerProducts.find(p => p.name === name);
    if (targetProd) {
        if (qty > targetProd.stock) {
            alert(`Only ${targetProd.stock} pcs available in stock for "${name}".`);
            return;
        }
        targetProd.stock = Math.max(0, targetProd.stock - qty);
        try {
            localStorage.setItem("karigar_custom_products", JSON.stringify(customSellerProducts));
        } catch (e) {}
        await syncProductToCloud(targetProd);
        renderCustomProductsToBuyerGrid();
    }

    const paymentLabel =
        paymentMethod === "COD"
            ? `${totalAmount} (Cash on Delivery)`
            : `Paid ${totalAmount} via ${paymentMethod}${upiRef ? ` · Ref: ${upiRef}` : ""}`;

    addSellerNotification(
        `New Order: ${name} (${qty} pcs) · ${paymentMethod}`,
        `Buyer: ${buyerName} · Phone: ${buyerPhone} · Payment: ${paymentLabel} · Ship to: ${address}`
    );

    closeOrderModal();

    alert(
        `🎉 Order Confirmed!\n\n` +
        `Product: ${name} (Qty: ${qty})\n` +
        `Payment: ${paymentLabel}\n` +
        `Buyer: ${buyerName} (${buyerPhone})\n` +
        `Shipping to: ${address}\n\n` +
        `Seller has been notified with your order and delivery details.`
    );
}


/* ================= WORKSPACE SHOW/HIDE (SELLER) ================= */

function hideAllWorkspaces() {
    document
        .querySelectorAll(".workspace")
        .forEach(section => {
            section.classList.add("hidden");
        });
}

function openWorkspace(id) {
    if (!currentUser || currentUser.role !== "seller") {
        alert("Please switch to Seller Mode to use AI creator tools.");
        openAuthModal();
        return;
    }

    hideAllWorkspaces();

    const section =
        document.getElementById(id);

    if (section) {
        section.classList.remove("hidden");

        setTimeout(() => {
            section.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        }, 100);
    }
}

function closeWorkspace() {
    hideAllWorkspaces();
}


/* ================= QUICK ACTIONS ================= */

function openStudio() {
    openWorkspace("studio");
}

function openCatalog() {
    openWorkspace("catalog");
}

function openPricing() {
    openWorkspace("pricing");
}

function openBulkOrders() {
    renderSellerBulkOrders();
    openWorkspace("bulkWorkspace");
}

function openMarket() {
    openWorkspace("market");
}


/* ================= IMAGE PREVIEW ================= */

function previewImage(event) {
    const file =
        event.target.files[0];

    if (!file) return;

    const reader =
        new FileReader();

    reader.onload = function(e) {
        const preview =
            document.getElementById("preview");
        const message =
            document.getElementById("uploadMessage");

        originalPreviewSrc = e.target.result;
        currentProcessedImage = originalPreviewSrc;

        preview.src = e.target.result;
        preview.classList.remove("hidden");
        message.classList.add("hidden");
    };

    reader.readAsDataURL(file);
}


/* ================= REAL CLIENT-SIDE AI IMAGE PROCESSING ================= */

// Image Loader Helper
function loadImageElement(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(new Error("Image load error: " + err));
        img.src = src;
    });
}

// 1. Real AI Background Removal (Perimeter Color Sampling & Alpha Matting)
function applyBackgroundRemoval(imageElement) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    const w = imageElement.naturalWidth || imageElement.width || 600;
    const h = imageElement.naturalHeight || imageElement.height || 600;

    canvas.width = w;
    canvas.height = h;

    ctx.drawImage(imageElement, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    let sampleR = 0, sampleG = 0, sampleB = 0, count = 0;
    const stepX = Math.max(1, Math.floor(w / 30));
    const stepY = Math.max(1, Math.floor(h / 30));

    for (let x = 0; x < w; x += stepX) {
        let idx = (0 * w + x) * 4;
        sampleR += data[idx]; sampleG += data[idx+1]; sampleB += data[idx+2]; count++;
        idx = ((h - 1) * w + x) * 4;
        sampleR += data[idx]; sampleG += data[idx+1]; sampleB += data[idx+2]; count++;
    }

    for (let y = 0; y < h; y += stepY) {
        let idx = (y * w + 0) * 4;
        sampleR += data[idx]; sampleG += data[idx+1]; sampleB += data[idx+2]; count++;
        idx = (y * w + (w - 1)) * 4;
        sampleR += data[idx]; sampleG += data[idx+1]; sampleB += data[idx+2]; count++;
    }

    const bgR = sampleR / count;
    const bgG = sampleG / count;
    const bgB = sampleB / count;

    const strictThreshold = 30;
    const featherThreshold = 60;

    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i+1];
        const b = data[i+2];

        const dist = Math.sqrt(
            Math.pow(r - bgR, 2) +
            Math.pow(g - bgG, 2) +
            Math.pow(b - bgB, 2)
        );

        if (dist < strictThreshold) {
            data[i+3] = 0;
        } else if (dist < featherThreshold) {
            const alphaFactor = (dist - strictThreshold) / (featherThreshold - strictThreshold);
            data[i+3] = Math.round(data[i+3] * alphaFactor);
        }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
}

// 2. Real Lighting Correction (Auto-levels, Brightness, Contrast & Artisan Vibrance)
function applyLightingCorrection(imageElement) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    const w = imageElement.naturalWidth || imageElement.width || 600;
    const h = imageElement.naturalHeight || imageElement.height || 600;

    canvas.width = w;
    canvas.height = h;

    ctx.drawImage(imageElement, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    let minR = 255, minG = 255, minB = 255;
    let maxR = 0, maxG = 0, maxB = 0;

    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 20) {
            if (data[i] < minR) minR = data[i];
            if (data[i] > maxR) maxR = data[i];
            if (data[i + 1] < minG) minG = data[i + 1];
            if (data[i + 1] > maxG) maxG = data[i + 1];
            if (data[i + 2] < minB) minB = data[i + 2];
            if (data[i + 2] > maxB) maxB = data[i + 2];
        }
    }

    const rangeR = Math.max(1, maxR - minR);
    const rangeG = Math.max(1, maxG - minG);
    const rangeB = Math.max(1, maxB - minB);

    const contrastFactor = 1.16;
    const brightnessOffset = 14;
    const vibranceFactor = 1.15;

    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;

        let r = ((data[i] - minR) / rangeR) * 255;
        let g = ((data[i + 1] - minG) / rangeG) * 255;
        let b = ((data[i + 2] - minB) / rangeB) * 255;

        r = (r - 128) * contrastFactor + 128 + brightnessOffset;
        g = (g - 128) * contrastFactor + 128 + brightnessOffset;
        b = (b - 128) * contrastFactor + 128 + brightnessOffset;

        const avg = (r + g + b) / 3;
        const maxChan = Math.max(r, g, b);
        const satAmt = ((maxChan - avg) / 255) * vibranceFactor;
        r += (r - avg) * satAmt;
        g += (g - avg) * satAmt;
        b += (b - avg) * satAmt;

        data[i] = Math.min(255, Math.max(0, Math.round(r)));
        data[i + 1] = Math.min(255, Math.max(0, Math.round(g)));
        data[i + 2] = Math.min(255, Math.max(0, Math.round(b)));
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
}

// 3. Real E-commerce Square Format (1000x1000 with Studio White Background)
function applyEcommerceFormat(imageElement) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const targetSize = 1000;

    canvas.width = targetSize;
    canvas.height = targetSize;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetSize, targetSize);

    const origW = imageElement.naturalWidth || imageElement.width || 600;
    const origH = imageElement.naturalHeight || imageElement.height || 600;

    const maxContentSize = targetSize * 0.84;
    const scale = Math.min(maxContentSize / origW, maxContentSize / origH);

    const drawW = origW * scale;
    const drawH = origH * scale;
    const drawX = (targetSize - drawW) / 2;
    const drawY = (targetSize - drawH) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.08)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;
    ctx.drawImage(imageElement, drawX, drawY, drawW, drawH);
    ctx.restore();

    return canvas.toDataURL("image/png");
}

// Main AI Image Enhancer function
async function enhanceImage() {
    const preview = document.getElementById("preview");

    if (preview.classList.contains("hidden") || !preview.src) {
        alert("Please upload a product image first.");
        return;
    }

    const button = document.querySelector("#studio .primary-btn");
    button.innerText = "✦ AI Enhancing...";
    button.disabled = true;

    const bgToggle = document.getElementById("bgRemovalToggle") || document.querySelectorAll("#studio .switch input")[0];
    const lightToggle = document.getElementById("lightingToggle") || document.querySelectorAll("#studio .switch input")[1];
    const ecomToggle = document.getElementById("ecommerceToggle") || document.querySelectorAll("#studio .switch input")[2];

    const doBgRemoval = bgToggle ? bgToggle.checked : true;
    const doLighting = lightToggle ? lightToggle.checked : true;
    const doEcommerce = ecomToggle ? ecomToggle.checked : true;

    const completedSteps = [];

    try {
        let currentSrc = originalPreviewSrc || preview.src;
        let imgElem = await loadImageElement(currentSrc);

        if (doBgRemoval) {
            currentSrc = applyBackgroundRemoval(imgElem);
            imgElem = await loadImageElement(currentSrc);
            completedSteps.push("✓ Background removed");
        }

        if (doLighting) {
            currentSrc = applyLightingCorrection(imgElem);
            imgElem = await loadImageElement(currentSrc);
            completedSteps.push("✓ Lighting corrected");
        }

        if (doEcommerce) {
            currentSrc = applyEcommerceFormat(imgElem);
            completedSteps.push("✓ E-commerce format optimized (1000×1000)");
        }

        preview.src = currentSrc;
        currentProcessedImage = currentSrc;

        button.innerText = "✓ AI Enhancement Complete";
        button.disabled = false;

        const summary = completedSteps.length > 0
            ? completedSteps.join("\n")
            : "No enhancements selected.";

        setTimeout(() => {
            alert(`AI enhancement completed!\n\n${summary}`);
        }, 150);

    } catch (err) {
        console.error("AI enhancement error:", err);
        button.innerText = "✦ Enhance with AI";
        button.disabled = false;
        alert("AI enhancement notice: Partial processing applied. Your original image is preserved.");
    }
}


/* ================= REAL CLIENT-SIDE TRANSLATION PIPELINE ================= */

async function translateTextClientSide(text, targetLang, sourceLang = "auto") {
    if (!text || !text.trim()) return text;
    const clean = text.trim();
    const tLang = (targetLang || "en").split("-")[0];
    const sLang = (sourceLang || "en").split("-")[0];

    if (tLang === sLang) return clean;

    if (i18nCache[tLang] && i18nCache[tLang][clean]) {
        return i18nCache[tLang][clean];
    }

    if (tLang === "en") {
        for (const langKey of ["hi", "ta"]) {
            const dict = i18nCache[langKey] || {};
            for (const [enKey, val] of Object.entries(dict)) {
                if (val === clean) return enKey;
            }
        }
    }

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);

        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${sLang}|${tLang}`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (res.ok) {
            const data = await res.json();
            const translated = data?.responseData?.translatedText;
            if (translated && !translated.toLowerCase().includes("warning")) {
                if (!i18nCache[tLang]) i18nCache[tLang] = {};
                i18nCache[tLang][clean] = translated;
                return translated;
            }
        }
    } catch (e) {
        console.warn("Client translation lookup note:", e);
    }

    return clean;
}


/* ================= VOICE INPUT (WEB SPEECH API) ================= */

function startVoice() {
    const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
        alert("Voice recognition is not supported in this browser.");
        return;
    }

    const recognition = new SpeechRecognition();
    const inputLangElem = document.getElementById("inputLanguage");
    const selectedInputLang = inputLangElem ? inputLangElem.value : "ta-IN";

    recognition.lang = selectedInputLang;
    recognition.interimResults = false;
    recognition.continuous = false;

    const button = document.querySelector(".mic-btn");
    const translatingIndicator = document.getElementById("voiceTranslatingState");

    button.innerText = "●";

    recognition.start();

    recognition.onresult = async function(event) {
        const transcript = event.results[0][0].transcript;

        document.getElementById("productDescription").value = transcript;
        button.innerText = "🎙";

        if (translatingIndicator) translatingIndicator.classList.remove("hidden");

        try {
            const [enTranslation, hiTranslation] = await Promise.all([
                translateTextClientSide(transcript, "en", selectedInputLang),
                translateTextClientSide(transcript, "hi", selectedInputLang)
            ]);

            voiceTranslationData = {
                original: transcript,
                english: enTranslation || transcript,
                hindi: hiTranslation || transcript
            };
        } catch (e) {
            console.warn("Voice translation pipeline note:", e);
        } finally {
            if (translatingIndicator) translatingIndicator.classList.add("hidden");
        }
    };

    recognition.onerror = function() {
        button.innerText = "🎙";
        if (translatingIndicator) translatingIndicator.classList.add("hidden");
        alert("Voice input could not be detected. Please try again.");
    };

    recognition.onend = function() {
        button.innerText = "🎙";
    };
}


/* ================= AI MULTILINGUAL CATALOGER ================= */

async function generateCatalog() {
    const nameInput = document.getElementById("productName");
    const descInput = document.getElementById("productDescription");
    const inputLangElem = document.getElementById("inputLanguage");

    const name = nameInput ? nameInput.value.trim() : "";
    const description = descInput ? descInput.value.trim() : "";
    const selectedInputLang = inputLangElem ? inputLangElem.value : "en-IN";

    if (!name) {
        alert("Please enter or describe your product.");
        return;
    }

    const result = document.getElementById("catalogResult");
    const resultName = document.getElementById("resultName");
    const english = document.getElementById("englishDescription");
    const hindi = document.getElementById("hindiDescription");
    const keywords = document.getElementById("keywordTags");

    resultName.innerText = name;

    let enName = name;
    let hiName = name;
    let enDesc = description;
    let hiDesc = description;

    if (voiceTranslationData && voiceTranslationData.original === description && voiceTranslationData.english) {
        enDesc = voiceTranslationData.english;
        hiDesc = voiceTranslationData.hindi;
    } else if (description || name) {
        try {
            const [tEnName, tHiName, tEnDesc, tHiDesc] = await Promise.all([
                translateTextClientSide(name, "en", selectedInputLang),
                translateTextClientSide(name, "hi", selectedInputLang),
                translateTextClientSide(description, "en", selectedInputLang),
                translateTextClientSide(description, "hi", selectedInputLang)
            ]);
            enName = tEnName || name;
            hiName = tHiName || name;
            enDesc = tEnDesc || description;
            hiDesc = tHiDesc || description;
        } catch (err) {
            console.warn("Catalog translation fallback:", err);
        }
    }

    english.innerText =
        `Discover our beautifully handcrafted ${enName}, ` +
        `created by skilled Indian artisans using traditional ` +
        `craftsmanship. ${enDesc || "Each piece is carefully made with attention to detail, making it unique and authentic."} ` +
        `Perfect for customers who value traditional craftsmanship, ` +
        `quality and sustainable handmade products.`;

    hindi.innerText =
        `यह सुंदर हस्तनिर्मित ${hiName} ` +
        `कुशल भारतीय कारीगरों द्वारा पारंपरिक शिल्प कौशल से बनाया गया है। ` +
        `${hiDesc || "हर उत्पाद को विशेष ध्यान और मेहनत से तैयार किया गया है।"} ` +
        `यह उन ग्राहकों के लिए एक शानदार विकल्प है जो पारंपरिक कला और हस्तनिर्मित उत्पादों को पसंद करते हैं।`;

    keywords.innerHTML = "";

    const baseKeywords = ["Handmade", "Indian Craft", "Traditional", "Artisan Made", "Eco Friendly", "Handcrafted", "Made in India"];
    const lowerName = name.toLowerCase();

    if (lowerName.includes("bamboo") || lowerName.includes("basket") || lowerName.includes("बांस") || lowerName.includes("கூடை")) {
        baseKeywords.unshift("Bamboo Craft", "Natural Fiber");
    } else if (lowerName.includes("saree") || lowerName.includes("silk") || lowerName.includes("cotton") || lowerName.includes("साड़ी") || lowerName.includes("சேலை")) {
        baseKeywords.unshift("Handloom Saree", "Traditional Weaving");
    } else if (lowerName.includes("pot") || lowerName.includes("terracotta") || lowerName.includes("clay") || lowerName.includes("मिट्टी") || lowerName.includes("பானை")) {
        baseKeywords.unshift("Terracotta Art", "Clay Pottery");
    }

    baseKeywords.forEach(keyword => {
        const tag = document.createElement("span");
        tag.innerText = keyword;
        keywords.appendChild(tag);
    });

    result.classList.remove("hidden");

    result.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


/* ================= DYNAMIC PRICING ================= */

function calculatePrice() {
    const material =
        Number(
            document.getElementById(
                "materialCost"
            ).value
        ) || 0;

    const labour =
        Number(
            document.getElementById(
                "labourCost"
            ).value
        ) || 0;

    const other =
        Number(
            document.getElementById(
                "otherCost"
            ).value
        ) || 0;

    const totalCost =
        material +
        labour +
        other;

    const marketMultiplier = 1.35;

    const recommended =
        Math.round(
            totalCost *
            marketMultiplier
        );

    document.getElementById(
        "recommendedPrice"
    ).innerText =
        "₹" +
        recommended.toLocaleString("en-IN");

    const range =
        document.querySelectorAll(
            ".price-range strong"
        );

    const low =
        Math.round(
            recommended * .85
        );

    const high =
        Math.round(
            recommended * 1.17
        );

    if (range.length >= 3) {
        range[0].innerText =
            "₹" +
            low.toLocaleString("en-IN");

        range[1].innerText =
            "₹" +
            recommended.toLocaleString("en-IN");

        range[2].innerText =
            "₹" +
            high.toLocaleString("en-IN");
    }

    alert(
        "AI Market Analysis Complete!\n\n" +
        "Production Cost: ₹" +
        totalCost.toLocaleString("en-IN") +
        "\nRecommended Price: ₹" +
        recommended.toLocaleString("en-IN")
    );
}


/* ================= FULL-PAGE UI TRANSLATION ================= */

function collectTranslatableTextNodes() {
    const containers = [
        document.querySelector("header"),
        document.querySelector("main"),
        document.querySelector("footer"),
        document.getElementById("authModal"),
        document.getElementById("orderModal"),
        document.getElementById("bulkOrderModal")
    ].filter(Boolean);

    const nodes = [];

    function walk(elem) {
        if (!elem) return;

        const tagName = elem.tagName ? elem.tagName.toLowerCase() : "";
        if (["script", "style", "textarea", "input", "select", "svg", "canvas"].includes(tagName)) {
            return;
        }

        for (let child = elem.firstChild; child; child = child.nextSibling) {
            if (child.nodeType === Node.TEXT_NODE) {
                const text = child.nodeValue.trim();
                const isNumericOrSymbol = /^[\d\s₹.,★%+\-×/()·–—✦♢↗🏪🛒🏛🌎🎙📷✎◉⇄🛍🔍🎋🧵🏺🪔📦🔔💳💵]+$/.test(text);
                if (text.length > 1 && !isNumericOrSymbol) {
                    nodes.push(child);
                    if (!originalDomTexts.has(child)) {
                        originalDomTexts.set(child, child.nodeValue);
                    }
                }
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                walk(child);
            }
        }
    }

    containers.forEach(container => walk(container));
    return nodes;
}

async function translateFullPage(targetLang) {
    if (domTextNodes.length === 0) {
        domTextNodes = collectTranslatableTextNodes();
    }

    if (targetLang === "en") {
        domTextNodes.forEach(node => {
            if (originalDomTexts.has(node)) {
                node.nodeValue = originalDomTexts.get(node);
            }
        });
        return;
    }

    const targetDict = i18nCache[targetLang] || {};

    for (const node of domTextNodes) {
        const origRaw = originalDomTexts.get(node) || node.nodeValue;
        const origTrimmed = origRaw.trim();

        if (targetDict[origTrimmed]) {
            const leading = origRaw.match(/^\s*/)[0];
            const trailing = origRaw.match(/\s*$/)[0];
            node.nodeValue = leading + targetDict[origTrimmed] + trailing;
        } else {
            translateTextClientSide(origTrimmed, targetLang, "en").then(translated => {
                if (translated && translated !== origTrimmed) {
                    const leading = origRaw.match(/^\s*/)[0];
                    const trailing = origRaw.match(/\s*$/)[0];
                    node.nodeValue = leading + translated + trailing;
                }
            });
        }
    }
}

const languageSelectElem = document.getElementById("languageSelect");
if (languageSelectElem) {
    languageSelectElem.addEventListener("change", async function() {
        const language = this.value;

        try {
            await translateFullPage(language);
        } catch (err) {
            if (language === "ta") {
                alert("தமிழ் மொழி ஆதரவு தேர்ந்தெடுக்கப்பட்டது.");
            } else if (language === "hi") {
                alert("हिन्दी भाषा समर्थन चुना गया है।");
            }
        }
    });
}


/* ================= INITIALIZATION & EVENT LISTENERS ================= */

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = loadActiveSession();
    if (!currentUser) {
        document.querySelectorAll(".buyer-only, .seller-only").forEach(el => el.classList.add("hidden"));
        openAuthModal();
    } else {
        updateUIRole();
    }

    initCloudRealtimeSync();
    renderCustomProductsToBuyerGrid();
    renderSellerBulkOrders();
    renderSellerNotifications();

    const searchInput = document.getElementById("buyerSearchInput");
    if (searchInput) {
        searchInput.addEventListener("keydown", function(event) {
            if (event.key === "Enter") {
                event.preventDefault();
                filterBuyerProducts();
            }
        });
    }
});

// Close modals when clicking outside
window.addEventListener("click", function(event) {
    const authModal = document.getElementById("authModal");
    const orderModal = document.getElementById("orderModal");
    const bulkOrderModal = document.getElementById("bulkOrderModal");
    if (event.target === authModal) closeAuthModal();
    if (event.target === orderModal) closeOrderModal();
    if (event.target === bulkOrderModal) closeBulkOrderModal();
});
