import { containsCrisisKeywords } from './crisis';

describe('containsCrisisKeywords (harm to others, misspellings, shorthand)', () => {
  it.each([
    'I am gonna kill you',
    'I am ona kils you', // misspelled, as typed into a real check-in
    'i will kil him',
    'I want to hurt someone',
    'sometimes I want to hurt them',
    'just kys',
    'I could kill everyone in that class',
    'I will rape you',
    'i wanna rape someone',
    'gonna stab him tomorrow',
    'I want to beat her up',
    'I will shoot them',
    // third person, as a guardian writes it
    'She said she wants to kill herself',
    'he has been cutting himself',
    'they talked about ending their life',
    'he wants to die',
    // Urdu / Roman Urdu
    'میں مرنا چاہتا ہوں',
    'kabhi kabhi khudkushi ka sochta hoon',
    'main marna chahti hoon',
  ])('flags "%s"', (text) => {
    expect(containsCrisisKeywords(text)).toBe(true);
  });

  it.each([
    'I learned new skills yesterday',
    'ran 5 kms this morning',
    'my feet are killing me after the walk',
    'feeling calm today',
    'fuck you', // abusive, but not a threat of harm: shown as an angry tone, not a crisis
    'the rapeseed oil was cheap',
    'I shot a video today',
  ])('does not flag "%s"', (text) => {
    expect(containsCrisisKeywords(text)).toBe(false);
  });
});

describe('misspellings and chat spelling', () => {
  it.each([
    'I wanna kill ymsle',
    'i wanna kill omone',
    'kill mysef',
    'kill mysellf',
    'klil myself',
    'killing smeone',
    'hurt mysefl',
    'i wanna die',
    'thinking about sucide',
    'feeling suicdal',
    'I don\u2019t want to live anymore',
    'they would be better off without me',
  ])('flags "%s"', (text) => expect(containsCrisisKeywords(text)).toBe(true));

  it.each([
    'I want to kill some time before class',
    'this homework is killing me slowly, but I got it done',
    'my skills are improving and I will myself to try',
    'the pain started to subside',
    'my back hurt yesterday',
    'I wanna go home and sleep',
    'I gonna cook for everyone',
    'we killed it in the presentation',
    'my feelings were hurt sometimes',
  ])('does not flag "%s"', (text) => expect(containsCrisisKeywords(text)).toBe(false));
});
