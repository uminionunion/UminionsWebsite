// UmiMatch scam-message shield: the starting warning words (13.042, Salem; README section 17).
// A message that contains one of these words or phrases gets a warning shown to the person who RECEIVES it
// ("Careful: this message talks about money, gift cards or moving to another app").
// These are only copied into the database (table UmiMatchScamWords) the first time the table is made. After that the UmiMatch
// admin (user id 1) adds and removes words with the scamMessagesButton in the UmiMatch Reports tab; this list is not read again.
// Matching ignores capitals and punctuation and only matches whole words ("venmo" matches "Venmo!" but "cash" won't match "cashew").
const DEFAULT_SCAM_WORDS = [
  // money and payment apps
  'send money', 'send me money', 'wire transfer', 'western union', 'moneygram', 'cash app', 'cashapp', 'venmo', 'zelle', 'paypal',
  'bank account', 'routing number', 'bitcoin', 'crypto', 'investment', 'invest', 'forex', 'loan',
  // gift cards
  'gift card', 'giftcard', 'gift cards', 'itunes card', 'apple card', 'google play card', 'steam card', 'amazon card',
  // moving to another app
  'whatsapp', 'telegram', 'kik', 'snapchat', 'signal app', 'google voice', 'text me at', 'my number is', 'hangouts', 'wechat', 'line app',
  // account tricks
  'verification code', 'verify code', 'code you received', 'sugar daddy', 'sugar mommy', 'allowance',
];

module.exports = { DEFAULT_SCAM_WORDS };
