# Manual test: the full spoken loop on two devices, the receipt, and a look at every screen (about 12 minutes)

Selvam = your Mac (Chrome). Deepak = your iPhone (Safari), connected through the HTTPS tunnel.
Add `?debug=1` to both addresses to see tap-to-view timings in the corner; the overlay also shows `sse` or `polling`.

## 0. Start (1 min)
1. Mac: `docker compose up --build -d`, then `npm run tunnel`. Copy the printed `https://….trycloudflare.com` address.
2. Mac: open `https://….trycloudflare.com/garage?debug=1` (the tunnel address, not localhost). Enter the garage passcode.
3. New case: vehicle "Demo bike", customer "Deepak", Tamil name "தீபக்", language हिन्दी → **New case**.

## 1. Selvam speaks the findings (1.5 min)
1. Mac: the big round **Record in Tamil** button (a red ring counts down the 25 s). Allow the microphone. Say the A1 line, for example "அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாத்தணும். chain loose-ஆ இருக்கு, chain set மாத்தினா நல்லது. horn work ஆகல, அதை அப்புறம் பாத்துக்கலாம்." Tap **Stop** (it stops by itself at 25 s).
2. Check the Tamil transcript and correct any wrong word (for example a part it misheard). Tap **Use this transcript**.
3. **Decide each finding**: each proposal shows your words highlighted and the urgency it heard. **Accept** brake, chain and horn. If something says *Needs attention*, **Map** it to the right item or **Dismiss** it.
   You cannot send while something is undecided.
4. **Send 3 to Deepak**. Each item now shows "Selvam said: …", the Hindi Deepak sees (blue), and a **Tamil check** of that Hindi underneath (a longer reason offers **Check in Tamil**). If a reason was not translated, a plain line says why (for example "the translation service did not respond") and **Translate again** shows a new Hindi with its Tamil check first; **Use this translation** replaces what Deepak sees.
   Optional (B4 fix): in a new case, tap **Type instead**, paste the A1 line, and send: the reasons must translate exactly like a spoken turn.
5. **Create customer link** → scan the QR code with the iPhone. Add `?debug=1` at the end of the link if you want timings.

## 2. Deepak hears and asks by voice (1.5 min)
1. iPhone: each item shows the Hindi reason with the chip "सेल्वम ने कहा · मशीन अनुवाद". Tap **हिंदी में सुनिए** on one item.
2. In "बोलकर पूछिए या बताइए", tap **बोलिए** and ask: "ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?" Tap **रोकिए**.
3. Check "मैंने यह सुना" (edit if needed) → **सवाल भेजिए**. You should see "सेल्वम के जवाब का इंतज़ार…".

## 3. Selvam answers by voice (1 min)
1. Mac: the question appears in Tamil (chip "Machine-translated from Hindi"), with Deepak's Hindi under it.
2. **Record in Tamil**: "பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்." Correct the Tamil → **Check translation**. There is no Send button before this check.
3. Read the **Tamil check** ("Back into Tamil, so you can check the meaning"). If the automatic check finds a problem (for example "पहले ही", "already"), a red box says **This translation may change the meaning** with the reasons, and **Send answer to Deepak** stays grey. Try **Translate again**, or **Use simpler wording** (for example the Tanglish "Brake-ஐ இப்பவே change பண்ணிடுங்க. Horn-ஐ அப்புறம் பார்த்துக்கலாம்."), or, if you read it and it is right, tick **I checked it, send anyway (recorded)**. Then **Send answer to Deepak**: Deepak gets exactly the Hindi you saw.
4. iPhone: the answer appears with "सेल्वम का जवाब · मशीन अनुवाद · आवाज़ Greenlight की". Tap **सुनिए**, and tap again to pause.

