// The structure of the Terms of Service and data privacy consent (spec Section 9 Privacy: collect only electrical readings and
// contact details, state a retention period, delete on request). The words are in the `consent` namespace, in both languages.
// The statement that readings and estimates are not meter readings or official bills (CLAUDE.md Section 5.8) is in `notBill`.
export const CONSENT_SECTIONS = [
  { id: 'about', list: false, parts: ['text'] },
  { id: 'collect', list: true, intro: 'intro', parts: ['readings', 'contact', 'business', 'nothingElse'] },
  { id: 'use', list: false, parts: ['text'] },
  { id: 'who', list: true, parts: ['owner', 'team', 'noSale'] },
  { id: 'keep', list: true, parts: ['raw', 'summaries'] },
  { id: 'rights', list: true, parts: ['delete', 'access', 'law'] },
  { id: 'notBill', list: false, parts: ['text'] },
];
