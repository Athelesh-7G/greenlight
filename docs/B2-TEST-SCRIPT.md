# B2 manual test: two devices, about 5 minutes

Selvam = your Mac (Chrome or Safari). Deepak = your iPhone (Safari), connected through the HTTPS tunnel.
You need the app running with your `.env` (key and passcode) and the tunnel. The commands are in the B2 report.

## 0. Start
1. On the Mac: start the app (`docker compose up --build -d`), then start the tunnel (`npm run tunnel`). Copy the `https://….trycloudflare.com` address it prints.
2. On the Mac, open **that https address** + `/garage` (not localhost). The customer link is then created with the https address, so the iPhone can open it.
3. Enter the garage passcode. You should see **Cases**.

## 1. Seed scenario
1. Mac: New case → vehicle "Demo bike", customer language **हिन्दी** → **New case**.
2. Mac: Add finding:
   - **Brake pad set** + **Urgent** → Add.
   - **Chain set** + **Not stated** → Add.
   - **Horn** + **Can wait** → Add.
   Check: Tamil names appear beside the English, and each item shows "Draft".
3. Mac: **Send 3 to customer** → the items show "Sent".
4. Mac: **Create customer link** → a QR code appears. Scan it with the iPhone camera (or tap **Share on WhatsApp**).
5. iPhone: Hindi items with ₹450 / ₹120 / ₹250. Only the brake has the chip "मैकेनिक ने इसे ज़रूरी बताया". The address bar ends in `/c` (no token).
6. iPhone: **बजट बताइए** → tap **₹700**. Check: "आपका बजट 700 रुपये है।" and options ₹700, ₹570, ₹450, ₹370, ₹250, ₹120.
   Mac: the Activity feed shows "Customer set a budget of ₹700" within a second.
7. iPhone: tap the **₹570** option (brake + chain). On horn, tap **बाद में** → **देखिए और पक्का कीजिए**.
8. iPhone: the review shows the Hindi read-back. Tap **▶ सुनिए**: you should hear Aparna read the read-back with amounts in words. Tap **EN** at the top: English text appears under the Hindi, the audio stays Hindi, and the green button still says **Confirm ₹570 · पक्का करें ₹570**. Tap **हिन्दी** again.
   Mac: "What Deepak sees" shows the same read-back.
9. iPhone: tap the green **Confirm ₹570**. You should see "आपने 570 रुपये के काम पक्के किए।", brake and chain confirmed, horn under "बाद में तय करेंगे".
   Mac: the banner **Deepak confirmed ₹570** appears, with the Tamil line under it.

## 2. Change after confirmation (re-authorisation)
1. Mac: on Brake pad set tap **Edit**. Read the warning "Changing a confirmed item asks Deepak to confirm again". Set the price to **480** → **Apply change**.
   Check: brake shows "Needs re-confirmation" and Authorised work shows ₹120 (chain only).
2. iPhone (no reload): the red banner "सेल्वम ने कीमत या विवरण बदला है…" appears, the brake shows **₹480** with "पहले ₹450", and chain still shows "✓ पक्का".
3. iPhone: the brake is ticked → **देखिए और पक्का कीजिए** → **Confirm ₹480**. Check: "आपने 600 रुपये के काम पक्के किए।"
   Mac: **Deepak confirmed ₹600**.

## 3. Stale tap
1. iPhone: open the choice again: tap "सेल्वम के बताए काम" → **काम चुनिए**. Tick horn → **देखिए और पक्का कीजिए**. Do NOT confirm yet.
2. Mac: Edit horn → quantity 2 → **Apply change**.
3. iPhone: the review closes by itself, the red banner appears, and no active green button remains for the old ₹250. If you were fast enough to tap it, you get the "कुछ बदल गया है" message and nothing is approved.

## 4. Network drop
1. iPhone: turn on **Airplane mode** for about 10 s. You should see "दोबारा जुड़ रहे हैं…" and the green button is disabled.
2. Mac: change something (for example remove horn).
3. iPhone: turn Airplane mode off. Within a few seconds the screen shows the new state, without a reload.

## 5. Audio unavailable
Either stop the tunnel and use the Mac only, or set `SPEND_CAP_DAILY_INR=0.01` in `.env` and rebuild. The review screen then says "आवाज़ अभी उपलब्ध नहीं है…" or "लाइव आवाज़ अभी रुकी हुई है…", and **Confirm still works**. (Remove that line afterwards.)

## 6. Revoke the link
1. Mac: **Revoke link**.
2. iPhone: within a second it shows "यह लिंक अब मान्य नहीं है…". Scanning the old QR code shows the same page.
3. Mac: **New link** gives a fresh QR code, which works.

## 7. Clean up
Mac: **Delete case** → tap again to confirm.

Please report anything that felt wrong: confusing words, slow updates, small buttons, Hindi that sounds unnatural, anything that suggested the app (not you) approved something.
