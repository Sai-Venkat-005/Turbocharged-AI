/*
 * Vehicle catalog seed data — Indian-market models, by brand.
 *
 * Which models are listed, and their popularity ranks, come from public
 * industry sales data: the H1 2026 (Jan–Jun) "Top 25 selling cars in India"
 * table published by AutoPunditz, cross-checked against SIAM dispatch data
 * (Oct 2026) on V3Cars. `sales` is only set for models that appear in that
 * top-25 table; other brands' models are their current mainstream sellers.
 *
 * Photos are NOT bundled from any car portal. Most cars use the workshop's
 * own photos (`source: 'own'` in image-credits.json). For the rest,
 * `npm run catalog:images` downloads the model's Wikipedia lead photo
 * (Wikimedia Commons, freely licensed) into public/uploads/cars/<slug>.jpg and
 * records the author and licence, which the UI shows as attribution.
 *
 * `engines` and `platform` / `shell` drive spare-part fitment (see parts.js):
 *   - engines   → oil filter, spark plugs, diesel fuel filter
 *   - platform  → brake pads, air filter, cabin filter (defaults to the model)
 *   - shell     → windshield, mirrors, wipers (defaults to the model; set
 *                 only for badge-engineered twins sharing the same body)
 */

const BRANDS = [
    { slug: 'maruti-suzuki', name: 'Maruti Suzuki' },
    { slug: 'tata', name: 'Tata' },
    { slug: 'mahindra', name: 'Mahindra' },
    { slug: 'hyundai', name: 'Hyundai' },
    { slug: 'kia', name: 'Kia' },
    { slug: 'toyota', name: 'Toyota' },
    { slug: 'mg', name: 'MG' },
    { slug: 'skoda', name: 'Skoda' },
    { slug: 'honda', name: 'Honda' },
    { slug: 'renault', name: 'Renault' },
    { slug: 'volkswagen', name: 'Volkswagen' },
    { slug: 'nissan', name: 'Nissan' },
];

// Engine families. Parts tied to an engine fit every model listing that code.
const ENGINES = {
    MS_K10C: { label: 'Suzuki 1.0 K10C petrol', fuel: 'petrol' },
    MS_K10T: { label: 'Suzuki 1.0 K10C Boosterjet turbo-petrol', fuel: 'petrol' },
    MS_K12N: { label: 'Suzuki 1.2 K12N DualJet petrol', fuel: 'petrol' },
    MS_Z12E: { label: 'Suzuki 1.2 Z12E petrol', fuel: 'petrol' },
    MS_G12B: { label: 'Suzuki 1.2 G12B petrol', fuel: 'petrol' },
    MS_K15C: { label: 'Suzuki 1.5 K15C petrol (mild hybrid)', fuel: 'petrol' },
    TY_M15D: { label: 'Toyota 1.5 M15D strong hybrid', fuel: 'petrol' },
    TY_M20A: { label: 'Toyota 2.0 M20A petrol / hybrid', fuel: 'petrol' },
    TY_2GD: { label: 'Toyota 2.4 2GD-FTV diesel', fuel: 'diesel' },
    TY_1GD: { label: 'Toyota 2.8 1GD-FTV diesel', fuel: 'diesel' },
    TY_2TR: { label: 'Toyota 2.7 2TR-FE petrol', fuel: 'petrol' },
    HK_K12: { label: 'Hyundai/Kia 1.2 Kappa petrol', fuel: 'petrol' },
    HK_T10: { label: 'Hyundai/Kia 1.0 T-GDi turbo-petrol', fuel: 'petrol' },
    HK_G15: { label: 'Hyundai/Kia 1.5 MPi petrol', fuel: 'petrol' },
    HK_T15: { label: 'Hyundai/Kia 1.5 T-GDi turbo-petrol', fuel: 'petrol' },
    HK_D15: { label: 'Hyundai/Kia 1.5 CRDi diesel', fuel: 'diesel' },
    TA_R12: { label: 'Tata 1.2 Revotron petrol', fuel: 'petrol' },
    TA_T12: { label: 'Tata 1.2 Revotron turbo-petrol', fuel: 'petrol' },
    TA_P15: { label: 'Tata 1.5 Hyperion petrol', fuel: 'petrol' },
    TA_D15: { label: 'Tata 1.5 Revotorq / Kryojet diesel', fuel: 'diesel' },
    TA_D20: { label: 'Tata 2.0 Kryotec diesel', fuel: 'diesel' },
    MH_D22: { label: 'Mahindra 2.2 mHawk diesel', fuel: 'diesel' },
    MH_P20: { label: 'Mahindra 2.0 mStallion turbo-petrol', fuel: 'petrol' },
    MH_P12: { label: 'Mahindra 1.2 mStallion turbo-petrol', fuel: 'petrol' },
    MH_D15X: { label: 'Mahindra 1.5 turbo-diesel (XUV 3XO)', fuel: 'diesel' },
    MH_D15B: { label: 'Mahindra 1.5 mHawk100 diesel', fuel: 'diesel' },
    HN_L12: { label: 'Honda 1.2 i-VTEC petrol', fuel: 'petrol' },
    HN_L15: { label: 'Honda 1.5 i-VTEC petrol', fuel: 'petrol' },
    VAG_10: { label: 'Skoda/VW 1.0 TSI turbo-petrol', fuel: 'petrol' },
    VAG_15: { label: 'Skoda/VW 1.5 TSI turbo-petrol', fuel: 'petrol' },
    RN_SCE: { label: 'Renault 1.0 SCe petrol', fuel: 'petrol' },
    RN_B4D: { label: 'Renault/Nissan 1.0 Energy petrol', fuel: 'petrol' },
    RN_T10: { label: 'Renault/Nissan 1.0 turbo-petrol', fuel: 'petrol' },
    MG_P15: { label: 'MG 1.5 turbo-petrol', fuel: 'petrol' },
    MG_D20: { label: 'MG 2.0 diesel', fuel: 'diesel' },
};

