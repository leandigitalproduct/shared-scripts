// =========================================================
// VIDEOCHIASE-CORE.JS — Logic dùng chung cho trang Video Chia Sẻ
// Áp dụng cho nhiều domain, mỗi domain tự có scriptURL + config riêng
// =========================================================

let currentFinalAmount = 0;
let currentCoupon = "";
let player2;
let hasSent90 = false;
let checkInterval;
let lastSentPercent = 0;
let keyFromSheet = ""; // Biến lưu Key lấy từ Sheet
let bankCodeFromSheet = ""; // Mã ngân hàng (MaNganHang) dùng cho tham số bank của QR Sepay

// =========================================================
// 2. HÀM KHỞI TẠO HỆ THỐNG (initSync)
// =========================================================
async function initSync() {
    const get = (id) => document.getElementById(id);
    if (!get('cfg-h1')) return;
    const scriptURL = window.GLOBAL_SCRIPT_URL || "";

    // 1. Đồng bộ tiêu đề và nội dung văn bản từ bảng cấu hình HTML
    get('display-h1').innerHTML = get('cfg-h1').innerHTML;
    get('display-desc').innerHTML = get('cfg-desc').innerHTML;
    get('display-t1').innerText = get('cfg-t1').innerText;
    get('display-t2').innerText = get('cfg-t2').innerText;
    get('display-mid-text').innerText = get('cfg-mid-text').innerText;
    get('lbl-1').innerText = get('cfg-t1').innerText;
    get('lbl-2').innerText = get('cfg-t2').innerText;
    get('lbl-3').innerText = get('cfg-t3').innerText;
    get('lbl-4').innerText = get('cfg-t4').innerText;

    if (get('cfg-lock-desc') && get('lock-desc-text')) {
        get('lock-desc-text').innerHTML = get('cfg-lock-desc').innerHTML;
    }

    // --- FETCH KEY + CẤU HÌNH TỪ SHEET (riêng cho từng domain) ---
    if (scriptURL) {
        try {
            const response = await fetch(`${scriptURL}?action=getSetupConfig`);
            const result = await response.json();
            if (result.success && result.data) {
                const cfgSheet = result.data;
                if (cfgSheet["Key_trangvideo"]) keyFromSheet = cfgSheet["Key_trangvideo"];

                // Đồng bộ ngân hàng + giá tiền từ Sheet (ghi đè giá trị mặc định trong bảng cấu hình)
                if (cfgSheet["Tennganhang"]) get('cfg-bank-name').innerText = cfgSheet["Tennganhang"]; // Tên hiển thị (VD: Ngân hàng Quân đội)
                if (cfgSheet["MaNganHang"])  bankCodeFromSheet = cfgSheet["MaNganHang"];               // Mã bank cho QR (VD: MB / 970422)
                if (cfgSheet["Sotaikhoan"])  get('cfg-bank-acc').innerText  = cfgSheet["Sotaikhoan"];
                if (cfgSheet["Tenchutk"])    get('cfg-bank-user').innerText = cfgSheet["Tenchutk"];
                if (cfgSheet["Giabovideopheu"]) get('cfg-amount').innerText = cfgSheet["Giabovideopheu"];
            }
        } catch (error) {
            keyFromSheet = get('cfg-qr-key') ? get('cfg-qr-key').innerText.trim() : "VIDEO";
        }
    }

    // Cập nhật nội dung thanh toán
    if (get('pay-des')) {
        const phone = get('cust-phone') ? get('cust-phone').value.trim() : "";
        get('pay-des').innerText = (keyFromSheet || "VIDEO") + phone;
    }

    // Load URL Video và số tiền
    get('display-v1').src = formatVideoUrl(get('cfg-v1').innerText);
    get('display-v2').src = formatVideoUrl(get('cfg-v2').innerText);

    currentFinalAmount = parseInt(get('cfg-amount').innerText) || 0;
    let priceStr = currentFinalAmount.toLocaleString('vi-VN') + 'đ';
    get('pay-price-ui').innerText = priceStr;

    if (get('cfg-popup-text') && get('popup-desc-area')) {
        let rawPopup = get('cfg-popup-text').innerHTML;
        get('popup-desc-area').innerHTML = rawPopup.replace('[AMOUNT]', `<b style="color: #ea580c;">${priceStr}</b>`);
    }
}

