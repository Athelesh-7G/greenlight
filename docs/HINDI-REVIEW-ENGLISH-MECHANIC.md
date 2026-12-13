# Hindi strings added for the English-speaking mechanic (DEC-397)

**Status: DRAFT, not reviewed by a native Hindi speaker.** They are the reviewed customer lines `dirAsked` / `dirAnswered` (`client/src/customer/strings.ts`) with तमिल replaced by अंग्रेज़ी, shown only to a Hindi customer in an English-speaking mechanic's case. Source: `EN_MECH_DIR` in `client/src/customer/CustomerApp.tsx`.

Reviewer: correct the Hindi in the source file and note the review here.

| Where | English | Hindi (draft) |
|---|---|---|
| Customer phone, a question's direction line | You asked in Hindi → Selvam reads it in English | आपने हिंदी में पूछा → सेल्वम इसे अंग्रेज़ी में पढ़ते हैं |
| Customer phone, an answer's direction line | Selvam answered in English → you read it in Hindi | सेल्वम ने अंग्रेज़ी में जवाब दिया → आप हिंदी में पढ़ते हैं |

No Tamil or Telugu strings were added. A Telugu customer in an English case sees no direction line (the Telugu table is unchanged and still gated).
