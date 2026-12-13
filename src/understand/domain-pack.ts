// Domain packs (DEC-201, DEC-230): the word lists the understanding modules use for one service domain (two-wheeler
// garage, RO / water-purifier service). Pure: a Zod schema and the garage defaults, no file reading. The defaults are
// exactly the lists findings.ts, translation-risk.ts and answer-meaning.ts used before packs existed, so a garage
// case (and every caller that passes no pack) behaves as before; config/domains/garage/pack.json must equal them
// (tested). The pack travels with a case's rate card (`withPack`), so code that only receives a card (server/views.ts)
// still uses the right lists.
import { z } from 'zod';
import type { RateCard } from '../engine/rate-card.ts';

export const DOMAINS = ['garage', 'ro'] as const;
export type Domain = (typeof DOMAINS)[number];

const Words = z.array(z.string().min(1));

const DomainPackSchema = z.strictObject({
  id: z.enum(DOMAINS),
  /** Case-ID prefix that selects this domain ("" = no prefix: the garage, which also covers "s-" sample cases). */
  case_prefix: z.string().regex(/^([a-z]+-)?$/),
  labels: z.strictObject({ en: z.string().min(1), hi: z.string().min(1), ta: z.string().min(1) }),
  findings: z.strictObject({
    /** A part-like word that names no rate-card item and needs diagnosis (Needs attention, DEC-58). */
    topic_words: Words,
    /** Keys a topic clause does not create ("oil leak" is not an engine-oil change). */
    suppressed_by_topic: Words,
    /** Within one clause, naming the second item means the first is only its location (DEC-177). */
    suppressed_in_clause_by: z.record(z.string(), Words),
    /** Parts that are not on the card (DEC-181). */
    part_words: Words,
    /** Change or repair verbs and fault words (DEC-181). */
    repair_words: Words,
  }),
  risk: z.strictObject({
    /** Part words in "<part> dead" idioms, removed before sensitive-wording matching. */
    idiom_parts: Words,
    /** Brake words in "apply the brake" idioms (empty: the idiom is not used). */
    brake_words: Words,
  }),
  meaning: z.strictObject({
    /** Gate-only Tamil-side aliases that are not rate-card aliases (B6: Saaras writes "break" for brake). */
    gate_aliases: z.array(z.strictObject({ key: z.string().min(1), alias: z.string().min(1) })),
  }),
  /** DEC-376: card aliases that are recorded mishearings (Saaras wrote "sponge filter" for "spun filter"). They match
   * transcripts like any alias but are never sent as speech hints (keyterms.ts), so the hint list does not invite the
   * mishearing. Absent = none (the garage pack). */
  misheard_aliases: Words.optional(),
  /** DEC-397: names and words an English-speaking mechanic uses that the card's English label and Latin aliases do not
   * cover ("brake pads", "flat tyre"). Read only for an English-mechanic case, so Tamil and Hindi cases (and the
   * speech hints) are unchanged. Every key must be on the domain's card (tested). Absent = none. */
  english: z
    .strictObject({
      aliases: z.array(z.strictObject({ key: z.string().min(1), alias: z.string().min(1) })),
      part_words: Words.optional(),
      repair_words: Words.optional(),
    })
    .optional(),
});

export type DomainPack = z.infer<typeof DomainPackSchema>;
export type FindingLists = DomainPack['findings'];
export type RiskLists = DomainPack['risk'];

export class DomainPackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainPackError';
  }
}

export function parseDomainPack(input: unknown): DomainPack {
  const parsed = DomainPackSchema.safeParse(input);
  if (!parsed.success) throw new DomainPackError(`invalid domain pack: ${parsed.error.message}`);
  return parsed.data;
}

const en = (key: string, ...aliases: string[]) => aliases.map((alias) => ({ key, alias }));