// =========================================================
// 4. CÁC HÀM CHỨC NĂNG
// =========================================================
const formatVideoUrl = (rawUrl) => {
    let url = rawUrl.trim();
    if (!url) return "";
    if (url.includes("youtube.com") || url.includes("youtu.be")) {
        let vId = "";
        if (url.includes('embed/')) vId = url.split('embed/')[1].split('?')[0];
        else if (url.includes('v=')) vId = url.split('v=')[1].split('&')[0];
        else if (url.includes('be/')) vId = url.split('be/')[1].split('?')[0];
        else vId = url;
        return "https://www.youtube.com/embed/" + vId + "?enablejsapi=1&controls=0&modestbranding=1&rel=0";
    }
    return url;
};

// Áp dụng mã giảm giá
async function applyCoupon() {
    const code = document.getElementById('coupon-code').value.trim().toUpperCase();
    const msg = document.getElementById('cp-msg');
    const btn = document.getElementById('btn-cp');
    const scriptURL = window.GLOBAL_SCRIPT_URL;

    const phoneInput = document.getElementById('cust-phone');
    const phone = phoneInput ? phoneInput.value.trim() : "";

    if (!code) return;

    if (!phone) {
        msg.style.color = "#ea580c";
        msg.innerText = "Vui lòng nhập đủ thông tin trước khi áp mã!";
        return;
    }

    btn.innerText = "..."; btn.disabled = true;

    try {
        const resp = await fetch(scriptURL, {
            method: 'POST',
            body: new URLSearchParams({ action: 'checkCoupon', couponCode: code, phone: phone })
        });
        const result = await resp.json();

        if (result.success) {
            const discount = parseInt(result.discount);
            const originalPriceEl = document.getElementById('cfg-amount');
            const originalPrice = originalPriceEl ? parseInt(originalPriceEl.innerText.replace(/\D/g, '')) : 0;

            currentFinalAmount = originalPrice - discount;
            currentCoupon = code;

            const payPriceUI = document.getElementById('pay-price-ui');
            if (payPriceUI) payPriceUI.innerText = currentFinalAmount.toLocaleString('vi-VN') + 'đ';

            msg.style.color = "#2cb63e";
            msg.innerText = "Đã áp dụng mã giảm giá thành công!";

            document.getElementById('coupon-code').readOnly = true;
            btn.style.display = "none";
        } else {
            msg.style.color = "#ea580c";
            msg.innerText = result.msg || "Mã không hợp lệ hoặc đã được sử dụng.";
        }
    } catch (e) {
        msg.innerText = "Lỗi kết nối máy chủ.";
    } finally {
        btn.innerText = "ÁP DỤNG"; btn.disabled = false;
    }
}

