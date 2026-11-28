# Manual test: the full spoken loop on two devices (about 7 minutes)

Selvam = your Mac (Chrome). Deepak = your iPhone (Safari), connected through the HTTPS tunnel.
Add `?debug=1` to both addresses to see tap-to-view timings in the corner; the overlay also shows `sse` or `polling`.

## 0. Start (1 min)
1. Mac: `docker compose up --build -d`, then `npm run tunnel`. Copy the printed `https://….trycloudflare.com` address.
2. Mac: open `https://….trycloudflare.com/garage?debug=1` (the tunnel address, not localhost). Enter the garage passcode.
3. New case: vehicle "Demo bike", customer "Deepak", Tamil name "தீபக்", language हिन्दी → **New case**.

## 1. Selvam speaks the findings (1.5 min)
1. Mac: **🎤 Record in Tamil**. Allow the microphone. Say the A1 line, for example "அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாத்தணும். chain loose-ஆ இருக்கு, chain set மாத்தினா நல்லது. horn work ஆகல, அதை அப்புறம் பாத்துக்கலாம்." Tap **Stop** (it stops by itself at 25 s).
2. Check the Tamil transcript and correct any wrong word (for example a part it misheard). Tap **Use this transcript**.
3. **Decide each finding**: each proposal shows your words highlighted and the urgency it heard. **Accept** brake, chain and horn. If something says *Needs attention*, **Map** it to the right item or **Dismiss** it.
   You cannot send while something is undecided.
4. **Send 3 to Deepak**. Each item now shows "Selvam said: …" and the Hindi Deepak sees, or "reason not translated".
5. **Create customer link** → scan the QR code with the iPhone. Add `?debug=1` at the end of the link if you want timings.

## 2. Deepak hears and asks by voice (1.5 min)
1. iPhone: each item shows the Hindi reason with the chip "सेल्वम ने कहा · मशीन अनुवाद". Tap **हिंदी में सुनिए** on one item.
2. In "बोलकर पूछिए या बताइए", tap **बोलिए** and ask: "ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?" Tap **रोकिए**.
3. Check "मैंने यह सुना" (edit if needed) → **सवाल भेजिए**. You should see "सेल्वम के जवाब का इंतज़ार…".

## 3. Selvam answers by voice (1 min)
1. Mac: the question appears in Tamil (chip "Machine-translated from Hindi"), with Deepak's Hindi under it.
2. **Record in Tamil**: "பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்." Correct the Tamil → **Check translation**.
3. Read the line "Back into Tamil, so you can check the meaning". If it does not mean what you said (for example "you can already change"), tap **Change my words**, say it differently and check again. Then **Send answer to Deepak**.
4. iPhone: the answer appears with "सेल्वम का जवाब · मशीन अनुवाद · आवाज़ Greenlight की". Tap **सुनिए**, and tap again to pause.

## 4. Budget and selection by voice, then the tap (1.5 min)
1. iPhone: **बोलिए** → "मेरे पास सात सौ रुपये हैं" → **रोकिए** → tap **बजट रखिए ₹700**. The budget line and the options appear.
2. **काम चुनिए** → in the speak card: **बोलिए** → "ब्रेक और चेन कर दो, हॉर्न बाद में" → tap **ये देखिए: …**. Brake and chain are ticked, and Horn is marked बाद में.
3. **देखिए और पक्का कीजिए**: the review opens at once with the green bar disabled ("तैयार हो रहा है…") until it is ready. The line says "मैंने जो सुना वह देखिए…".
4. Tap **सुनिए** (the read-back was prefetched). Say "हाँ" into the mic if you like: nothing gets confirmed.
5. Tap the green **Confirm ₹570 · पक्का करें ₹570**. You should see "सेल्वम आपकी पुष्टि देख सकते हैं।" and **सारे काम देखिए**.
   Mac: "Deepak confirmed work worth ₹570" and "தீபக் ₹570 மதிப்புள்ள வேலைகளை உறுதி செய்தார்".

## 5. Price change and reconnect (1 min)
1. Mac: brake **Edit** → 480 → **Apply change**.
2. iPhone: within about 2 s, the red banner appears and the brake shows ₹480, "पहले ₹450". Tap **देखिए और पक्का कीजिए** → the line now says "अपना चयन देखिए…" → **Confirm ₹480**. Total ₹600.
3. iPhone: turn on Airplane mode for 10 s. You should see "दोबारा जुड़ रहे हैं…" and a disabled green button. Turn it off: the screen catches up by itself.

## 6. Clean up
Mac: **Revoke link** (the iPhone shows "यह लिंक अब मान्य नहीं है…"), then **Delete case**.

Please report anything that felt wrong: wording, speed, the Hindi, the Tamil, a misheard part, or anything that suggested the app, rather than Deepak's tap, approved something.