// Shared platforms (brakes, filters) and shared body shells (glass, mirrors).
const PLATFORMS = {
    'ms-heartect-swift': 'Swift / Dzire platform',
    'ms-baleno': 'Baleno / Glanza / Fronx / Taisor platform',
    'ms-ertiga': 'Ertiga / Rumion platform',
    'ms-gvitara': 'Grand Vitara / Hyryder platform',
    'hk-creta': 'Creta / Seltos platform',
    'vag-mqb-in': 'Skoda/VW MQB-A0-IN platform',
    'rn-cmfa-plus': 'Renault/Nissan CMF-A+ platform',
    'tata-omega': 'Harrier / Safari (OMEGARC) platform',
};

const SHELLS = {
    'baleno-glanza': 'Baleno / Glanza body',
    'fronx-taisor': 'Fronx / Taisor body',
    'ertiga-rumion': 'Ertiga / Rumion body',
    'gvitara-hyryder': 'Grand Vitara / Hyryder body',
};

// segment → service price tier (see SERVICE_BASE in seed.js)
const VEHICLES = [
    // ── Maruti Suzuki ──
    { slug: 'maruti-dzire', brand: 'maruti-suzuki', model: 'Dzire', body: 'Sedan', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_Z12E'], platform: 'ms-heartect-swift', wiki: ['Suzuki Dzire', 'Maruti Suzuki Dzire'], sales: { units: 126204, rank: 1, growth: '+31%' } },
    { slug: 'maruti-ertiga', brand: 'maruti-suzuki', model: 'Ertiga', body: 'MPV', fuels: 'Petrol · CNG', seats: 7, segment: 'mid', engines: ['MS_K15C'], platform: 'ms-ertiga', shell: 'ertiga-rumion', wiki: ['Suzuki Ertiga'], sales: { units: 108295, rank: 4, growth: '+18%' } },
    { slug: 'maruti-wagon-r', brand: 'maruti-suzuki', model: 'Wagon R', body: 'Hatchback', fuels: 'Petrol · CNG', seats: 5, segment: 'entry', engines: ['MS_K10C', 'MS_K12N'], wiki: ['Maruti Suzuki Wagon R', 'Suzuki Wagon R'], sales: { units: 100704, rank: 5, growth: '-1%' } },
    { slug: 'maruti-swift', brand: 'maruti-suzuki', model: 'Swift', body: 'Hatchback', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_Z12E'], platform: 'ms-heartect-swift', wiki: ['Suzuki Swift'], sales: { units: 97747, rank: 6, growth: '+5%' } },
    { slug: 'maruti-baleno', brand: 'maruti-suzuki', model: 'Baleno', body: 'Hatchback', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_K12N'], platform: 'ms-baleno', shell: 'baleno-glanza', wiki: ['Suzuki Baleno (2015)', 'Suzuki Baleno'], sales: { units: 96996, rank: 7, growth: '+19%' } },
    { slug: 'maruti-fronx', brand: 'maruti-suzuki', model: 'Fronx', body: 'Compact SUV', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_K12N', 'MS_K10T'], platform: 'ms-baleno', shell: 'fronx-taisor', wiki: ['Suzuki Fronx'], sales: { units: 95441, rank: 8, growth: '+8%' } },
    { slug: 'maruti-brezza', brand: 'maruti-suzuki', model: 'Brezza', body: 'Compact SUV', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_K15C'], wiki: ['Suzuki Brezza', 'Maruti Suzuki Brezza'], sales: { units: 88967, rank: 11, growth: '-5%' } },
    { slug: 'maruti-victoris', brand: 'maruti-suzuki', model: 'Victoris', body: 'SUV', fuels: 'Petrol · Hybrid · CNG', seats: 5, segment: 'mid', engines: ['MS_K15C', 'TY_M15D'], wiki: ['Maruti Suzuki Victoris', 'Suzuki Victoris'], sales: { units: 73912, rank: 12, growth: 'New' }, trending: true },
    { slug: 'maruti-eeco', brand: 'maruti-suzuki', model: 'Eeco', body: 'Van', fuels: 'Petrol · CNG', seats: 7, segment: 'entry', engines: ['MS_G12B'], wiki: ['Maruti Suzuki Eeco', 'Suzuki Every'], sales: { units: 71424, rank: 13, growth: '+8%' } },
    { slug: 'maruti-alto-k10', brand: 'maruti-suzuki', model: 'Alto K10', body: 'Hatchback', fuels: 'Petrol · CNG', seats: 5, segment: 'entry', engines: ['MS_K10C'], wiki: ['Maruti Suzuki Alto K10', 'Suzuki Alto'], sales: { units: 64747, rank: 16, growth: '+43%' }, trending: true },
    { slug: 'maruti-grand-vitara', brand: 'maruti-suzuki', model: 'Grand Vitara', body: 'SUV', fuels: 'Petrol · Hybrid · CNG', seats: 5, segment: 'mid', engines: ['MS_K15C', 'TY_M15D'], platform: 'ms-gvitara', shell: 'gvitara-hyryder', wiki: ['Maruti Suzuki Grand Vitara', 'Suzuki Grand Vitara (2022)'], sales: { units: 45811, rank: 24, growth: '-18%' } },

    // ── Tata ──
    { slug: 'tata-punch', brand: 'tata', model: 'Punch', body: 'Micro SUV', fuels: 'Petrol · CNG · EV', seats: 5, segment: 'compact', engines: ['TA_R12'], wiki: ['Tata Punch'], sales: { units: 119303, rank: 2, growth: '+41%' }, trending: true },
    { slug: 'tata-nexon', brand: 'tata', model: 'Nexon', body: 'Compact SUV', fuels: 'Petrol · Diesel · CNG · EV', seats: 5, segment: 'compact', engines: ['TA_T12', 'TA_D15'], wiki: ['Tata Nexon'], sales: { units: 118166, rank: 3, growth: '+35%' } },
    { slug: 'tata-sierra', brand: 'tata', model: 'Sierra', body: 'SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'mid', engines: ['TA_P15', 'TA_D15'], wiki: ['Tata Sierra (2025)', 'Tata Sierra'], sales: { units: 43420, rank: 25, growth: 'New' }, trending: true },
    { slug: 'tata-tiago', brand: 'tata', model: 'Tiago', body: 'Hatchback', fuels: 'Petrol · CNG · EV', seats: 5, segment: 'entry', engines: ['TA_R12'], wiki: ['Tata Tiago'] },
    { slug: 'tata-altroz', brand: 'tata', model: 'Altroz', body: 'Hatchback', fuels: 'Petrol · Diesel · CNG', seats: 5, segment: 'compact', engines: ['TA_R12', 'TA_D15'], wiki: ['Tata Altroz'] },
    { slug: 'tata-harrier', brand: 'tata', model: 'Harrier', body: 'SUV', fuels: 'Diesel · EV', seats: 5, segment: 'premium', engines: ['TA_D20'], platform: 'tata-omega', wiki: ['Tata Harrier'] },
    { slug: 'tata-safari', brand: 'tata', model: 'Safari', body: 'SUV', fuels: 'Diesel', seats: 7, segment: 'premium', engines: ['TA_D20'], platform: 'tata-omega', wiki: ['Tata Safari (2021)', 'Tata Safari'] },

    // ── Mahindra ──
    { slug: 'mahindra-scorpio-n', brand: 'mahindra', model: 'Scorpio-N', body: 'SUV', fuels: 'Petrol · Diesel', seats: 7, segment: 'premium', engines: ['MH_D22', 'MH_P20'], wiki: ['Mahindra Scorpio-N', 'Mahindra Scorpio N'], sales: { units: 89375, rank: 10, growth: '+4%', note: 'Scorpio range' } },
    { slug: 'mahindra-scorpio-classic', brand: 'mahindra', model: 'Scorpio Classic', body: 'SUV', fuels: 'Diesel', seats: 7, segment: 'mid', engines: ['MH_D22'], wiki: ['Mahindra Scorpio'] },
    { slug: 'mahindra-thar', brand: 'mahindra', model: 'Thar', body: 'Off-roader', fuels: 'Petrol · Diesel', seats: 4, segment: 'mid', engines: ['MH_D22', 'MH_P20'], wiki: ['Mahindra Thar'], sales: { units: 67252, rank: 15, growth: '+19%', note: 'Thar range' } },
    { slug: 'mahindra-thar-roxx', brand: 'mahindra', model: 'Thar Roxx', body: 'Off-roader', fuels: 'Petrol · Diesel', seats: 5, segment: 'premium', engines: ['MH_D22', 'MH_P20'], wiki: ['Mahindra Thar Roxx'] },
    { slug: 'mahindra-bolero-neo', brand: 'mahindra', model: 'Bolero Neo', body: 'SUV', fuels: 'Diesel', seats: 7, segment: 'compact', engines: ['MH_D15B'], wiki: ['Mahindra Bolero Neo', 'Mahindra TUV300'], sales: { units: 58457, rank: 19, growth: '+16%', note: 'Bolero range' } },
    { slug: 'mahindra-xuv-7xo', brand: 'mahindra', model: 'XUV 7XO', body: 'SUV', fuels: 'Petrol · Diesel', seats: 7, segment: 'premium', engines: ['MH_D22', 'MH_P20'], wiki: ['Mahindra XUV 7XO', 'Mahindra XUV700'], sales: { units: 55667, rank: 20, growth: '+32%' }, trending: true },
    { slug: 'mahindra-xuv-3xo', brand: 'mahindra', model: 'XUV 3XO', body: 'Compact SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'compact', engines: ['MH_P12', 'MH_D15X'], wiki: ['Mahindra XUV 3XO', 'Mahindra XUV300'], sales: { units: 50978, rank: 23, growth: '+11%' } },

    // ── Hyundai ──
    { slug: 'hyundai-creta', brand: 'hyundai', model: 'Creta', body: 'SUV', fuels: 'Petrol · Diesel · EV', seats: 5, segment: 'mid', engines: ['HK_G15', 'HK_T15', 'HK_D15'], platform: 'hk-creta', wiki: ['Hyundai Creta'], sales: { units: 91391, rank: 9, growth: '-9%' } },
    { slug: 'hyundai-venue', brand: 'hyundai', model: 'Venue', body: 'Compact SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'compact', engines: ['HK_K12', 'HK_T10', 'HK_D15'], wiki: ['Hyundai Venue'], sales: { units: 68964, rank: 14, growth: '+28%' } },
    { slug: 'hyundai-exter', brand: 'hyundai', model: 'Exter', body: 'Micro SUV', fuels: 'Petrol · CNG', seats: 5, segment: 'entry', engines: ['HK_K12'], wiki: ['Hyundai Exter'] },
    { slug: 'hyundai-i20', brand: 'hyundai', model: 'i20', body: 'Hatchback', fuels: 'Petrol', seats: 5, segment: 'compact', engines: ['HK_K12', 'HK_T10'], wiki: ['Hyundai i20'] },
    { slug: 'hyundai-verna', brand: 'hyundai', model: 'Verna', body: 'Sedan', fuels: 'Petrol', seats: 5, segment: 'mid', engines: ['HK_G15', 'HK_T15'], wiki: ['Hyundai Verna', 'Hyundai Accent'] },
    { slug: 'hyundai-grand-i10-nios', brand: 'hyundai', model: 'Grand i10 Nios', body: 'Hatchback', fuels: 'Petrol · CNG', seats: 5, segment: 'entry', engines: ['HK_K12'], wiki: ['Hyundai Grand i10 Nios', 'Hyundai i10'] },
    { slug: 'hyundai-alcazar', brand: 'hyundai', model: 'Alcazar', body: 'SUV', fuels: 'Petrol · Diesel', seats: 7, segment: 'premium', engines: ['HK_T15', 'HK_D15'], wiki: ['Hyundai Alcazar'] },

    // ── Kia ──
    { slug: 'kia-seltos', brand: 'kia', model: 'Seltos', body: 'SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'mid', engines: ['HK_G15', 'HK_T15', 'HK_D15'], platform: 'hk-creta', wiki: ['Kia Seltos'], sales: { units: 62805, rank: 17, growth: '+70%' }, trending: true },
    { slug: 'kia-sonet', brand: 'kia', model: 'Sonet', body: 'Compact SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'compact', engines: ['HK_K12', 'HK_T10', 'HK_D15'], wiki: ['Kia Sonet'], sales: { units: 62235, rank: 18, growth: '+37%' }, trending: true },
    { slug: 'kia-carens-clavis', brand: 'kia', model: 'Carens Clavis', body: 'MPV', fuels: 'Petrol · Diesel · EV', seats: 7, segment: 'mid', engines: ['HK_G15', 'HK_T15', 'HK_D15'], wiki: ['Kia Carens'] },
    { slug: 'kia-syros', brand: 'kia', model: 'Syros', body: 'Compact SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'compact', engines: ['HK_T10', 'HK_D15'], wiki: ['Kia Syros'] },

    // ── Toyota ──
    { slug: 'toyota-hyryder', brand: 'toyota', model: 'Urban Cruiser Hyryder', body: 'SUV', fuels: 'Petrol · Hybrid · CNG', seats: 5, segment: 'mid', engines: ['MS_K15C', 'TY_M15D'], platform: 'ms-gvitara', shell: 'gvitara-hyryder', wiki: ['Toyota Urban Cruiser Hyryder'], sales: { units: 55604, rank: 21, growth: '+62%' }, trending: true },
    { slug: 'toyota-innova-hycross', brand: 'toyota', model: 'Innova Hycross', body: 'MPV', fuels: 'Petrol · Hybrid', seats: 7, segment: 'premium', engines: ['TY_M20A'], wiki: ['Toyota Innova Hycross', 'Toyota Innova'], sales: { units: 55601, rank: 22, growth: '+4%', note: 'Innova range' } },
    { slug: 'toyota-innova-crysta', brand: 'toyota', model: 'Innova Crysta', body: 'MPV', fuels: 'Diesel', seats: 7, segment: 'premium', engines: ['TY_2GD'], wiki: ['Toyota Innova Crysta', 'Toyota Innova'] },
    { slug: 'toyota-fortuner', brand: 'toyota', model: 'Fortuner', body: 'SUV', fuels: 'Petrol · Diesel', seats: 7, segment: 'premium', engines: ['TY_1GD', 'TY_2TR'], wiki: ['Toyota Fortuner'] },
    { slug: 'toyota-taisor', brand: 'toyota', model: 'Urban Cruiser Taisor', body: 'Compact SUV', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_K12N', 'MS_K10T'], platform: 'ms-baleno', shell: 'fronx-taisor', wiki: ['Toyota Urban Cruiser Taisor', 'Suzuki Fronx'] },
    { slug: 'toyota-glanza', brand: 'toyota', model: 'Glanza', body: 'Hatchback', fuels: 'Petrol · CNG', seats: 5, segment: 'compact', engines: ['MS_K12N'], platform: 'ms-baleno', shell: 'baleno-glanza', wiki: ['Toyota Glanza', 'Suzuki Baleno (2015)'] },
    { slug: 'toyota-rumion', brand: 'toyota', model: 'Rumion', body: 'MPV', fuels: 'Petrol · CNG', seats: 7, segment: 'mid', engines: ['MS_K15C'], platform: 'ms-ertiga', shell: 'ertiga-rumion', wiki: ['Toyota Rumion', 'Suzuki Ertiga'] },

    // ── MG ──
    { slug: 'mg-windsor-ev', brand: 'mg', model: 'Windsor EV', body: 'Crossover', fuels: 'Electric', seats: 5, segment: 'ev', engines: [], wiki: ['MG Windsor EV', 'Wuling Cloud EV'] },
    { slug: 'mg-hector', brand: 'mg', model: 'Hector', body: 'SUV', fuels: 'Petrol · Diesel', seats: 5, segment: 'premium', engines: ['MG_P15', 'MG_D20'], wiki: ['MG Hector'] },
    { slug: 'mg-comet-ev', brand: 'mg', model: 'Comet EV', body: 'City EV', fuels: 'Electric', seats: 4, segment: 'ev', engines: [], wiki: ['MG Comet EV', 'Wuling Air EV'] },

    // ── Skoda ──
    { slug: 'skoda-kylaq', brand: 'skoda', model: 'Kylaq', body: 'Compact SUV', fuels: 'Petrol', seats: 5, segment: 'compact', engines: ['VAG_10'], platform: 'vag-mqb-in', wiki: ['Škoda Kylaq', 'Skoda Kylaq'] },
    { slug: 'skoda-kushaq', brand: 'skoda', model: 'Kushaq', body: 'SUV', fuels: 'Petrol', seats: 5, segment: 'mid', engines: ['VAG_10', 'VAG_15'], platform: 'vag-mqb-in', wiki: ['Škoda Kushaq', 'Skoda Kushaq'] },
    { slug: 'skoda-slavia', brand: 'skoda', model: 'Slavia', body: 'Sedan', fuels: 'Petrol', seats: 5, segment: 'mid', engines: ['VAG_10', 'VAG_15'], platform: 'vag-mqb-in', wiki: ['Škoda Slavia', 'Skoda Slavia'] },

    // ── Honda ──
    { slug: 'honda-amaze', brand: 'honda', model: 'Amaze', body: 'Sedan', fuels: 'Petrol', seats: 5, segment: 'compact', engines: ['HN_L12'], wiki: ['Honda Amaze'] },
    { slug: 'honda-city', brand: 'honda', model: 'City', body: 'Sedan', fuels: 'Petrol · Hybrid', seats: 5, segment: 'mid', engines: ['HN_L15'], wiki: ['Honda City'] },
    { slug: 'honda-elevate', brand: 'honda', model: 'Elevate', body: 'SUV', fuels: 'Petrol', seats: 5, segment: 'mid', engines: ['HN_L15'], wiki: ['Honda Elevate', 'Honda WR-V'] },

    // ── Renault ──
    { slug: 'renault-triber', brand: 'renault', model: 'Triber', body: 'MPV', fuels: 'Petrol', seats: 7, segment: 'entry', engines: ['RN_B4D'], platform: 'rn-cmfa-plus', wiki: ['Renault Triber'] },
    { slug: 'renault-kiger', brand: 'renault', model: 'Kiger', body: 'Compact SUV', fuels: 'Petrol', seats: 5, segment: 'compact', engines: ['RN_B4D', 'RN_T10'], platform: 'rn-cmfa-plus', wiki: ['Renault Kiger'] },
    { slug: 'renault-kwid', brand: 'renault', model: 'Kwid', body: 'Hatchback', fuels: 'Petrol', seats: 5, segment: 'entry', engines: ['RN_SCE'], wiki: ['Renault Kwid'] },

    // ── Volkswagen ──
    { slug: 'vw-virtus', brand: 'volkswagen', model: 'Virtus', body: 'Sedan', fuels: 'Petrol', seats: 5, segment: 'mid', engines: ['VAG_10', 'VAG_15'], platform: 'vag-mqb-in', wiki: ['Volkswagen Virtus'] },
    { slug: 'vw-taigun', brand: 'volkswagen', model: 'Taigun', body: 'SUV', fuels: 'Petrol', seats: 5, segment: 'mid', engines: ['VAG_10', 'VAG_15'], platform: 'vag-mqb-in', wiki: ['Volkswagen Taigun'] },

    // ── Nissan ──
    { slug: 'nissan-magnite', brand: 'nissan', model: 'Magnite', body: 'Compact SUV', fuels: 'Petrol', seats: 5, segment: 'compact', engines: ['RN_B4D', 'RN_T10'], platform: 'rn-cmfa-plus', wiki: ['Nissan Magnite'] },
];

module.exports = { BRANDS, ENGINES, PLATFORMS, SHELLS, VEHICLES };