// Chuyển bước (Steps)
function goToStep(n) {
    document.querySelectorAll('.video-container iframe').forEach(iframe => {
        const currentSrc = iframe.src; iframe.src = ''; iframe.src = currentSrc;
    });
    document.querySelectorAll('.video-section').forEach(s => s.classList.remove('active'));
    const section = document.getElementById('section-' + n);
    if (section) {
        section.classList.add('active');
    } else if (n > 2) {
        document.getElementById('section-locked').classList.add('active');
    }
    updateUIProgress(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Hiện nội dung ẩn video 2
function revealMidText() {
    document.getElementById('display-mid-text').style.display = 'block';
    document.getElementById('btn-confirm-2').style.display = 'none';
    document.getElementById('btn-next-to-3').style.display = 'block';
    document.getElementById('display-mid-text').scrollIntoView({ behavior: 'smooth' });
}

// Xử lý bước bị khóa
function handleLockedStep(n) {
    document.querySelectorAll('.video-section').forEach(s => s.classList.remove('active'));
    document.getElementById('section-locked').classList.add('active');
    document.getElementById('locked-title').innerText = document.getElementById('cfg-t' + n).innerText;
    updateUIProgress(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Cập nhật giao diện tiến trình (Dots)
function updateUIProgress(n) {
    for (let i = 1; i <= 4; i++) {
        let item = document.getElementById('step-' + i);
        let dot = document.getElementById('dot-' + i);
        if (!item || !dot) continue;
        item.classList.remove('active', 'completed');
        if (i < n) { item.classList.add('completed'); dot.innerHTML = '✓'; }
        else if (i == n) { item.classList.add('active'); dot.innerHTML = i; }
        else { dot.innerHTML = i; }
    }
}

// Các hàm Popup
function showLockPopup() {
    document.getElementById('lockPopup').style.display = 'flex';
    var scriptURL = window.GLOBAL_SCRIPT_URL;
    var leadId = new URLSearchParams(window.location.search).get('id') || "";
    if (scriptURL && leadId) {
        fetch(scriptURL + "?action=logClick&id=" + encodeURIComponent(leadId) + "&button=MoKhoaVideo", { mode: 'no-cors' });
    }
}
function closePopup() { document.getElementById('lockPopup').style.display = 'none'; }
function scrollToPayment() {
    closePopup();
    const p = document.getElementById('video-sidebar-bottom');
    p.style.display = 'block';
    p.scrollIntoView({ behavior: 'smooth' });
}

// =========================================================
// TẠO MÃ QR + GỬI DỮ LIỆU VỀ SHEET (đã vá lỗi + đổi sang Mã Đơn Hàng)
// =========================================================
let checkStatusInterval;
function generateQR() {
    const scriptURL = window.GLOBAL_SCRIPT_URL;
    if (!scriptURL) return alert("Chưa có link AppScript!");

    const nameInput = document.getElementById('cust-name');
    const fullname = nameInput ? nameInput.value.trim() : "";
    const phone = document.getElementById('cust-phone').value.trim();
    const email = document.getElementById('cust-email').value.trim();
    const affInput = document.getElementById('aff_input');
    const affRef = affInput ? affInput.value : "";

    const phoneRegex = /^(0|\+84)\d{9,10}$/;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!fullname) return alert("Vui lòng nhập Họ tên!");
    if (!phoneRegex.test(phone)) return alert("Số điện thoại không hợp lệ (VD: 0912345678)!");
    if (!emailRegex.test(email)) return alert("Email không hợp lệ (VD: ten@email.com)!");

    const keyForOrder = (keyFromSheet || "VIDEO").toUpperCase();
    const orderSuffix = (Date.now() % 1000000).toString().padStart(6, '0');
    const orderCode = keyForOrder + orderSuffix;
    window.currentOrderCode = orderCode;

    const bank = document.getElementById('cfg-bank-name').innerText;      // Tên hiển thị cho khách
    const acc = document.getElementById('cfg-bank-acc').innerText;
    const user = document.getElementById('cfg-bank-user').innerText;
    const des = orderCode;

    // QR Sepay yêu cầu MÃ ngân hàng (MaNganHang) ở tham số bank, KHÔNG phải tên hiển thị (Tennganhang).
    // Dùng mã lấy từ Sheet; nếu Sheet chưa có MaNganHang thì fallback về tên hiển thị.
    const bankCodeForQR = String(bankCodeFromSheet || bank).replace(/\s+/g, '');

    document.getElementById('pay-bank').innerText = bank;
    document.getElementById('pay-acc').innerText = acc;
    document.getElementById('pay-user').innerText = user;
    document.getElementById('pay-des').innerText = des;
    document.getElementById('pay-amount-final').innerText = currentFinalAmount.toLocaleString('vi-VN') + 'đ';
    document.getElementById('qr-code').src = `https://qr.sepay.vn/img?bank=${encodeURIComponent(bankCodeForQR)}&acc=${encodeURIComponent(acc)}&amount=${currentFinalAmount}&des=${encodeURIComponent(des)}`;

    document.getElementById('customer-form').style.display = 'none';
    document.getElementById('payment-area').style.display = 'block';

    fetch(scriptURL, {
        method: 'POST', mode: 'no-cors',
        body: new URLSearchParams({ fullname, phone, email, coupon: currentCoupon, amount: currentFinalAmount, aff_ref: affRef, order_code: orderCode })
    });

    if (checkStatusInterval) clearInterval(checkStatusInterval);
    checkStatusInterval = setInterval(function () {
        checkPaymentStatus(orderCode);
    }, 3000);
}

async function checkPaymentStatus(orderCode) {
    const scriptURL = window.GLOBAL_SCRIPT_URL;
    if (!scriptURL) return;
    try {
        // Dùng GET: handler checkStatus ở doGet khớp theo MÃ ĐƠN (orderCode).
        // (doPost lại khớp theo SĐT nên gửi orderCode qua POST luôn báo "thiếu SĐT" -> không bao giờ báo thành công.)
        const response = await fetch(`${scriptURL}?action=checkStatus&orderCode=${encodeURIComponent(orderCode)}&sheetName=Khachhang`);
        const result = await response.json();

        if (result.success && result.status && result.status.toLowerCase() === "thành công") {
            clearInterval(checkStatusInterval);

            const paymentArea = document.getElementById('payment-area');
            const successArea = document.getElementById('success-area');

            if (paymentArea) paymentArea.style.display = 'none';
            if (successArea) {
                successArea.style.display = 'block';
                successArea.scrollIntoView({ behavior: 'smooth' });
            }
        }
    } catch (e) {
        console.error("Lỗi khi kiểm tra trạng thái thanh toán:", e);
    }
}

function resetForm() {
    document.getElementById('customer-form').style.display = 'block';
    document.getElementById('payment-area').style.display = 'none';
}

window.onload = initSync;
