import { h, S } from './core.js';
const own = () => S.owner?.name ? h(S.owner.name) : 'the person who invited you', mail = () => S.owner?.email ? `<a href="mailto:${h(S.owner.email)}">${h(S.owner.email)}</a>` : 'the person who invited you';
export const RULES = [
  ['Friends only', 'Wotcha isn\'t for dating or hooking up. If that\'s what you want, this is the wrong place.'],
  ['Adults only', 'You have to be 18 or over. If you think someone is younger, report them straight away.'],
  ['Be yourself', 'Use your real first name and photos of you. No photos of other people without asking them, and no photos of children.'],
  ['Be decent', 'No threats, hate, bullying, or sexual messages or photos.'],
  ['No money', 'Don\'t ask for money, sell things or share investment tips.'],
  ['Keep chats private', 'Don\'t share someone\'s messages or photos anywhere else.']
];
export const rules = () => `<div class="stack t">${RULES.map(([a, b]) => `<div class="block n"><h3>${a}</h3><p>${b}</p></div>`).join('')}</div><p class="mut mt">If you break these, you can get a warning, a 7-day pause or a ban. A person decides, not a computer. If you think we got it wrong, ${S.owner?.email ? 'email ' : 'tell '}${mail()}.</p>`;
export const safety = () => `<div class="stack t">${[
  ['If you\'re in danger', 'Call 999. If you can\'t speak, press 55 when asked.'],
  ['Meet somewhere public', 'Pick a busy place, in the daytime if you can. Don\'t go to someone\'s home or get in their car the first time.'],
  ['Tell someone', 'Tell a friend who you\'re meeting, where, and when you\'ll be back.'],
  ['Get there and back yourself', 'Then you can leave whenever you want. You never need a reason.'],
  ['Never send money', 'Not for travel, not for an emergency, not for anything. Real mates won\'t ask.'],
  ['Keep some things back', 'Don\'t share your home address, workplace or bank details with someone new.']
].map(([a, b]) => `<div class="block n"><h3>${a}</h3><p>${b}</p></div>`).join('')}</div>`;
export const privacy = () => `<div class="stack t legal">
<p>This is a small test of Wotcha, run by ${own()}. ${S.owner?.email ? `You can reach them at ${mail()}.` : ''}</p>
<h3>What we keep</h3><p>Your email, date of birth, first name, photos, city, what you write on your profile, who you'd like to meet, your waves, matches and messages, any reports, and when you last used the app. We don't track your location. We remove hidden details, such as where a photo was taken, before it uploads.</p>
<h3>Who sees it</h3><p>Other testers see your first name, age, city, photos and profile. They never see your email or date of birth. Only you and the person you're chatting to see your messages. If one of you reports the other, a copy of your last 40 messages goes to ${own()} so they can check what happened.</p>
<h3>Why we need it</h3><p>To run the app you've asked to use, and to keep people safe. We don't sell it, show adverts or use it to train AI.</p>
<h3>Where it's kept</h3><p>On Supabase, a database company, on servers in London. Your password is scrambled so nobody can read it, including us.</p>
<h3>How long</h3><p>Until you delete your account. Reports are kept after that, so someone can't break the rules, delete everything and come back. If you're banned, we also keep a scrambled version of your email.</p>
<h3>Your choices</h3><p>You can see, copy, change or delete your information from the Me page at any time. If you're not happy with how we handle it, you can complain to the Information Commissioner's Office at ico.org.uk.</p></div>`;
