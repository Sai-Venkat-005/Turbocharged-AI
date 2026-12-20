// Help-center articles the support assistant answers policy and how-to
// questions from (support-agent's search_help_center tool, through
// GET /internal/agent/help/search).
//
// Only write what the workshop actually does: the assistant is told to answer
// from these articles and to hand the chat to a person when nothing matches.
// Topics with no article yet (opening hours, cancellations and refunds,
// warranty, pick-up and drop) are escalated on purpose — add an article here
// once the workshop has decided the policy.
const { PACKAGES } = require('./catalog');
const { brands } = require('../db/models');

const STATIC_ARTICLES = [
    {
        title: 'Workshop location and contact details',
        url: '/contact',
        keywords: 'address location where directions map visit contact phone call number email walk-in walk in reach',
        body:
            'Turbocharged Car Care Center is on NH-65 at Abdullapurmet, Rangareddy, Telangana 501512, east of Hyderabad. ' +
            'Call 95159 25928 or email teamturbocharged@gmail.com. Walk-ins are welcome; booking online gets you a confirmed slot.',
    },
    {
        title: 'How to book a car service online',
        url: '/cars',
        keywords: 'book booking service appointment slot schedule how online car model package',
        body:
            'Open All cars, pick your brand and model, choose a service package (Essential, Comprehensive or Premium Care) and ' +
            'fill in your details, or log in first. You are then taken to the payment page. The booking starts as Pending until ' +
            'the workshop reviews it and marks it Approved or Rejected.',
    },
    {
        title: 'Paying for a booking or part order',
        url: '/pay',
        keywords: 'pay payment upi bank transfer transaction utr id money amount how to pay paid',
        body:
            'Pay the amount shown on the payment page by UPI or bank transfer, then paste the transaction / UTR ID on that page. ' +
            'The ID is attached to your latest pending booking. The workshop verifies every payment before confirming the booking.',
    },
    {
        title: 'Checking the status of a booking',
        url: '/status',
        keywords: 'status booking pending approved rejected confirmed check track my bookings history order',
        body:
            'Log in and open My Bookings to see every service booking and part order with its status. Pending means the workshop ' +
            'has not reviewed it yet; Approved means it is confirmed; Rejected means it could not be accepted, and you can contact ' +
            'the workshop to ask why.',
    },
    {
        title: 'Logging in and creating an account',
        url: '/account',
        keywords: 'login log in sign in account password registration number reg signup sign up create forgot email',
        body:
            'Log in with your email address and your vehicle registration number (it works as your password and is not case ' +
            'sensitive). New customers can create an account from the sign-up page, or simply book a service: an account is ' +
            'created from the booking details.',
    },
    {
        title: 'Spare parts and fitment',
        url: '/spares',
        keywords: 'spare part parts fit fitment compatible compatibility order buy genuine variant diesel petrol',
        body:
            'Every part is mapped to the exact models it fits; some only fit certain engine variants, shown as a note such as ' +
            '"diesel variants only". Use the parts finder with your car to see what fits, open the part and choose your vehicle ' +
            'to order. A part can only be ordered for a vehicle it fits. Part orders use the same payment and approval steps as ' +
            'service bookings.',
    },
    {
        title: 'Sending the workshop a message',
        url: '/message',
        keywords: 'message write contact reply response enquiry inquiry question part not listed',
        body:
            'Use Send a message on the contact page for a question about a booking or a part we do not list. The workshop usually ' +
            'replies the same working day.',
    },
    {
        title: 'Services the workshop offers',
        url: '/contact',
        keywords: 'services offer do repair brakes suspension filters fluids glass body electricals battery diagnostics inspection alignment ev cng hybrid',
        body:
            'Periodic servicing for petrol, diesel, CNG, hybrid and EV cars; brakes and suspension (pads, discs, shocks, ' +
            'alignment); filters and fluids matched to your engine family; glass and body (windshields, mirrors, lamps, bumpers); ' +
            'electricals (diagnostics, batteries, lighting, accessory fitment); and a multi-point health check on every service.',
    },
];

function packagesArticle() {
    const lines = PACKAGES.map(
        (p) => `${p.name} (${p.tagline}): ${p.includes.join(', ')}. For electric cars: ${p.evIncludes.join(', ')}.`
    );
    return {
        title: 'Service packages explained',
        url: '/cars',
        keywords: 'package packages essential comprehensive premium care difference include included what price cost ev electric',
        body:
            `${lines.join(' ')} Prices depend on the car model; each car page lists the price of all three packages.`,
    };
}

function brandsArticle() {
    const list = brands.listWithCounts().map((b) => `${b.name} (${b.model_count} models)`);
    return {
        title: 'Car brands we service',
        url: '/cars',
        keywords: 'brands brand makes make models model service my car do you service which cars maruti hyundai tata mahindra kia toyota',
        body: `The workshop services ${list.join(', ')}. If your model is not listed, send the workshop a message.`,
    };
}

const STOP = new Set('a an the i my me we you your is are do does can to for of on in at and or it how what when where which with'.split(' '));

const tokens = (text) =>
    String(text)
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 1 && !STOP.has(t));

// Two words match when equal, when one starts with the other (3+ letters:
// "pay" ~ "payment"), or when they share a 5-letter stem ("located" ~ "location").
function sameWord(a, b) {
    if (a === b) return true;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (short.length >= 3 && long.startsWith(short)) return true;
    return short.length >= 5 && long.slice(0, 5) === short.slice(0, 5);
}

// Keyword search: an article scores a point per query word found in its
// title or keywords, and half a point per word found only in the body.
function searchHelp(query, limit = 3) {
    const words = tokens(query);
    if (!words.length) return [];
    const articles = [...STATIC_ARTICLES, packagesArticle(), brandsArticle()];
    return articles
        .map((a) => {
            const strong = tokens(`${a.title} ${a.keywords}`);
            const weak = tokens(a.body);
            const score = words.reduce(
                (s, w) => s + (strong.some((k) => sameWord(w, k)) ? 1 : weak.some((k) => sameWord(w, k)) ? 0.5 : 0),
                0
            );
            return { a, score };
        })
        .filter((r) => r.score >= 1)
        .sort((x, y) => y.score - x.score)
        .slice(0, limit)
        .map(({ a }) => ({ title: a.title, body: a.body, url: a.url }));
}

module.exports = { searchHelp };