/** The garage lists as they were in findings.ts, translation-risk.ts and answer-meaning.ts before DEC-230. */
export const GARAGE_PACK: DomainPack = {
  id: 'garage',
  case_prefix: '',
  labels: { en: 'Two-wheeler garage', hi: 'टू-व्हीलर गैरेज', ta: 'டூ-வீலர் கேரேஜ்' },
  findings: {
    topic_words: ['leak', 'லீக்', 'லீக்கேஜ்', 'leakage'],
    suppressed_by_topic: ['engine_oil'],
    // DEC-234: the rear tyre and both tubes are locations too ("பின் டயர்ல பஞ்சர்"); inert for keys not on the card.
    suppressed_in_clause_by: { front_tyre: ['puncture_repair'], rear_tyre: ['puncture_repair'], front_tube: ['puncture_repair'], rear_tube: ['puncture_repair'] },
    part_words: ['silencer', 'சைலன்சர்', 'சைலென்சர்', 'mirror', 'மிரர்', 'seat', 'சீட்', 'stand', 'ஸ்டாண்ட்', 'handle', 'ஹேண்டில்', 'gear', 'கியர்', 'meter', 'மீட்டர்', 'speedometer', 'wiring', 'வயரிங்', 'indicator', 'இண்டிகேட்டர்', 'mudguard', 'suspension', 'shock absorber', 'ஷாக்', 'wheel', 'வீல்', 'rim', 'ரிம்', 'spoke', 'bearing', 'பேரிங்', 'kick', 'கிக்', 'self start', 'piston', 'பிஸ்டன்', 'valve', 'gasket', 'radiator', 'tank', 'டேங்க்', 'lock', 'லாக்', 'disc', 'டிஸ்க்', 'fork', 'tail light', 'light', 'லைட்'],
    repair_words: ['மாத்த', 'மாற்ற', 'மாத்து', 'மாத்தி', 'ரிப்பேர்', 'சரி பண்ண', 'சரிபண்ண', 'ஒட்ட', 'சர்வீஸ்', 'repair', 'change', 'replace', 'fix', 'service', 'பிரச்சனை', 'பிரச்னை', 'problem', 'சத்தம்', 'noise', 'லூஸ்', 'loose', 'தேஞ்ச', 'worn', 'உடைஞ்ச', 'உடைந்த', 'broken', 'கிழிஞ்ச', 'அடைச்ச', 'போச்சு', 'போயிடுச்சு', 'வேலை செய்யல', 'work ஆகல', 'damage'],
  },
  risk: {
    idiom_parts: ['battery', 'batteri', 'बैटरी', 'பேட்டரி', 'engine', 'इंजन', 'இன்ஜின்', 'இஞ்சின்', 'self', 'सेल्फ', 'செல்ஃப்', 'bulb', 'बल्ब', 'பல்ப்', 'horn', 'हॉर्न', 'ஹாரன்', 'ஹார்ன்'],
    brake_words: ['brake', 'break', 'ब्रेक', 'பிரேக்', 'ப்ரேக்'],
  },
  meaning: { gate_aliases: [{ key: 'brake_pad_set', alias: 'break' }] },
  // DEC-397: English-mechanic names and part words (config/domains/garage/pack.json holds the same list).
  english: {
    aliases: [
      ...en('brake_pad_set', 'brake pads', 'front brake pads', 'front brakes', 'disc pads', 'disc brake pads'),
      ...en('chain_set', 'chains', 'chain kit', 'chain sprocket kit', 'sprocket', 'sprockets', 'drive chain'),
      ...en('horn', 'horns'),
      ...en('clutch_cable', 'clutch cables', 'clutch wires'),
      ...en('spark_plug', 'spark plugs', 'plugs'),
      ...en('headlight_bulb', 'headlights', 'head light', 'head lamp', 'headlamp', 'headlight bulbs', 'front light'),
      ...en('front_tyre', 'front tyres', 'front tires', 'tyres', 'tires'),
      ...en('battery', 'batteries'),
      ...en('air_filter', 'air filters', 'filters'),
      ...en('water_wash', 'wash', 'washing', 'bike washing'),
      ...en('general_service', 'servicing'),
      ...en('puncture_repair', 'flat tyre', 'flat tire', 'punctured', 'punctures'),
      ...en('accelerator_cable', 'throttle', 'throttle wire', 'accelerator cables'),
      ...en('carburettor_cleaning', 'carb', 'carb cleaning'),
      ...en('rear_tyre', 'back tire', 'rear tyres', 'rear tires', 'back tyres'),
      ...en('rear_tube', 'rear tubes', 'back tubes'),
      ...en('front_tube', 'front tubes'),
      ...en('rear_brake_shoe', 'brake shoes', 'rear brake', 'rear brakes', 'back brake', 'back brakes', 'rear brake shoes'),
      ...en('brake_cable', 'brake cables', 'brake wires'),
      ...en('speedometer_cable', 'speedometer wire', 'speedo cable'),
      ...en('indicator_bulb', 'indicators', 'indicator light', 'indicator lights', 'blinker', 'blinkers'),
      ...en('tail_lamp_bulb', 'tail lights', 'tail lamps', 'brake light'),
      ...en('mirror', 'mirrors', 'rear view mirror', 'side mirror'),
      ...en('side_stand_spring', 'stand spring'),
      ...en('self_motor_repair', 'self start', 'starter motor', 'self starter motor'),
      ...en('fork_oil_seal', 'fork seals', 'front fork seal'),
      ...en('rear_shock_absorber', 'shocks', 'rear shocks', 'shock absorbers', 'rear suspension'),
      ...en('wheel_bearing', 'wheel bearings'),
      ...en('chain_adjust', 'chain adjustment', 'chain lubrication', 'chain tightening'),
      ...en('drive_belt', 'belts'),
      ...en('roller_weights', 'rollers'),
    ],
    part_words: ['handlebar', 'footrest', 'number plate', 'side panel', 'chain cover', 'speedo', 'exhaust', 'brake lever', 'clutch lever'],
  },
};

/** A parsed rate card with the domain pack of the cases that use it (the card itself is unchanged and strict). */
export type DomainCard = RateCard & { readonly pack?: DomainPack };

export function withPack(card: RateCard, pack: DomainPack): DomainCard {
  return { ...card, pack };
}

/** The pack carried by a card, or the garage pack (every card loaded before DEC-230). */
export function packOf(card: RateCard): DomainPack {
  return (card as DomainCard).pack ?? GARAGE_PACK;
}

/** The domain a case ID belongs to: "ro-" is the RO service; anything else (including "s-" samples) is the garage. */
export function domainOfCase(caseId: string): Domain {
  return caseId.startsWith('ro-') ? 'ro' : 'garage';
}
