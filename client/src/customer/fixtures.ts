// Test fixture: a customer view at the A5 review step (brake + chain, horn deferred, total 570).
import type { CustomerView } from '../../../server/view-types.ts';

export function reviewView(overrides: Partial<CustomerView> = {}, status: 'ACTIVE' | 'STALE' | 'CONFIRMED' = 'ACTIVE'): CustomerView {
  return {
    role: 'customer',
    case_ref: 'c0ffee0123456789',
    mode: 'live',
    scenario_id: null,
    has_receipt: false,
    confirm_hash: null,
    revision: 9,
    vehicle_label: 'Demo bike',
    language: 'hi',
    budget_paise: 70000,
    budget: { text: 'आपका बजट 700 रुपये है।', en: 'Your budget is 700 rupees.' },
    items: [
      { item_id: 'b', version: 1, key: 'brake_pad_set', label: 'ब्रेक पैड सेट', label_en: 'Brake pad set (front)', qty: 1, unit_price_paise: 45000, price_paise: 45000, price_display: '₹450', urgency_chip: { text: 'मैकेनिक ने इसे ज़रूरी बताया', en: 'Mechanic marked this urgent' }, state: 'SENT', selectable: true, previous_price_paise: null, previous_price_display: null, reason: null, reason_pending: false, line_en: 'x', has_audio: true },
      { item_id: 'c', version: 1, key: 'chain_set', label: 'चेन सेट', label_en: 'Chain set', qty: 1, unit_price_paise: 12000, price_paise: 12000, price_display: '₹120', urgency_chip: null, state: 'SENT', selectable: true, previous_price_paise: null, previous_price_display: null, reason: null, reason_pending: false, line_en: 'x', has_audio: true },
      { item_id: 'h', version: 1, key: 'horn', label: 'हॉर्न', label_en: 'Horn', qty: 1, unit_price_paise: 25000, price_paise: 25000, price_display: '₹250', urgency_chip: null, state: 'SENT', selectable: true, previous_price_paise: null, previous_price_display: null, reason: null, reason_pending: false, line_en: 'x', has_audio: true },
    ],
    options: { kind: 'no_budget' },
    selection: {
      selection_id: 'sel-570',
      status,
      total_paise: 57000,
      total_display: '₹570',
      over_budget: false,
      items: [
        { item_id: 'b', label: 'ब्रेक पैड सेट', label_en: 'Brake pad set (front)', qty: 1, price_paise: 45000, price_display: '₹450' },
        { item_id: 'c', label: 'चेन सेट', label_en: 'Chain set', qty: 1, price_paise: 12000, price_display: '₹120' },
      ],
      deferred: [{ item_id: 'h', label: 'हॉर्न', label_en: 'Horn' }],
      readback: {
        text: 'आपने ये काम चुने हैं: ब्रेक पैड सेट 450 रुपये और चेन सेट 120 रुपये। कुल 570 रुपये। पक्का करने के लिए हरा बटन दबाइए।',
        en: 'You selected: Brake pad set (front) 450 rupees and Chain set 120 rupees. Total 570 rupees. Tap the green button to confirm.',
      },
      has_audio: true,
      review_line: { text: 'अपना चयन देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।', en: 'Review your selection. Tap Confirm only if the selection and amount are correct.' },
      basis: 'taps',
    },
    summary: { lines: [], total_paise: 0, total_display: '₹0', pending_reauth: [], later: [] },
    banners: [],
    confirmed_notice: null,
    questions: [],
    texts: {
      review_prompt: { text: 'मैंने जो सुना वह देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।', en: 'Review what I heard. Tap Confirm only if the selection and amount are correct.' },
      review_selection: { text: 'अपना चयन देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।', en: 'Review your selection. Tap Confirm only if the selection and amount are correct.' },
      answer_label: { text: 'सेल्वम का जवाब · मशीन अनुवाद · आवाज़ Greenlight की', en: "Selvam's answer · machine-translated · spoken by Greenlight" },
      reason_chip: { text: 'सेल्वम ने कहा · मशीन अनुवाद', en: 'Selvam said · machine-translated' },
      stale: { text: 'कुछ बदल गया है। कृपया नया विवरण देखिए।', en: 'Something changed. Please review the new details.' },
      machine_label: { text: 'मशीन अनुवाद', en: 'Machine-translated' },
      greeting: { text: 'सेल्वम ने आपकी गाड़ी देख ली है। सुनने के लिए बटन दबाइए।', en: 'Selvam has checked your vehicle. Tap to listen.' },
    },
    speech: 'available',
    integrity: 'OK',
    ...overrides,
  };
}