## 4. Budget and selection by voice, then the tap (1.5 min)
1. iPhone: **बोलिए** → "मेरे पास सात सौ रुपये हैं" → **रोकिए** → tap **बजट रखिए ₹700**. The budget line and the options appear.
2. **काम चुनिए** → in the speak card: **बोलिए** → "ब्रेक और चेन कर दो, हॉर्न बाद में" → tap **ये देखिए: …**. Brake and chain are ticked, and Horn is marked बाद में.
3. **देखिए और पक्का कीजिए**: the review opens at once with the green bar disabled ("तैयार हो रहा है…") until it is ready. The line says "मैंने जो सुना वह देखिए…".
4. Tap **सुनिए** (the read-back was prefetched). Say "हाँ" into the mic if you like: nothing gets confirmed.
5. Tap the green **पक्का करें ₹570 · Confirm ₹570**. You should see "सेल्वम आपकी पुष्टि देख सकते हैं।" and **सारे काम देखिए**.
   Mac: "Deepak confirmed work worth ₹570" and "தீபக் ₹570 மதிப்புள்ள வேலைகளை உறுதி செய்தார்".

## 5. Price change and reconnect (1 min)
1. Mac: brake **Edit** → 480 → **Apply change**.
2. iPhone: within about 2 s, the red banner appears and the brake shows ₹480, "पहले ₹450". Tap **देखिए और पक्का कीजिए** → the line now says "अपना चयन देखिए…" → **Confirm ₹480**. Total ₹600.
3. iPhone: turn on Airplane mode for 10 s. You should see "दोबारा जुड़ रहे हैं…" and a disabled green button. Turn it off: the screen catches up by itself.

## 6. Receipt and verify (3 min)
1. iPhone: on the confirmed screen tap **🧾 रसीद** (also in the top bar). Check: "पक्का किया गया काम" with brake ₹480 and chain ₹120, **कुल ₹600**, "बजट ₹700: कुल रकम बजट के अंदर है", and under "मंज़ूरी का इतिहास" the brake **v1 ₹450** line in red, struck through, "…रद्द, क्योंकि कीमत ₹480 हो गई". Tap **EN** to see the English twin under each line.
2. iPhone: tap **तकनीकी जानकारी** (Technical details): record code (8 characters) and entry count. Note the record code.
3. iPhone: **WhatsApp पर भेजें**: WhatsApp opens with a Hindi and an English summary ending in the record code (no contact chosen for you). Come back; **सारांश कॉपी करें** shows "कॉपी हो गया".
4. iPhone: **रिकॉर्ड डाउनलोड करें (.json)**: a notice about conversation text appears first; tap the button again to download.
5. Mac: on the case screen, the green banner has **🧾 Open the receipt**: English with Tamil names, the same total and record code.
6. Mac: **Verify this record** (or open `…/verify`). **Choose a record file** → the downloaded .json (AirDrop it, or download it on the Mac with **Download record** on the garage receipt). Expect **VALID**, "The printed summary in the file matches the record", and the recomputed summary below.
7. Mac: **Try tampering** → **INVALID**, "Entry N was changed after it was recorded." → **Undo tampering** → VALID again. **Load the sample record** also shows VALID ("Sample scooter").
8. Mac (optional): **Print or save as PDF** on the receipt: an A4 black-on-white page without buttons.
9. Optional, in a new case: after Deepak confirms, Selvam changes a confirmed price. Before Deepak confirms again, open the receipt on both sides: "Updated record: Deepak needs to confirm again" lists the voided line, and the total leaves out the changed item.

## 7. Look at every screen (2 min)
Open each screen on the iPhone and on the Mac (narrow and wide window): the landing page `/`, garage sign-in and cases, the case workspace, every customer step (the progress dots at the top: काम › पूछिए › चुनिए › देखिए › पक्का), the receipt on both sides, `/verify`, and `/diag/mic`. Reference screenshots: `docs/screens/` (synthetic data). Over the tunnel, the top bar shows "Updated Ns ago" while live updates come by polling.
Report anything ugly, unclear, hard to read (Hindi or Tamil marks cut off), or hard to tap.

## 8. Clean up
Mac: **Revoke link** (the iPhone shows "यह लिंक अब मान्य नहीं है…"), then **Delete case**.

Please report anything that felt wrong: wording, speed, the Hindi, the Tamil, a misheard part, anything on the receipt or /verify that was unclear to a first-time reader, or anything that suggested the app, rather than Deepak's tap, approved something.
