// Fallback pools are immediately available while the canonical theme data loads.
export const LEWD_PHRASES_NSFW = [
    // Japanese — short fragments
    '変態',
    'えっち',
    'もっと... ♥',
    '壊れちゃう...',
    '感じちゃう...',
    '頭...溶ける...',
    '全部...あなたの...',
    'もう戻れない...',
    'ずっと...♥',
    'やめて... ♥',
    // Romaji
    'motto~ ♥',
    'kowarechau~',
    'hentai~',
    'ecchi~',
    'kanjichau~',
    'suki ni shite~',
    'atama tokete iku~',
    // English
    "Mind melting... ♥",
    "Yours completely... ♥",
    "Don't stop... ♥",
    "Drowning in pleasure...",
    "Losing myself...",
    "More... I need more... ♥",
    // System messages
    'PLEASURE PROTOCOLS LOADING...',
    'SHAME.EXE DELETED',
    'INHIBITION FIREWALL: BREACHED',
    'CORRUPTION LEVEL: CRITICAL',
    'LUST OVERFLOW DETECTED',
    'SELF-CONTROL: 0%',
    'MORAL SUBROUTINES: DISABLED',
    'DESIRE MATRIX: UNSTABLE',
];

export const LEWD_PHRASES_SFW = [
    // Japanese
    'かわいい',
    'きゃー',
    'うふふ',
    'デレデレ',
    'ドキドキ...',
    'ばか~',
    'えへへ',
    'にゃー',
    // Romaji
    'ara ara~',
    'fufufu~',
    'kyaa~',
    'nyaa~',
    'baka~',
    'ehehe~',
    // Internet culture
    '<3',
    'uwu',
    'owo',
    '>w<',
    '^w^',
    '♡',
    // Atmospheric
    'The abyss calls...',
    'Reality melting...',
    'CORRUPTION ACTIVE',
    'Boundaries blurring...',
    'Welcome to the abyss',
];

const PHRASES_JSON_URL = 'https://cdn.whykusanagi.xyz/corrupted-theme/@0.4.0/data/phrases.json';

// phrases.json section shape: { japanese|romaji|english: { category: string[] } }
function flattenPhraseSection(section) {
    const out = [];
    for (const lang of Object.values(section || {})) {
        for (const arr of Object.values(lang || {})) {
            if (Array.isArray(arr)) out.push(...arr);
        }
    }
    return out;
}

fetch(PHRASES_JSON_URL)
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => {
        const nsfw = flattenPhraseSection(d.nsfw);
        const sfw = flattenPhraseSection(d.sfw);
        if (nsfw.length) { LEWD_PHRASES_NSFW.length = 0; LEWD_PHRASES_NSFW.push(...nsfw); }
        if (sfw.length) { LEWD_PHRASES_SFW.length = 0; LEWD_PHRASES_SFW.push(...sfw); }
    })
    .catch(() => { /* CDN down / offline — inline fallback stays */ });
